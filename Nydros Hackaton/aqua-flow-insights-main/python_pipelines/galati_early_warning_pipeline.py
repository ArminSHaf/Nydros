import matplotlib
matplotlib.use('Agg')

import json
from datetime import timezone
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import stackstac
from dotenv import load_dotenv

# Load credentials from .env
load_dotenv()

# Monkeypatch stackstac to always specify epsg=4326 to prevent CRS ValueError
original_stack = stackstac.stack
def patched_stack(*args, **kwargs):
    if 'epsg' not in kwargs:
        kwargs['epsg'] = 4326
    return original_stack(*args, **kwargs)
stackstac.stack = patched_stack

from shapely.geometry import box, shape, mapping
import rasterio.features

from flood_finder.imagery import ImageFinder
from flood_finder.waterfinder import WaterFinder

MODEL_PATH = Path('flood_finder_repo/model/RF_Model_v2.joblib')

def patch_grouping_datetime_bug() -> None:
    def _patched_create_grouped_df(items, time_delta, group_items=False):
        df = pd.DataFrame(
            {item.id: {'item': item, 'datetime': item.datetime} for item in items}
        ).T
        df['datetime'] = pd.to_datetime(df['datetime'], utc=True)

        if group_items:
            df['min_datetime'] = df['datetime'].min()
            df['max_datetime'] = df['datetime'].max()
            df['mean_datetime'] = df['datetime'].mean()
        else:
            for idx, row in df.iterrows():
                start_date = row['datetime'] - time_delta
                end_date = row['datetime'] + time_delta
                subframe = df[(df['datetime'] >= start_date) & (df['datetime'] <= end_date)]
                df.loc[idx, 'min_datetime'] = subframe['datetime'].min()
                df.loc[idx, 'max_datetime'] = subframe['datetime'].max()
                df.loc[idx, 'mean_datetime'] = subframe['datetime'].mean()

        groups = df.groupby('mean_datetime')[['min_datetime', 'max_datetime']].first()
        groups['date'] = groups.index.strftime('%Y-%m-%d')
        groups['items'] = df.groupby('mean_datetime')['item'].count()
        return df, groups

    from flood_finder.imagery import S1Imagery
    S1Imagery.create_grouped_df = staticmethod(_patched_create_grouped_df)

def km_to_deg_lat(km: float) -> float:
    return km / 111.32

def km_to_deg_lon(km: float, lat_deg: float) -> float:
    import math
    denom = max(0.01, abs(math.cos(math.radians(lat_deg))))
    return km / (111.32 * denom)

def fetch_satellite_data(lat, lon, target_date, aoi_km=50.0):
    print(f"\n--- STAGE 1: FETCHING DATA ---")
    print(f"Target Date: {target_date}")
    
    dy = km_to_deg_lat(aoi_km / 2)
    dx = km_to_deg_lon(aoi_km / 2, lat)
    aoi = box(lon - dx, lat - dy, lon + dx, lat + dy)

    finder = ImageFinder()
    dt = pd.to_datetime(target_date, utc=True)
    start = (dt - pd.Timedelta(days=20)).strftime('%Y-%m-%d')
    end = (dt + pd.Timedelta(days=20)).strftime('%Y-%m-%d')

    print(f"Querying Sentinel-1 Archive between {start} and {end}...")
    s1 = finder.get_s1_images(aoi=aoi, time_range=f'{start}/{end}', lee_size=7)
    if len(s1.dates) == 0:
        raise RuntimeError('No Sentinel-1 imagery available in the search window')

    available = pd.to_datetime(pd.Index(s1.dates), utc=True)
    nearest_idx = int(np.argmin(np.abs((available - dt).total_seconds())))
    selected_date = available[nearest_idx].strftime('%Y-%m-%d')
    
    print(f"-> Closest Sentinel-1 image found on: {selected_date}")
    
    return aoi, start, end, selected_date, finder

