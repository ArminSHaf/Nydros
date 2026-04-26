# Sentinel1 Flood Finder - Complete Guide

## 📋 Overview

The **Sentinel1 Flood Finder** is a Python package that automatically detects floods using Sentinel-1 SAR (Synthetic Aperture Radar) imagery. It uses a pre-trained Random Forest ML model to identify water pixels and map flood extents over time.

### Key Features:
- ✅ Cloud-independent flood detection (radar penetrates clouds)
- ✅ Automatic imagery download from Microsoft Planetary Computer
- ✅ Time series analysis of water extents
- ✅ Pre-trained ML model (Random Forest) for water detection
- ✅ Automatic PDF report generation
- ✅ No need for manual image preprocessing

---

## 🎯 Main Components

### 1. **FloodProcessor** (Main Class)
The primary interface for flood detection analysis.

**Purpose:** Orchestrates the entire workflow - retrieves imagery, detects water, processes floods.

**Key Methods:**
- `find_water()` - Detects water bodies using ML model
- `process_floods()` - Identifies flood extents
- `plot_flood()` - Visualizes results

### 2. **ImageFinder**
Discovers and retrieves Sentinel-1 RTC imagery from Planetary Computer.

**Key Methods:**
- `get_s1_images()` - Gets imagery for AOI and time range

### 3. **WaterFinder**
Creates water masks from S1 imagery using pre-trained model.

### 4. **ProcessorReporter**
Generates professional PDF reports with visualizations.

---

## 📊 Input Data Format

### Required Input: Area of Interest (AOI)

The library expects an **Area of Interest** as a **GeoDataFrame** or **GeoJSON**.

#### Option 1: GeoJSON Polygon
```python
roi = {
    "type": "FeatureCollection",
    "features": [{
        "type": "Feature",
        "geometry": {
            "coordinates": [[
                [-55.85, -29.75],
                [-55.85, -29.83],
                [-55.73, -29.83],
                [-55.73, -29.75],
                [-55.85, -29.75]
            ]],
            "type": "Polygon"
        }
    }]
}

gdf = gpd.GeoDataFrame.from_features(roi).set_crs('epsg:4326')
```

#### Option 2: Direct Shapely Polygon
```python
from shapely.geometry import Polygon
import geopandas as gpd

# Define coordinates as (lon, lat) tuples
coords = [
    (-55.85, -29.75),
    (-55.85, -29.83),
    (-55.73, -29.83),
    (-55.73, -29.75),
    (-55.85, -29.75)
]

polygon = Polygon(coords)
gdf = gpd.GeoDataFrame(geometry=[polygon], crs='epsg:4326')
```

#### Option 3: From Shapefile
```python
gdf = gpd.read_file('path/to/shapefile.shp')
gdf = gdf.to_crs('epsg:4326')  # Ensure WGS84
```

### Data Requirements:
- ✅ **CRS:** EPSG:4326 (WGS84) - **REQUIRED**
- ✅ **Format:** GeoDataFrame with geometry column
- ✅ **Coordinates:** Longitude (X), Latitude (Y)
- ✅ **Polygon Type:** Polygon or MultiPolygon
- ⚠️ **Size:** Recommended < 50,000 km² per analysis (processing time considerations)

---

## 🔄 Data Preprocessing Checklist

### Input Data Validation:
```python
# Check CRS is correct
assert gdf.crs == 'EPSG:4326', "CRS must be EPSG:4326 (WGS84)"

# Check for valid geometries
assert gdf.geometry.is_valid.all(), "All geometries must be valid"

# Check for null geometries
assert gdf.geometry.notna().all(), "No null geometries allowed"

# Check polygon type
assert gdf.geometry.geom_type.isin(['Polygon', 'MultiPolygon']).all()
```

### Time Parameters:
- **Format:** YYYY-MM or YYYY-MM-DD
- **Examples:** `'2019-01/2019-03'`, `'2020-01-01/2020-12-31'`
- **Optional:** If not specified, uses all available data (2015-present)

---

## 🚀 Basic Usage Workflow

### Step 1: Create Area of Interest
```python
import geopandas as gpd
from shapely.geometry import Polygon

# Define your ROI
polygon = Polygon([(-55.85, -29.75), (-55.85, -29.83), 
                   (-55.73, -29.83), (-55.73, -29.75)])
gdf = gpd.GeoDataFrame(geometry=[polygon], crs='epsg:4326')
```

### Step 2: Initialize FloodProcessor
```python
from flood_finder.floodprocessor import FloodProcessor

processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./flood_results',
    time_range='2019-01/2019-03'  # Optional
)
```

### Step 3: Find Water Bodies
```python
processor.find_water(
    model_path='./model/RF_Model_v2.joblib',
    use_gfm=False,
    resume=True  # Skip if already processed
)
```

### Step 4: Process Floods
```python
processor.process_floods(use_hand=False)
```

### Step 5: Generate Report
```python
from flood_finder.reporter import ProcessorReporter

reporter = ProcessorReporter(processor, 'Location Name')
reporter.create_report()  # Generates PDF
```

### Step 6: Access Results
```python
# View available data
print(processor['data_table'])  # Time series statistics

# Plot specific flood
import contextily as cx
processor.plot_flood(
    date='2019-01-18',
    background=cx.providers.OpenStreetMap.Mapnik,
    recurrence_threshold=10
)
```

---

## 📁 Output Files

The library automatically saves results:

