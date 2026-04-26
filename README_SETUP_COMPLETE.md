# SENTINEL-1 FLOOD FINDER - SETUP COMPLETE ✅

## 📦 What You Have

You now have the complete **Sentinel-1 Flood Finder** package installed and ready to use. This is an ML-powered tool for detecting floods from satellite SAR imagery.

---

## 📂 Files in Your Workspace

| File | Purpose |
|------|---------|
| `FLOOD_FINDER_GUIDE.md` | **Complete technical documentation** - Read first! |
| `flood_finder_prep.py` | **Data preparation script** - Prepare your AOI and validate input |
| `flood_finder_analysis.py` | **Main analysis script** - Run flood detection |
| `flood_finder_examples.py` | **Example code** - Learn how to use the library |
| `Galati.py` | Your original Copernicus Sentinel-1 download script |
| `flood_finder_repo/` | Cloned source code (optional) |

---

## 🚀 Quick Start (3 Steps)

### Step 1: Prepare Your Data ⏱️ ~5 minutes
```bash
python flood_finder_prep.py
```

**What it does:**
- Validates your Area of Interest (AOI)
- Checks CRS is EPSG:4326 (WGS84)
- Validates geometries
- Creates output directory
- **Exports prepared AOI as GeoJSON**

**Options in the script:**
- Use example region (Alegrete, Brazil) for testing
- Load shapefile or GeoJSON
- Define coordinates manually

### Step 2: Run Flood Detection ⏱️ 10-60 minutes (depends on AOI size)
```bash
python flood_finder_analysis.py --aoi-file flood_results/aoi_prepared.geojson --output flood_results
```

**What it does:**
- Downloads Sentinel-1 RTC imagery from Planetary Computer
- Applies ML model for water detection
- Creates flood maps and statistics
- Generates PDF report
- Saves all intermediate data

### Step 3: Review Results ⏱️ ~2 minutes
```bash
# Check output files
ls -R flood_results/
```

**Output structure:**
```
flood_results/
├── waters/              # Water extent masks (NetCDF)
├── floods/              # Flood maps (NetCDF)
├── reports/             # PDF reports
├── logs/                # Processing logs
└── aoi_prepared.geojson # Your prepared AOI
```

---

## 📋 Data Format Requirements

### Input: Area of Interest (AOI)

**Must be:**
- ✅ CRS: EPSG:4326 (WGS84)
- ✅ Format: GeoJSON or Shapefile
- ✅ Geometry: Polygon or MultiPolygon
- ✅ Coordinates: (Longitude, Latitude)

**Example GeoJSON:**
```json
{
  "type": "FeatureCollection",
  "features": [{
    "type": "Feature",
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
  }]
}
```

**Example Python:**
```python
from shapely.geometry import Polygon
import geopandas as gpd

coords = [(-55.85, -29.75), (-55.85, -29.83), 
          (-55.73, -29.83), (-55.73, -29.75)]
polygon = Polygon(coords)
gdf = gpd.GeoDataFrame(geometry=[polygon], crs='epsg:4326')
```

### Time Parameters

**Format:** `YYYY-MM` or `YYYY-MM-DD`

**Examples:**
- `'2019p01'` - January 2019
- `'2019-01/2019-03'` - January-March 2019
- `'2019'` - Entire year 2019
- `None` - All available (2015-present)

### Data Sources

**Automatic:**
- Sentinel-1 RTC (Radiometrically Terrain Corrected) imagery
- Source: Microsoft Planetary Computer
- Download: Automatic (no login required)
- Availability: 2014-present
- Frequency: 6-12 day revisit (orbit-dependent)

---

## 🔄 Processing Pipeline

```
Input AOI
    ↓
Download Sentinel-1 RTC imagery from Planetary Computer
    ↓
Apply noise removal (Lee filter)
    ↓
Calculate VV/VH polarization ratios
    ↓
Apply pre-trained Random Forest model
    ↓
Detect water pixels
    ↓
Filter using water recurrence baseline (optional)
    ↓
Create time series of water extents
    ↓
Generate flood maps and statistics
    ↓
Create PDF report
    ↓
Output results
```

---

## 💡 How to Use with Your Data

### Option 1: From Our Example (Recommended for first run)
```python
# Use built-in example region
python flood_finder_prep.py
# Select option 1: "Use EXAMPLE region"
```

→ Processing time: ~15-30 minutes
→ Data: Alegrete, Brazil (actual 2019 flood event)

### Option 2: From Your Shapefile
```python
# Prepare shapefile
python flood_finder_prep.py
# Select option 2: "Provide PATH to shapefile/geojson"
# Enter: /path/to/your/file.shp
```

→ Processing time: Depends on AOI size
→ Data: Your region, your time range

### Option 3: From Coordinates
```python
# Define by coordinates
python flood_finder_prep.py
# Select option 3: "Define coordinates manually"
# Enter coordinates (lon, lat) one by one
```

→ Interactive coordinate entry
→ Instant validation

---

## 🐍 Python API (Advanced)

### Direct Python Usage (No Scripts)

```python
import geopandas as gpd
from shapely.geometry import Polygon
from flood_finder.floodprocessor import FloodProcessor

# Define AOI
polygon = Polygon([(-55.85, -29.75), (-55.85, -29.83), 
                   (-55.73, -29.83), (-55.73, -29.75)])
gdf = gpd.GeoDataFrame(geometry=[polygon], crs='epsg:4326')

# Create processor
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    time_range='2019-01/2019-03'
)

# Find water
processor.find_water(
    model_path='./flood_finder_repo/model/RF_Model_v2.joblib',
    use_gfm=False,
    resume=True
)

# Process floods
processor.process_floods(use_hand=False)

# Access results
available_dates = processor.finder.s1imagery.dates
statistics = processor['data_table']
water_extents = processor['waters']

# Visualize
processor.plot_flood(date='2019-01-18')

# Generate report
from flood_finder.reporter import ProcessorReporter
reporter = ProcessorReporter(processor, 'My Flood Analysis')
reporter.create_report()
```