def run_flood_model(aoi, start, end, selected_date, finder, output_base):
    print(f"\n--- STAGE 2: RUNNING EARLY WARNING MODEL ---")
    
    output_dir = Path(output_base) / ('galati_' + selected_date.replace('-', '_'))
    output_dir.mkdir(parents=True, exist_ok=True)

    wf = WaterFinder(
        output_path=output_dir,
        aoi=aoi,
        time_range=f'{start}/{end}',
        lee_size=7,
        print_log=False,
        shape=None,
    )

    method = 'rf_model'
    try:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f'Missing model file: {MODEL_PATH}')
        print(f"Applying Random Forest Model ({MODEL_PATH.name})...")
        water = wf.find_water_in_date(selected_date, model_path=MODEL_PATH, use_gfm=False)
    except Exception as e:
        print(f"Warning: Model failed ({e}). Using GFM fallback...")
        method = 'gfm_fallback'
        water = wf.find_water_in_date(selected_date, use_gfm=True)

    print("Fetching historical water recurrence baseline...")
    try:
        recurrence = finder.get_water_baseline(aoi=aoi, asset='recurrence').compute()
    except Exception:
        items = list(finder.catalog.search(collections=['jrc-gsw'], intersects=aoi).item_collection())
        cube = stackstac.stack(
            items=items,
            assets=['recurrence'],
            bounds_latlon=aoi.bounds,
            epsg=4326,
        )
        recurrence = cube.where(cube > 0).median(dim='time').squeeze().compute()

    if water.rio.crs is None:
        water = water.rio.write_crs('epsg:4326')
    if recurrence.rio.crs is None:
        recurrence = recurrence.rio.write_crs('epsg:4326')

    if water.shape != recurrence.shape:
        water = water.rio.reproject(dst_crs=recurrence.rio.crs, shape=recurrence.shape)

    print("Isolating new flood water from historical permanent water...")
    flood = ((water.data > 0) & ~(recurrence.data > 10)).astype('uint8')
    water_km2 = float(np.nansum((water.data > 0).astype('uint8')) * 0.0009)
    flood_km2 = float(np.nansum(flood) * 0.0009)

    flood_da = recurrence.copy()
    flood_da.data = flood
    flood_da = flood_da.where(flood_da > 0)

    print(f"-> Estimated Total Water: {water_km2:.2f} km²")
    print(f"-> Estimated Flood Warning Area: {flood_km2:.2f} km²")

    return {
        'selected_s1_date': selected_date,
        'prediction_method': method,
        'estimated_water_km2': water_km2,
        'estimated_flood_km2': flood_km2,
        'flood_da': flood_da,
        'recurrence': recurrence,
        'flood_mask_raw': flood,
        'water': water,
    }

    # ------------------- GALATI POINTS -------------------

def get_galati_points():
    candidateControlPoints = [
        {"id": "G-01", "coordinates": [27.8333, 45.7167]},
        {"id": "G-02", "coordinates": [27.8000, 45.6333]},
        {"id": "G-03", "coordinates": [27.7927, 45.5960]},
        {"id": "G-04", "coordinates": [27.7700, 45.5850]},
    ]

    rechargeZones = [
        {"id": "Pechea East Recharge", "coordinates": [27.812652, 45.641856]},
        {"id": "Slobozia Conachi Buffer", "coordinates": [27.768053, 45.557851]},
        {"id": "Piscu Agricultural Sink", "coordinates": [27.746951, 45.507711]},
        {"id": "Suhu Upstream Inlet", "coordinates": [27.814112, 45.719045]},
        {"id": "Cuza Vodă Diversion", "coordinates": [27.784498, 45.597761]},
    ]

    return candidateControlPoints, rechargeZones


def plot_galati_points(ax):
    candidateControlPoints, rechargeZones = get_galati_points()

    # Control points → filled black circles
    for pt in candidateControlPoints:
        lon, lat = pt["coordinates"]
        ax.scatter(lon, lat, c='black', s=50, marker='o')
        ax.text(lon, lat, pt["id"], fontsize=7)

    # Recharge zones → hollow black circles
    for rz in rechargeZones:
        lon, lat = rz["coordinates"]
        ax.scatter(lon, lat, facecolors='none', edgecolors='black', s=70, linewidths=1.2)
        ax.text(lon, lat, rz["id"], fontsize=7)

