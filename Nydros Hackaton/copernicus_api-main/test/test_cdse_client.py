import pytest

from src.cdse_client import (
    CopernicusCredentials,
    CopernicusLocationClient,
    bbox_to_wkt,
)
from src.exceptions import QueryError


def test_bbox_to_wkt():
    wkt = bbox_to_wkt(south=45.0, north=46.0, west=23.0, east=24.0)
    assert wkt == "POLYGON((23.0 45.0,24.0 45.0,24.0 46.0,23.0 46.0,23.0 45.0))"


def test_validate_date_window_raises_on_invalid_order():
    client = CopernicusLocationClient(
        credentials=CopernicusCredentials(client_id="id", client_secret="secret")
    )

    with pytest.raises(QueryError):
        client.search_products(
            start_date="2026-04-25",
            end_date="2026-04-20",
            footprint_wkt="POLYGON((0 0,1 0,1 1,0 1,0 0))",
            satellites=["SENTINEL-1"],
            limit_per_satellite=1,
        )


def test_normalize_product_cloud_cover_parsing():
    sample = {
        "Id": "abc",
        "Name": "S2A_TEST_PRODUCT",
        "Collection": {"Name": "SENTINEL-2"},
        "ContentDate": {"Start": "2026-04-20T10:00:00.000Z"},
        "Attributes": [
            {"Name": "cloudCover", "Value": 12.4},
            {"Name": "productType", "Value": "L2A"},
        ],
    }

    normalized = CopernicusLocationClient._normalize_product(sample, "SENTINEL-2")

    assert normalized["id"] == "abc"
    assert normalized["satellite"] == "SENTINEL-2"
    assert normalized["cloudCover"] == 12.4
    assert normalized["attributes"]["productType"] == "L2A"