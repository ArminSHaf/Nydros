"""Client for querying and downloading Copernicus products by location.

This module uses the Copernicus Data Space Ecosystem OData catalogue and
download APIs with OAuth2 client credentials.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
import json
import re
import time
from typing import Any, Iterable

import requests

from .exceptions import AuthorizationError, DownloadError, GeocodingError, QueryError


TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/"
    "protocol/openid-connect/token"
)
CATALOG_URL = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products"
DOWNLOAD_URL = "https://zipper.dataspace.copernicus.eu/odata/v1/Products"
GEOCODER_URL = "https://nominatim.openstreetmap.org/search"

DEFAULT_SATELLITES = (
    "SENTINEL-1",
    "SENTINEL-2",
    "SENTINEL-3",
    "SENTINEL-5P",
    "SENTINEL-6",
)

USER_AGENT = "copernicus-location-downloader/1.0"


@dataclass(frozen=True)
class CopernicusCredentials:
    """Credentials used by CDSE OAuth2 authentication."""

    username: str
    password: str


def bbox_to_wkt(south: float, north: float, west: float, east: float) -> str:
    """Convert a bounding box to a WKT polygon in EPSG:4326.

    Parameters are expected in latitude/longitude order:
    - south: min latitude
    - north: max latitude
    - west: min longitude
    - east: max longitude
    """

    return (
        "POLYGON(("
        f"{west} {south},"
        f"{east} {south},"
        f"{east} {north},"
        f"{west} {north},"
        f"{west} {south}"
        "))"
    )


def _sanitize_filename(text: str) -> str:
    """Return a filename-safe representation of a product name."""

    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", text).strip("._")
    return safe or "product"


def _attributes_to_dict(attributes: list[dict[str, Any]]) -> dict[str, Any]:
    """Convert OData product attributes list to a flat dictionary."""

    parsed: dict[str, Any] = {}
    for item in attributes:
        name = item.get("Name")
        if not name:
            continue
        parsed[name] = item.get("Value")
    return parsed


def _to_float_or_none(value: Any) -> float | None:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


class CopernicusLocationClient:
    """High-level client for location-based Copernicus product search/download."""

    def __init__(
        self,
        credentials: CopernicusCredentials,
        timeout_seconds: int = 120,
        session: requests.Session | None = None,
    ) -> None:
        self._credentials = credentials
        self._timeout_seconds = timeout_seconds
        self._session = session or requests.Session()
        self._token: str | None = None
        self._token_expiry_epoch: float = 0.0

    def geocode_location_to_wkt(self, location: str) -> str:
        """Resolve a location string to a WKT polygon using Nominatim."""

        params = {
            "q": location,
            "format": "jsonv2",
            "limit": 1,
        }
        headers = {"User-Agent": USER_AGENT}

        try:
            response = self._session.get(
                GEOCODER_URL,
                params=params,
                headers=headers,
                timeout=self._timeout_seconds,
            )
            response.raise_for_status()
        except Exception as exc:
            raise GeocodingError(f"Geocoding request failed: {exc}") from exc

        result = response.json()
        if not result:
            raise GeocodingError(f"No geocoding result found for location: '{location}'")

        bbox = result[0].get("boundingbox")
        if not bbox or len(bbox) != 4:
            raise GeocodingError(
                f"Invalid geocoding bounding box returned for location: '{location}'"
            )

        south, north, west, east = map(float, bbox)
        return bbox_to_wkt(south=south, north=north, west=west, east=east)

    def search_products(
        self,
        *,
        start_date: str,
        end_date: str,
        footprint_wkt: str,
        satellites: Iterable[str] = DEFAULT_SATELLITES,
        limit_per_satellite: int = 1,
        max_cloud_cover: float | None = None,
    ) -> list[dict[str, Any]]:
        """Search catalogue products for each requested satellite.

        Dates must use ISO format `%Y-%m-%d`.
        """

        self._validate_date_window(start_date=start_date, end_date=end_date)

        if limit_per_satellite < 1:
            raise QueryError("limit_per_satellite must be >= 1")

        normalized_sats = [sat.strip().upper() for sat in satellites if sat.strip()]
        invalid = [sat for sat in normalized_sats if sat not in DEFAULT_SATELLITES]
        if invalid:
            raise QueryError(
                f"Unsupported satellites requested: {invalid}. "
                f"Supported values: {list(DEFAULT_SATELLITES)}"
            )

        products: list[dict[str, Any]] = []
        for satellite in normalized_sats:
            products.extend(
                self._search_satellite_products(
                    satellite=satellite,
                    start_date=start_date,
                    end_date=end_date,
                    footprint_wkt=footprint_wkt,
                    limit=limit_per_satellite,
                    max_cloud_cover=max_cloud_cover,
                )
            )
        return products

    def _search_satellite_products(
        self,
        *,
        satellite: str,
        start_date: str,
        end_date: str,
        footprint_wkt: str,
        limit: int,
        max_cloud_cover: float | None,
    ) -> list[dict[str, Any]]:
        filter_expr = self._build_filter_expression(
            satellite=satellite,
            start_date=start_date,
            end_date=end_date,
            footprint_wkt=footprint_wkt,
        )

        # Fetch a wider window to still return enough products after cloud filtering.
        page_size = max(10, min(100, limit * 5))
        skip = 0
        collected: list[dict[str, Any]] = []

        while len(collected) < limit:
            params = {
                "$filter": filter_expr,
                "$orderby": "ContentDate/Start desc",
                "$top": str(page_size),
                "$skip": str(skip),
                "$expand": "Attributes",
            }
            try:
                response = self._session.get(
                    CATALOG_URL,
                    params=params,
                    timeout=self._timeout_seconds,
                )
                response.raise_for_status()
            except Exception as exc:
                raise QueryError(
                    f"Failed querying satellite '{satellite}': {exc}"
                ) from exc

            payload = response.json()
            values = payload.get("value", [])
            if not values:
                break

            for item in values:
                normalized = self._normalize_product(item, fallback_satellite=satellite)
                cloud_cover = normalized.get("cloudCover")

                if max_cloud_cover is not None and cloud_cover is not None:
                    if cloud_cover > max_cloud_cover:
                        continue

                collected.append(normalized)
                if len(collected) >= limit:
                    break

            if len(values) < page_size:
                break
            skip += page_size

        return collected[:limit]

    @staticmethod
    def _normalize_product(item: dict[str, Any], fallback_satellite: str) -> dict[str, Any]:
        attributes = _attributes_to_dict(item.get("Attributes", []))
        collection = item.get("Collection") or {}
        satellite_name = collection.get("Name", fallback_satellite)

        # Cloud cover exists mainly for optical products and is optional.
        cloud_cover = _to_float_or_none(attributes.get("cloudCover"))

        return {
            "id": item.get("Id"),
            "name": item.get("Name"),
            "satellite": satellite_name,
            "start_time": (item.get("ContentDate") or {}).get("Start"),
            "origin_date": item.get("OriginDate"),
            "s3_path": item.get("S3Path"),
            "cloudCover": cloud_cover,
            "attributes": attributes,
        }

    @staticmethod
    def _build_filter_expression(
        *,
        satellite: str,
        start_date: str,
        end_date: str,
        footprint_wkt: str,
    ) -> str:
        escaped_footprint = footprint_wkt.replace("'", "''")
        return (
            f"Collection/Name eq '{satellite}'"
            + f" and ContentDate/Start ge {start_date}T00:00:00.000Z"
            + f" and ContentDate/Start le {end_date}T23:59:59.999Z"
            + " and OData.CSC.Intersects("
            + f"area=geography'SRID=4326;{escaped_footprint}'"
            + ")"
        )

    @staticmethod
    def _validate_date_window(*, start_date: str, end_date: str) -> None:
        try:
            start = datetime.strptime(start_date, "%Y-%m-%d")
            end = datetime.strptime(end_date, "%Y-%m-%d")
        except ValueError as exc:
            raise QueryError(
                "start_date and end_date must use the format YYYY-MM-DD"
            ) from exc

        if start > end:
            raise QueryError("start_date must be before or equal to end_date")

    def download_products(
        self,
        products: list[dict[str, Any]],
        output_dir: Path | str,
        workers: int = 3,
        skip_existing: bool = True,
    ) -> dict[str, Any]:
        """Download product archives grouped by satellite.

        Returns a report with downloaded, skipped and failed files.
        """

        if isinstance(output_dir, str):
            output_dir = Path(output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)

        pending: list[tuple[str, str, Path]] = []
        report = {
            "downloaded": [],
            "skipped": [],
            "failed": [],
        }

        for product in products:
            product_id = product.get("id")
            product_name = product.get("name")
            satellite = product.get("satellite") or "UNKNOWN"

            if not product_id or not product_name:
                report["failed"].append(
                    {
                        "product": product,
                        "error": "Product is missing required fields 'id' or 'name'",
                    }
                )
                continue

            satellite_dir = output_dir / satellite
            satellite_dir.mkdir(parents=True, exist_ok=True)
            filename = _sanitize_filename(product_name) + ".zip"
            file_path = satellite_dir / filename

            if skip_existing and file_path.exists():
                report["skipped"].append(str(file_path))
                continue

            pending.append((product_id, product_name, file_path))

        if not pending:
            return report

        max_workers = max(1, workers)
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {
                pool.submit(self._download_one, product_id, out_path): (product_name, out_path)
                for product_id, product_name, out_path in pending
            }
            for future in as_completed(futures):
                product_name, out_path = futures[future]
                try:
                    saved_path = future.result()
                    report["downloaded"].append(str(saved_path))
                except Exception as exc:
                    report["failed"].append(
                        {
                            "product": product_name,
                            "error": str(exc),
                            "path": str(out_path),
                        }
                    )
        return report

    def save_metadata(
        self,
        products: list[dict[str, Any]],
        output_path: Path | str,
    ) -> Path:
        """Persist product metadata as JSON."""

        if isinstance(output_path, str):
            output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps(products, indent=2, ensure_ascii=True),
            encoding="utf-8",
        )
        return output_path

    def _download_one(self, product_id: str, output_path: Path) -> Path:
        download_url = f"{DOWNLOAD_URL}({product_id})/$value"

        for retry in (False, True):
            token = self._get_access_token(force_refresh=retry)
            headers = {
                "Authorization": f"Bearer {token}",
                "User-Agent": USER_AGENT,
            }
            # Many CDSE products are stored in S3 or are served by zipper.
            # Using CDSE's OData /Products(id)/$value directly might require
            # token via url parameters, redirects, or password grant.
            # We attempt standard header, plus allowing redirects.
            session = requests.Session()
            response = session.get(
                download_url,
                headers=headers,
                stream=True,
                timeout=self._timeout_seconds,
                allow_redirects=True,
            )

            if response.status_code == 401 and not retry:
                continue

            try:
                response.raise_for_status()
                with output_path.open("wb") as file_obj:
                    for chunk in response.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            file_obj.write(chunk)
                return output_path
            except Exception as exc:
                if output_path.exists():
                    output_path.unlink(missing_ok=True)
                if retry:
                    raise DownloadError(f"Failed to download '{output_path.name}': {exc}")
        raise DownloadError(f"Failed to download '{output_path.name}'")

    def _get_access_token(self, force_refresh: bool = False) -> str:
        now_epoch = time.time()

        if (
            not force_refresh
            and self._token is not None
            and now_epoch < self._token_expiry_epoch - 30
        ):
            return self._token

        payload = {
            "grant_type": "password",
            "client_id": "cdse-public",
            "username": self._credentials.username,
            "password": self._credentials.password,
        }

        try:
            response = self._session.post(
                TOKEN_URL,
                data=payload,
                timeout=self._timeout_seconds,
            )
            response.raise_for_status()
            token_payload = response.json()
            access_token = token_payload.get("access_token")
            expires_in = int(token_payload.get("expires_in", 600))
            if not access_token:
                raise AuthorizationError("Token response did not contain access_token")
        except Exception as exc:
            raise AuthorizationError(
                f"Could not obtain access token with client credentials: {exc}"
            ) from exc

        self._token = access_token
        self._token_expiry_epoch = now_epoch + expires_in
        return access_token