def generate_prediction_report(result, peak_date, prediction_target):
    print(f"\n--- STAGE 3: GENERATING EARLY WARNING PLOT ---")
    
    fig, axes = plt.subplots(1, 2, figsize=(14, 6))

    result['recurrence'].plot.imshow(
        ax=axes[0],
        cmap='Blues',
        add_colorbar=True,
        cbar_kwargs={'label': 'recurrence %'},
    )
    axes[0].set_title('Historical Water Recurrence Baseline')

    result['flood_da'].plot.imshow(
        ax=axes[1],
        cmap='Reds',
        add_colorbar=True,
        cbar_kwargs={'label': 'predicted flood'},
    )
    axes[1].set_title(f"Early Warning Flood Prediction")

    for ax in axes:
        plot_galati_points(ax)
        ax.set_xlabel('Longitude')
        ax.set_ylabel('Latitude')

    actual_s1_date = result['selected_s1_date']
    
    # Calculate days in advance
    d1 = pd.to_datetime(peak_date)
    d2 = pd.to_datetime(actual_s1_date)
    days_advance = (d1 - d2).days
    
    fig.suptitle(f'Galati Flood: {days_advance}-Day Early Warning Prediction\n(Peak: {peak_date} | Sensor Data: {actual_s1_date})', fontsize=16)
    fig.tight_layout(rect=[0, 0.03, 1, 0.90])
    
    output_path = Path(f'galati_early_warning_{actual_s1_date}.png')
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    print(f"-> Plot saved to: {output_path.absolute()}")
    return output_path


def export_flood_geojson(result, flood_peak_date):
    """Export the flood prediction mask as GeoJSON for the web frontend."""
    print(f"\n--- STAGE 4: EXPORTING FLOOD GEOJSON FOR FRONTEND ---")

    flood_mask = result['flood_mask_raw']
    water_da = result['water']

    # Get the affine transform from the xarray
    transform = water_da.rio.transform()

    # Extract polygon shapes from the binary flood mask
    features = []
    for geom, value in rasterio.features.shapes(
        flood_mask.astype('uint8'),
        mask=flood_mask > 0,
        transform=transform,
    ):
        # Simplify geometry for smoother rendering
        poly = shape(geom).simplify(0.002, preserve_topology=True)
        # Buffer slightly to make pixels appear larger/smoother
        poly = poly.buffer(0.003, join_style=1).simplify(0.002)
        if poly.is_empty:
            continue
        features.append({
            "type": "Feature",
            "properties": {
                "flood": 1,
                "flood_km2": result['estimated_flood_km2'],
            },
            "geometry": mapping(poly),
        })

    geojson = {
        "type": "FeatureCollection",
        "properties": {
            "selected_s1_date": result['selected_s1_date'],
            "prediction_method": result['prediction_method'],
            "estimated_water_km2": result['estimated_water_km2'],
            "estimated_flood_km2": result['estimated_flood_km2'],
            "flood_peak_date": flood_peak_date,
        },
        "features": features,
    }

    output_path = Path(r'Nydros Hackaton/aqua-flow-insights-main/public/galati-flood-prediction.geojson')
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, 'w') as f:
        json.dump(geojson, f)

    print(f"-> GeoJSON exported: {output_path.absolute()} ({len(features)} polygons)")
    return output_path


if __name__ == '__main__':
    patch_grouping_datetime_bug()
    
    # Set the pitch parameters
    location = {'lat': 45.5970, 'lon': 27.7910}
    flood_peak_date = '2024-09-14'
    prediction_target = '2024-09-13' # 1 day early (24 hours)

    print(f"Starting 24-Hour Early Warning Pipeline for Galati")
    print(f"Flood Peak: {flood_peak_date}")
    print(f"Prediction Target: {prediction_target}")
    
    # Execute Pipeline
    aoi, start, end, selected_date, finder = fetch_satellite_data(
        location['lat'], location['lon'], prediction_target, aoi_km=30.0
    )
    
    result = run_flood_model(
        aoi, start, end, selected_date, finder, output_base='ip_demo_runs'
    )
    
    plot_file = generate_prediction_report(result, flood_peak_date, prediction_target)
    
    # Export flood GeoJSON for the frontend
    export_flood_geojson(result, flood_peak_date)
    print("\nPipeline Complete!")
