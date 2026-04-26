import json
import argparse
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from shapely.geometry import box
import pandas as pd
import numpy as np
import stackstac

from flood_finder.imagery import ImageFinder
from flood_finder.imagery import S1Imagery
from flood_finder.waterfinder import WaterFinder


IP_API_URL = "http://ip-api.com/json/{ip}"
PUBLIC_IP_URL = "https://api.ipify.org?format=json"
MODEL_PATH = Path("flood_finder_repo/model/RF_Model_v2.joblib")


def patch_grouping_datetime_bug() -> None:
    """Patch flood_finder grouping for pandas versions that reject datetime mean on object dtype."""

    def _patched_create_grouped_df(items, time_delta, group_items=False):
        df = pd.DataFrame(
            {item.id: {"item": item, "datetime": item.datetime}
                for item in items}
        ).T
        df["datetime"] = pd.to_datetime(df["datetime"], utc=True)

        if group_items:
            df["min_datetime"] = df["datetime"].min()
            df["max_datetime"] = df["datetime"].max()
            df["mean_datetime"] = df["datetime"].mean()
        else:
            for idx, row in df.iterrows():
                start_date = row["datetime"] - time_delta
                end_date = row["datetime"] + time_delta
                subframe = df[
                    (df["datetime"] >= start_date) & (
                        df["datetime"] <= end_date)
                ]
                df.loc[idx, "min_datetime"] = subframe["datetime"].min()
                df.loc[idx, "max_datetime"] = subframe["datetime"].max()
                df.loc[idx, "mean_datetime"] = subframe["datetime"].mean()

        groups = df.groupby("mean_datetime")[
            ["min_datetime", "max_datetime"]].first()
        groups["date"] = groups.index.strftime("%Y-%m-%d")
        groups["items"] = df.groupby("mean_datetime")["item"].count()
        return df, groups

    S1Imagery.create_grouped_df = staticmethod(_patched_create_grouped_df)


@dataclass
class IpLocation:
    ip: str
    city: str
    country: str
    lat: float
    lon: float


def get_public_ip() -> str:
    r = requests.get(PUBLIC_IP_URL, timeout=20)
    r.raise_for_status()
    return r.json()["ip"]


def geolocate_ip(ip: str) -> IpLocation:
    r = requests.get(IP_API_URL.format(ip=ip), timeout=20)
    r.raise_for_status()
    data = r.json()
    if data.get("status") != "success":
        raise ValueError(f"IP geolocation failed for {ip}: {data}")
    return IpLocation(
        ip=ip,
        city=data.get("city") or "Unknown",
        country=data.get("country") or "Unknown",
        lat=float(data["lat"]),
        lon=float(data["lon"]),
    )


def km_to_deg_lat(km: float) -> float:
    return km / 111.32


def km_to_deg_lon(km: float, lat_deg: float) -> float:
    # Avoid division issues near poles.
    import math

    denom = max(0.01, abs(math.cos(math.radians(lat_deg))))
    return km / (111.32 * denom)


def run_latest_flood_estimate(loc: IpLocation, aoi_km: float = 5.0) -> dict:
    dy = km_to_deg_lat(aoi_km / 2)
    dx = km_to_deg_lon(aoi_km / 2, loc.lat)
    aoi = box(loc.lon - dx, loc.lat - dy, loc.lon + dx, loc.lat + dy)

    finder = ImageFinder()
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=60)).strftime("%Y-%m-%d")
    end = now.strftime("%Y-%m-%d")

    s1 = finder.get_s1_images(aoi=aoi, time_range=f"{start}/{end}", lee_size=7)
    if len(s1.dates) == 0:
        return {
            "ip": loc.ip,
            "city": loc.city,
            "country": loc.country,
            "lat": loc.lat,
            "lon": loc.lon,
            "aoi_km": aoi_km,
            "status": "no_sentinel1_data_last_60_days",
        }

    latest_date = str(max(s1.dates))

    output_dir = Path("ip_demo_runs") / \
        loc.ip.replace(":", "_").replace(".", "_")
    output_dir.mkdir(parents=True, exist_ok=True)

    wf = WaterFinder(
        output_path=output_dir,
        aoi=aoi,
        time_range=f"{start}/{end}",
        lee_size=7,
        print_log=False,
        shape=None,
    )
    method = "rf_model"
    try:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"Missing model file: {MODEL_PATH}")
        water = wf.find_water_in_date(
            latest_date, model_path=MODEL_PATH, use_gfm=False)
    except Exception:
        # Fallback for environments where the RF model cannot be deserialized.
        method = "gfm_fallback"
        water = wf.find_water_in_date(latest_date, use_gfm=True)

    try:
        recurrence = finder.get_water_baseline(
            aoi=aoi, asset="recurrence").compute()
    except Exception:
        # Some JRC-GSW assets have missing CRS metadata unless epsg is forced.
        search = finder.catalog.search(collections=["jrc-gsw"], intersects=aoi)
        items = list(search.item_collection())
        cube = stackstac.stack(
            items=items,
            assets=["recurrence"],
            bounds_latlon=aoi.bounds,
            epsg=4326,
        )
        recurrence = cube.where(cube > 0).median(
            dim="time").squeeze().compute()

    if water.rio.crs is None:
        water = water.rio.write_crs("epsg:4326")
    if recurrence.rio.crs is None:
        recurrence = recurrence.rio.write_crs("epsg:4326")

    if water.shape != recurrence.shape:
        water = water.rio.reproject(
            dst_crs=recurrence.rio.crs, shape=recurrence.shape)

    flood = ((water.data > 0) & ~(recurrence.data > 10)).astype("uint8")
    water_km2 = float(np.nansum((water.data > 0).astype("uint8")) * 0.0009)
    flood_km2 = float(np.nansum(flood) * 0.0009)

    return {
        "ip": loc.ip,
        "city": loc.city,
        "country": loc.country,
        "lat": loc.lat,
        "lon": loc.lon,
        "aoi_km": aoi_km,
        "latest_s1_date": latest_date,
        "prediction_method": method,
        "estimated_water_km2": round(water_km2, 4),
        "estimated_flood_km2": round(flood_km2, 4),
        "status": "ok",
    }


