import matplotlib
matplotlib.use('Agg')

import json
from datetime import timezone
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import stackstac
from shapely.geometry import box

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


def run_galati_target_date(lat, lon, target_date, aoi_km=50.0):
    dy = km_to_deg_lat(aoi_km / 2)
    dx = km_to_deg_lon(aoi_km / 2, lat)
    aoi = box(lon - dx, lat - dy, lon + dx, lat + dy)

    finder = ImageFinder()
    dt = pd.to_datetime(target_date, utc=True)
    start = (dt - pd.Timedelta(days=20)).strftime('%Y-%m-%d')
    end = (dt + pd.Timedelta(days=20)).strftime('%Y-%m-%d')

    s1 = finder.get_s1_images(aoi=aoi, time_range=f'{start}/{end}', lee_size=7)
    if len(s1.dates) == 0:
        raise RuntimeError('No Sentinel-1 imagery available in the search window')

    available = pd.to_datetime(pd.Index(s1.dates), utc=True)
    nearest_idx = int(np.argmin(np.abs((available - dt).total_seconds())))
    selected_date = available[nearest_idx].strftime('%Y-%m-%d')

    output_dir = Path('ip_demo_runs') / ('galati_' + target_date.replace('-', '_'))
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
        water = wf.find_water_in_date(selected_date, model_path=MODEL_PATH, use_gfm=False)
    except Exception:
        method = 'gfm_fallback'
        water = wf.find_water_in_date(selected_date, use_gfm=True)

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

    flood = ((water.data > 0) & ~(recurrence.data > 10)).astype('uint8')
    water_km2 = float(np.nansum((water.data > 0).astype('uint8')) * 0.0009)
    flood_km2 = float(np.nansum(flood) * 0.0009)

    flood_da = recurrence.copy()
    flood_da.data = flood
    flood_da = flood_da.where(flood_da > 0)

    return {
        'selected_s1_date': selected_date,
        'prediction_method': method,
        'estimated_water_km2': round(water_km2, 4),
        'estimated_flood_km2': round(flood_km2, 4),
        'flood_da': flood_da,
        'recurrence': recurrence,
        'water': water,
        'aoi': aoi,
    }


def save_flood_plot(result, target_date):
    fig, axes = plt.subplots(1, 2, figsize=(14, 6))

    result['recurrence'].plot.imshow(
        ax=axes[0],
        cmap='Blues',
        add_colorbar=True,
        cbar_kwargs={'label': 'recurrence'},
    )
    axes[0].set_title('Water Recurrence Baseline')

    result['flood_da'].plot.imshow(
        ax=axes[1],
        cmap='Reds',
        add_colorbar=True,
        cbar_kwargs={'label': 'predicted flood'},
    )
    axes[1].set_title(f'Predicted Flood Mask for {target_date}')

    for ax in axes:
        ax.set_xlabel('x')
        ax.set_ylabel('y')

    output_path = Path(f'galati_flood_{target_date}.png')
    fig.suptitle(f'Galati Flood Demo — Target {target_date}', fontsize=16)
    fig.tight_layout(rect=[0, 0.03, 1, 0.96])
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path


if __name__ == '__main__':
    patch_grouping_datetime_bug()
    location = {'lat': 45.4353, 'lon': 28.0079}
    target_date = '2024-09-15'
    print(f'Running Galati flood demo for {target_date}...')
    result = run_galati_target_date(location['lat'], location['lon'], target_date, aoi_km=50.0)
    print(json.dumps({
        'selected_s1_date': result['selected_s1_date'],
        'prediction_method': result['prediction_method'],
        'estimated_water_km2': result['estimated_water_km2'],
        'estimated_flood_km2': result['estimated_flood_km2'],
    }, indent=2))
    plot_file = save_flood_plot(result, target_date)
    print(f'Plot saved to: {plot_file}')
