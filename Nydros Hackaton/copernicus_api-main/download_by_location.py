#!/usr/bin/env python3
"""CLI tool for location-based Copernicus Sentinel image download."""

from __future__ import annotations

import argparse
from datetime import date, timedelta
import os
from pathlib import Path
import sys

from dotenv import load_dotenv

from src.cdse_client import (
    DEFAULT_SATELLITES,
    CopernicusCredentials,
    CopernicusLocationClient,
)
from src.exceptions import AuthorizationError, GeocodingError, QueryError


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Search and download Copernicus Sentinel products for a user location."
        )
    )
    parser.add_argument(
        "--location",
        required=True,
        help="Location string to geocode (example: 'Cluj-Napoca, Romania').",
    )
    parser.add_argument(
        "--start-date",
        default=(date.today() - timedelta(days=7)).isoformat(),
        help="Start date in YYYY-MM-DD format. Default: today-7 days.",
    )
    parser.add_argument(
        "--end-date",
        default=date.today().isoformat(),
        help="End date in YYYY-MM-DD format. Default: today.",
    )
    parser.add_argument(
        "--max-per-satellite",
        type=int,
        default=1,
        help="Maximum products to download for each satellite mission.",
    )
    parser.add_argument(
        "--satellites",
        default=",".join(DEFAULT_SATELLITES),
        help=(
            "Comma-separated satellites to query. Supported: "
            + ", ".join(DEFAULT_SATELLITES)
        ),
    )
    parser.add_argument(
        "--max-cloud-cover",
        type=float,
        default=None,
        help=(
            "Optional cloud cover filter (0-100). Applied when cloudCover metadata "
            "is available."
        ),
    )
    parser.add_argument(
        "--output-dir",
        default="downloads",
        help="Output directory where product zip archives are stored.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=3,
        help="Number of parallel download workers.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Only list found products without downloading.",
    )
    parser.add_argument(
        "--skip-metadata",
        action="store_true",
        help="Do not write search_results.json metadata output.",
    )
    return parser.parse_args()


def load_credentials_from_env() -> CopernicusCredentials:
    load_dotenv()
    username = os.getenv("COPERNICUS_USERNAME", "").strip()
    password = os.getenv("COPERNICUS_PASSWORD", "").strip()

    if not username or not password:
        raise AuthorizationError(
            "Missing COPERNICUS_USERNAME or COPERNICUS_PASSWORD in .env"
        )

    return CopernicusCredentials(username=username, password=password)


def normalize_satellites(raw_satellites: str) -> list[str]:
    satellites = [item.strip().upper() for item in raw_satellites.split(",") if item.strip()]
    invalid = [item for item in satellites if item not in DEFAULT_SATELLITES]
    if invalid:
        raise QueryError(
            f"Unsupported satellites: {invalid}. Supported: {list(DEFAULT_SATELLITES)}"
        )
    return satellites


def print_products(products: list[dict]) -> None:
    print(f"Found {len(products)} products:")
    for item in products:
        cloud_cover = item.get("cloudCover")
        cloud_text = "n/a" if cloud_cover is None else f"{cloud_cover:.2f}%"
        print(
            "- "
            + f"{item.get('satellite')} | "
            + f"{item.get('start_time')} | "
            + f"cloudCover={cloud_text} | "
            + f"{item.get('name')}"
        )


def main() -> int:
    args = parse_args()

    try:
        credentials = load_credentials_from_env()
        satellites = normalize_satellites(args.satellites)
        client = CopernicusLocationClient(credentials=credentials)

        print(f"Resolving location: {args.location}")
        footprint_wkt = client.geocode_location_to_wkt(args.location)
        print("Location resolved successfully.")

        print("Searching Copernicus catalogue...")
        products = client.search_products(
            start_date=args.start_date,
            end_date=args.end_date,
            footprint_wkt=footprint_wkt,
            satellites=satellites,
            limit_per_satellite=args.max_per_satellite,
            max_cloud_cover=args.max_cloud_cover,
        )
        if not products:
            print("No products found for the provided filters.")
            return 0

        print_products(products)

        output_dir = Path(args.output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)

        if not args.skip_metadata:
            metadata_path = client.save_metadata(
                products=products,
                output_path=output_dir / "search_results.json",
            )
            print(f"Metadata written to: {metadata_path}")

        if args.dry_run:
            print("Dry run finished. No files downloaded.")
            return 0

        print("Downloading products...")
        report = client.download_products(
            products=products,
            output_dir=output_dir,
            workers=args.workers,
            skip_existing=True,
        )
        print(f"Downloaded: {len(report['downloaded'])}")
        print(f"Skipped existing: {len(report['skipped'])}")
        print(f"Failed: {len(report['failed'])}")

        if report["failed"]:
            print("Failed downloads:")
            for failed in report["failed"]:
                print(f"- {failed}")

        return 0
    except (AuthorizationError, GeocodingError, QueryError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())