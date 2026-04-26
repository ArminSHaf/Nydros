# Sentinel-1 Flood Finder - Data Requirements & Checklist

## ✅ Installation Verification

Verify everything is installed:

```bash
python -c "from flood_finder import FloodProcessor; print('✓ Flood Finder installed')"
python -c "import geopandas; print('✓ GeoPandas installed')"
python -c "import planetary_computer; print('✓ Planetary Computer installed')"
python -c "import rasterio; print('✓ Rasterio installed')"
python -c "import xarray; print('✓ XArray installed')"
```

---

## 📋 Pre-Processing Checklist

### For Input Data (Area of Interest)

- [ ] Geometries are valid (no self-intersections)
- [ ] CRS is EPSG:4326 (WGS84)
- [ ] Coordinates are (Longitude, Latitude) - not (Lat, Lon)
- [ ] Polygons are closed (first and last coordinates are identical)
- [ ] No null/empty geometries
- [ ] Coordinates within valid range: Lon [-180, 180], Lat [-90, 90]
- [ ] File format is .shp or .geojson

### Data Validation Script

```python
import geopandas as gpd

# Load your data
gdf = gpd.read_file('your_data.shp')  # or .geojson

# Check 1: CRS
print(f"CRS: {gdf.crs}")
assert gdf.crs == 'EPSG:4326', "Must be EPSG:4326"

# Check 2: Valid geometries
assert gdf.geometry.is_valid.all(), "Invalid geometries found"

# Check 3: No nulls
assert gdf.geometry.notna().all(), "Null geometries found"

# Check 4: Geometry types
assert gdf.geometry.geom_type.isin(['Polygon', 'MultiPolygon']).all()

# Check 5: Area size
area_km2 = gdf.to_crs('epsg:3857').geometry.area.sum() / 1e6
assert area_km2 > 10, "Area too small"
assert area_km2 < 100000, "Area too large (>100k km²)"
print(f"✓ Area: {area_km2:.1f} km²")

# Check 6: Bounds
bounds = gdf.total_bounds
print(f"✓ Bounds: {bounds}")

print("✓ All checks passed!")
```

---

## 📊 Input Data Specifications

### Minimum Requirements

| Requirement | Value |
|-------------|-------|
| **CRS** | EPSG:4326 (WGS84) |
| **Format** | Shapefile (.shp) or GeoJSON (.geojson) |
| **Geometry** | Polygon or MultiPolygon |
| **Coordinate System** | Lon/Lat (decimal degrees) |
| **Minimum Area** | ~10 km² |
| **Maximum Area** | ~50,000 km² (consider splitting larger) |
| **Valid Geometries** | All geometries must be valid |
| **Null Values** | None allowed |

### Example Valid Data

#### Shapefile Format
```
my_aoi.shp          ← Layer definitions & geometries
my_aoi.shx          ← Index
my_aoi.dbf          ← Attribute data
my_aoi.prj          ← Projection (must define EPSG:4326)
```

#### GeoJSON Format
```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": {"name": "My Area"},
      "geometry": {
        "type": "Polygon",
        "coordinates": [[
          [-55.85, -29.75],
          [-55.85, -29.83],
          [-55.73, -29.83],
          [-55.73, -29.75],
          [-55.85, -29.75]
        ]]
      }
    }
  ]
}
```

---

## 🔄 Data Flow & Processing Steps

```
You
  ↓
[Input Data Preparation]
  ├─ Validate CRS (EPSG:4326)
  ├─ Check geom validity
  └─ Verify coordinate bounds
  ↓
[Script: flood_finder_prep.py]
  ├─ Load AOI
  ├─ Validate all checks
  ├─ Export validated GeoJSON
  └─ Save to: aoi_prepared.geojson
  ↓
[Script: flood_finder_analysis.py]
  ├─ Load prepared AOI
  ├─ Initialize FloodProcessor
  ├─ Download Sentinel-1 RTC imagery
  │   └─ From: Microsoft Planetary Computer
  ├─ Process satellite imagery
  │   ├─ Apply Lee filter (speckle removal)
  │   ├─ Calculate ratios (VV/VH)
  │   ├─ Apply RF model (water detection)
  │   └─ Filter with water baseline (optional)
  ├─ Generate time series
  ├─ Create flood maps
  ├─ Generate statistics
  └─ Create PDF report
  ↓
[Results]
  ├─ waters/       Water extent masks (NetCDF)
  ├─ floods/       Flood maps (NetCDF)
  ├─ reports/      PDF report
  └─ logs/         Processing logs
```

---

## ⏱️ Time Requirements

### Preparation Phase
| Step | Time |
|------|------|
| Data validation | <1 min |
| CRS/geometry fixes | 1-2 min |
| Export to GeoJSON | <1 min |
| **Total: Prep** | **~5 minutes** |