```
output_dir/
├── waters/              # Water extent masks (NetCDF files)
├── floods/              # Flood maps (NetCDF files)
├── reports/             # PDF reports
└── logs/                # Processing logs
```

### Data Format: NetCDF (xarray compatible)
```python
import rioxarray

# Load water mask
waters = xr.open_dataset('output_dir/waters/date.nc')
water_mask = waters['water']

# Load flood map
floods = xr.open_dataset('output_dir/floods/date.nc')
flood_mask = floods['flood']
```

---

## ⚙️ Advanced Parameters

### FloodProcessor Options:
```python
processor = FloodProcessor(
    aoi_df=gdf,                    # Required: GeoDataFrame
    output_dir='./output',         # Output directory
    time_range='2019-01/2019-03',  # Optional: time window
    # Additional options:
    group_items=False,             # Group multiple scenes per date
    lee_size=7,                    # Speckle filter size (pixels)
    max_nodata=0.05,               # Max 5% no-data tolerance
    shape=None,                    # Custom output resolution
    print_log=True,                # Print processing logs
)
```

### find_water() Options:
```python
processor.find_water(
    model_path='model.joblib',     # Pre-trained RF model
    use_gfm=False,                 # Use GFM baseline (slower)
    resume=True,                   # Skip if already exists
)
```

### plot_flood() Options:
```python
processor.plot_flood(
    date='2019-01-18',             # Date to visualize
    background=None,               # Basemap (contextily)
    recurrence_threshold=10,       # Water recurrence filter
    figsize=(12, 10),
    cmap='Reds'                    # Colormap for floods
)
```

---

## 🔍 Understanding the Model

### Random Forest Model (RF_Model_v2.joblib)
- **Training Data:** CNES ALCD Open water masks from France
- **Features:** VV and VH polarizations from Sentinel-1 RTC imagery
- **Output:** Water/No-water classification per pixel
- **Scikit-learn Version:** Must be 0.24.0+ for compatibility

### Processing Steps:
1. Download Sentinel-1 RTC imagery from Planetary Computer
2. Apply Lee filter for speckle noise reduction
3. Calculate VV/VH ratios
4. Apply RF model for water pixel detection
5. Filter using water recurrence baseline (optional)
6. Create time series of water extents
7. Identify flood events (change detection)

---

## ⚠️ Common Issues & Solutions

### Issue 1: "No data available for AOI"
**Solution:** Check if your AOI is in correct coordinates (lon, lat) and use larger areas.

### Issue 2: "scikit-image version error"
**Solution:** The model requires scikit-image ≥0.24.0. Install: `pip install scikit-image>=0.24.0`

### Issue 3: "EPSG:4326 required"
**Solution:** Always reproject to WGS84: `gdf = gdf.to_crs('epsg:4326')`

### Issue 4: "Out of memory errors"
**Solution:** Use `shape=(height, width)` to downsample the output resolution, or reduce AOI size.

### Issue 5: "Very slow processing"
**Solution:** Enable dask parallelization by default or reduce time_range window.

---

## 📦 Dependencies

All installed. Key packages:
- `planetary-computer` - Access Planetary Computer STAC
- `rasterio` - Raster data I/O
- `xarray` - N-dimensional arrays
- `geopandas` - Vector geospatial operations
- `scikit-learn` - ML model inference
- `rioxarray` - Raster + xarray integration

---

## 📈 Performance Characteristics

| Parameter | Time | Memory | Notes |
|-----------|------|--------|-------|
| Small AOI (100 km²) | 5-15 min | 2-4 GB | Per month of data |
| Medium AOI (1,000 km²) | 30-60 min | 4-8 GB | Per month of data |
| Large AOI (10,000 km²) | 2-4 hours | 8-16 GB | Consider splitting |
| Entire time series (2015-present) | Variable | High | May need days |

---

## 🎓 Example Use Cases

### Use Case 1: Monitor Flood in Specific Month
```python
processor = FloodProcessor(aoi_df=gdf, output_dir='./2019_jan', 
                          time_range='2019-01-01/2019-01-31')
```

### Use Case 2: Seasonal Analysis
```python
processor = FloodProcessor(aoi_df=gdf, output_dir='./monsoon_2019',
                          time_range='2019-06/2019-09')  # Monsoon season
```

### Use Case 3: Multi-Year Trends
```python
processor = FloodProcessor(aoi_df=gdf, output_dir='./trends',
                          time_range='2015/2021')  # 6-year analysis
```

---

## 📚 References

1. **Model Training:** CNES ALCD Open water masks - https://doi.org/10.5281/zenodo.3522069
2. **Water Baseline:** Global Surface Water - Pekel et al. 2016 - https://doi.org/10.1038/nature20584
3. **Planetary Computer:** Microsoft - https://planetarycomputer.microsoft.com/
4. **Sentinel-1 RTC:** Radiometrically Terrain Corrected products

---

## 🔗 Useful Links

- **Repository:** https://github.com/cordmaur/Sentinel1-Flood-Finder
- **Notebooks:** In `nbs/` folder of the repo
- **Docker Image:** `docker pull cordmaur/planetary:v1`

---

## ✅ Checklist Before Running

- [ ] AOI is in EPSG:4326 (WGS84)
- [ ] Geometries are valid (no self-intersections)
- [ ] Output directory exists and is writable
- [ ] Time range is in correct format
- [ ] Model file path is correct
- [ ] Sufficient disk space (depends on AOI size)
- [ ] Internet connection (downloads from Planetary Computer)