---

## 📊 Output Data Format

### NetCDF (Network Common Data Form)

All processing outputs are saved as **NetCDF4** files (xarray compatible):

```python
import xarray as xr

# Load water mask
waters = xr.open_dataset('flood_results/waters/2019-01-18.nc')
print(waters)  # Shows dimensions and variables

# Access data
water_mask = waters['water'].values  # numpy array
water_data = waters['water']  # xarray DataArray

# Spatial operations with rioxarray
import rioxarray
projected = water_data.rio.reproject('epsg:3857')

# Save as GeoTIFF
water_data.rio.to_raster('water_mask.tif')
```

### Accessing Results

```python
# Loaded processor has:
processor['waters']              # Water extent masks (xarray)
processor['floods']              # Flood maps (xarray)
processor['data_table']          # Statistics DataFrame
processor.finder.s1imagery       # S1 imagery accessor
processor.finder.s1imagery.dates # Available dates list
```

---

## ⚙️ Common Customizations

### Finer Resolution Output
```python
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    shape=(512, 512)  # 512x512 pixel output (finer than default)
)
```

### Larger Area Processing
```python
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    shape=(256, 256)  # 256x256 (coarser for memory efficiency)
)
```

### No Speckle Filtering
```python
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    lee_size=None  # Skip Lee filter
)
```

### Include Water Baseline
```python
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    # Then in find_water:
)
processor.find_water(use_gfm=True)  # Use Global Flood Monitoring
```

---

## 🆘 Troubleshooting

### Problem: "No data available for AOI"
- **Cause:** Sentinel-1 has gaps in coverage
- **Solution:** Try larger AOI or different time range
- **Check:** https://lfmc.uni-jena.de (coverage checker)

### Problem: "Memory error / Out of RAM"
- **Cause:** AOI too large or resolution too fine
- **Solution:** Set `shape=(128, 128)` or reduce AOI size
- **Alternative:** Process in chunks over time

### Problem: "Model file not found"
- **Cause:** Missing RF_Model_v2.joblib
- **Solution:** Download from: https://github.com/cordmaur/Sentinel1-Flood-Finder/tree/main/model

### Problem: "CRS must be EPSG:4326"
- **Cause:** Input data in different projection
- **Solution:** `gdf = gdf.to_crs('epsg:4326')` before processing

### Problem: "Connection timeout / Download error"
- **Cause:** Planetary Computer API unreachable
- **Solution:** Check internet connection, retry later

---

## 📈 Performance Expectations

| Scenario | Time | Memory | Notes |
|----------|------|--------|-------|
| Small area (50 km²), 1 month | 5-15 min | 2 GB | Fast |
| Medium area (500 km²), 1 month | 15-45 min | 4-6 GB | Typical |
| Large area (2000 km²), 1 month | 1-3 hours | 8-12 GB | Slow |
| Multi-year (2015-2021) | Days | Variable | Plan accordingly |

---

## ✅ Integration with Your Existing Script

Your `Galati.py` script downloads Sentinel-1 data. You can:

**Option A: Use Flood Finder** (Recommended)
- Flood Finder automatically downloads from Planetary Computer
- No need to manually download
- Better preprocessed data (RTC - Radiometrically Terrain Corrected)

**Option B: Integrate Both**
```python
# Keep Galati.py for specific downloads
# Use Flood Finder for processing
# Flood Finder will enhance and properly process the data
```

---

## 📚 Next Steps

### For Quick Testing:
1. Run `python flood_finder_prep.py` (select option 1)
2. Run `python flood_finder_analysis.py`
3. Check `flood_results/` for output

### For Production Use:
1. Prepare your AOI data
2. Run data validation with `flood_finder_prep.py`
3. Run analysis with `flood_finder_analysis.py`
4. Integrate into your pipeline

### For Learning:
1. Read `FLOOD_FINDER_GUIDE.md` (comprehensive guide)
2. Run `python flood_finder_examples.py`
3. Check cloned repo examples in `flood_finder_repo/nbs/`

---

## 📞 Support

### Documentation:
- **Complete Guide:** `FLOOD_FINDER_GUIDE.md` ← **READ THIS FIRST**
- **GitHub:** https://github.com/cordmaur/Sentinel1-Flood-Finder
- **Examples:** `flood_finder_examples.py`

### Issues:
- Check `flood_results/logs/` for detailed error messages
- Review output validation at start of analysis
- Enable `print_log=True` for verbose output

---

## 🎯 Summary - What to Do Now

### ✅ Installed and Ready:

```
✓ S1FloodFinder package
✓ All dependencies (gdal, geopandas, rasterio, etc.)
✓ Pre-trained ML model
✓ Data preparation scripts
✓ Analysis scripts
✓ Documentation
```

### 🚀 To Start Using:

```bash
# Step 1: Prepare your data
python flood_finder_prep.py

# Step 2: Run analysis
python flood_finder_analysis.py --aoi-file flood_results/aoi_prepared.geojson --output flood_results

# Step 3: Review results in flood_results/
```

### 📖 To Learn More:

1. **Read:** `FLOOD_FINDER_GUIDE.md`
2. **See Examples:** `python flood_finder_examples.py`
3. **Check Notebooks:** In `flood_finder_repo/nbs/`

---

**You're all set! Ready to detect floods from Sentinel-1 SAR imagery.** 🌊🛰️

Questions? Check the guide or repository documentation.