### Processing Phase
| Step | Time |
|------|------|
| Initialize processor | 1-2 min |
| Download imagery | 5-15 min |
| Water detection | 5-10 min |
| Flood processing | 2-5 min |
| Report generation | 2-5 min |
| **Total: Analysis** | **15-40 minutes** (per month of data) |

### Factors Affecting Speed
- 📍 AOI size (larger = slower)
- 📅 Time range (longer = slower)
- 💾 System specs (RAM, CPU)
- 🌐 Planetary Computer load
- 📡 Internet speed

---

## 🎯 What the Library Expects

### From You:
✅ Area of Interest as GeoDataFrame
✅ CRS = EPSG:4326 (WGS84)
✅ Proper polygon geometries
✅ Valid coordinates

### What It Provides:
✅ Automatic data download from Planetary Computer
✅ Sentinel-1 RTC imagery (2014-present)
✅ Water detection via pre-trained ML model
✅ Flood extent mapping
✅ Time series analysis
✅ PDF reports

### What It Needs:
- ✅ Internet connection
- ✅ ~2-16 GB RAM (depends on AOI size)
- ✅ ~10-100 GB disk space
- ✅ Planetary Computer API access (free, public)

---

## 🔍 Data Preprocessing - Before/After Example

### ❌ BEFORE (Invalid)
```python
# Problem: Wrong CRS
gdf.crs = 'EPSG:32633'  # UTM zone
# Fix: Convert to WGS84
gdf = gdf.to_crs('EPSG:4326')

# Problem: Invalid geometries (self-intersecting)
gdf.geometry.is_valid  # Some False
# Fix: Apply buffer(0)
gdf['geometry'] = gdf.geometry.buffer(0)

# Problem: Lat/Lon swapped
coords = [(latitude, longitude)]  # WRONG!
# Fix: Use (longitude, latitude)
coords = [(-55.85, -29.75)]  # CORRECT

# Problem: No CRS defined
gdf.crs is None
# Fix: Set CRS explicitly
gdf = gdf.set_crs('EPSG:4326')
```

### ✅ AFTER (Valid)
```python
# Check all conditions with prep script
python flood_finder_prep.py
# Or manually:

import geopandas as gpd
gdf = gpd.read_file('data.shp')

# Ensure correct CRS
gdf = gdf.to_crs('EPSG:4326')

# Fix invalid geometries
gdf['geometry'] = gdf.geometry.buffer(0)

# Check all is valid
assert gdf.geometry.is_valid.all()
assert gdf.geometry.notna().all()

# Now ready for processing!
```

---

## 📦 What Gets Downloaded

### Automatic Downloads (You Don't Do This!)

```
Sentinel-1 RTC Products from Microsoft Planetary Computer
├─ VV polarization (Vertical-Vertical)
├─ VH polarization (Vertical-Horizontal)
├─ Date range: Your specified period or all available
├─ 6-12 day revisit cadence
└─ Automatically preprocessed (RTC = Radiometrically Terrain Corrected)
```

**You don't need to download anything manually!**
The library handles all downloads automatically.

---

## 🧪 Testing Your Data

### Quick Test Script

```python
import geopandas as gpd
from pathlib import Path

# Load your data
gdf = gpd.read_file('your_aoi.shp')

# Run checks
checks = {
    'CRS is WGS84': gdf.crs == 'EPSG:4326',
    'All geometries valid': gdf.geometry.is_valid.all(),
    'No null geometries': gdf.geometry.notna().all(),
    'Correct geom type': gdf.geometry.geom_type.isin(['Polygon', 'MultiPolygon']).all(),
}

for check, result in checks.items():
    symbol = '✓' if result else '✗'
    print(f"{symbol} {check}")

# Area check
area = gdf.to_crs('epsg:3857').geometry.area.sum() / 1e6
print(f"  Area: {area:.1f} km²")

# If all ✓, you're ready!
if all(checks.values()):
    print("\n✅ Data is ready for flood detection!")
else:
    print("\n❌ Please fix issues above")
```

---

## 🚀 Ready to Go!

Once you have:
- [ ] Valid GeoDataFrame with geometries
- [ ] CRS = EPSG:4326
- [ ] No null values
- [ ] Proper coordinate format (Lon, Lat)

You can run:

```bash
python flood_finder_prep.py    # Validate data
python flood_finder_analysis.py # Run analysis
```

---

## 📚 Reference

### Coordinate Format
- **Correct:** Longitude (X), Latitude (Y)
- **Example:** `(-55.85, -29.75)` is valid
- **Wrong:** Latitude, Longitude

### Bounding Box Format
```
West (minimum Lon), South (minimum Lat),
East (maximum Lon), North (maximum Lat)
```

### CRS Codes
- **EPSG:4326** = WGS84 (required for this tool)
- EPSG:3857 = Web Mercator (used internally for area calculations)
- EPSG:32633 = UTM Zone 33N (example of incorrect format)

---

**You're ready to detect floods!** 🌊