def run_flood_estimate_for_target_date(
    loc: IpLocation,
    target_date: str,
    aoi_km: float = 5.0,
    search_days_before: int = 20,
    search_days_after: int = 20,
) -> dict:
    dy = km_to_deg_lat(aoi_km / 2)
    dx = km_to_deg_lon(aoi_km / 2, loc.lat)
    aoi = box(loc.lon - dx, loc.lat - dy, loc.lon + dx, loc.lat + dy)

    finder = ImageFinder()
    dt = pd.to_datetime(target_date, utc=True)
    start = (dt - pd.Timedelta(days=search_days_before)).strftime("%Y-%m-%d")
    end = (dt + pd.Timedelta(days=search_days_after)).strftime("%Y-%m-%d")

    s1 = finder.get_s1_images(aoi=aoi, time_range=f"{start}/{end}", lee_size=7)
    if len(s1.dates) == 0:
        return {
            "ip": loc.ip,
            "city": loc.city,
            "country": loc.country,
            "lat": loc.lat,
            "lon": loc.lon,
            "aoi_km": aoi_km,
            "target_date": target_date,
            "status": "no_sentinel1_data_in_window",
        }

    available = pd.to_datetime(pd.Index(s1.dates), utc=True)
    nearest_idx = int(np.argmin(np.abs((available - dt).total_seconds())))
    selected_date = available[nearest_idx].strftime("%Y-%m-%d")

    output_dir = Path("ip_demo_runs") / (
        loc.city.lower().replace(" ", "_") + f"_{target_date}"
    )
    output_dir.mkdir(parents=True, exist_ok=True)

    wf = WaterFinder(
        output_path=output_dir,
        aoi=aoi,
        time_range=f"{start}/{end}",
        lee_size=7,
        print_log=False,
        shape=None,
    )

    method = "rf_model"
    try:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"Missing model file: {MODEL_PATH}")
        water = wf.find_water_in_date(
            selected_date, model_path=MODEL_PATH, use_gfm=False
        )
    except Exception:
        method = "gfm_fallback"
        water = wf.find_water_in_date(selected_date, use_gfm=True)

    try:
        recurrence = finder.get_water_baseline(aoi=aoi, asset="recurrence").compute()
    except Exception:
        search = finder.catalog.search(collections=["jrc-gsw"], intersects=aoi)
        items = list(search.item_collection())
        cube = stackstac.stack(
            items=items,
            assets=["recurrence"],
            bounds_latlon=aoi.bounds,
            epsg=4326,
        )
        recurrence = cube.where(cube > 0).median(dim="time").squeeze().compute()

    if water.rio.crs is None:
        water = water.rio.write_crs("epsg:4326")
    if recurrence.rio.crs is None:
        recurrence = recurrence.rio.write_crs("epsg:4326")

    if water.shape != recurrence.shape:
        water = water.rio.reproject(dst_crs=recurrence.rio.crs, shape=recurrence.shape)

    flood = ((water.data > 0) & ~(recurrence.data > 10)).astype("uint8")
    water_km2 = float(np.nansum((water.data > 0).astype("uint8")) * 0.0009)
    flood_km2 = float(np.nansum(flood) * 0.0009)

    return {
        "ip": loc.ip,
        "city": loc.city,
        "country": loc.country,
        "lat": loc.lat,
        "lon": loc.lon,
        "aoi_km": aoi_km,
        "target_date": target_date,
        "selected_s1_date": selected_date,
        "prediction_method": method,
        "estimated_water_km2": round(water_km2, 4),
        "estimated_flood_km2": round(flood_km2, 4),
        "status": "ok",
    }


def main():
    patch_grouping_datetime_bug()

    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["latest", "target"], default="latest")
    parser.add_argument("--ip", default=None)
    parser.add_argument("--lat", type=float, default=None)
    parser.add_argument("--lon", type=float, default=None)
    parser.add_argument("--city", default="custom")
    parser.add_argument("--country", default="Unknown")
    parser.add_argument("--aoi-km", type=float, default=5.0)
    parser.add_argument("--target-date", default="2024-09-10")
    args = parser.parse_args()

    if args.ip:
        loc = geolocate_ip(args.ip)
    elif args.lat is not None and args.lon is not None:
        loc = IpLocation(
            ip="manual",
            city=args.city,
            country=args.country,
            lat=float(args.lat),
            lon=float(args.lon),
        )
    else:
        my_ip = get_public_ip()
        loc = geolocate_ip(my_ip)

    if args.mode == "target":
        result = run_flood_estimate_for_target_date(
            loc=loc,
            target_date=args.target_date,
            aoi_km=args.aoi_km,
        )
    else:
        result = run_latest_flood_estimate(loc=loc, aoi_km=args.aoi_km)

    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
