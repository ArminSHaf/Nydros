"""
Flood Finder - Starter Script with Data Preprocessing
Automatically detects floods from Sentinel-1 SAR imagery

Requirements:
- Shapefile or GeoJSON file with your Area of Interest (AOI)
- Output directory where results will be saved

Author: AI Assistant
"""

import geopandas as gpd
from shapely.geometry import Polygon, box
import os
from pathlib import Path
from datetime import datetime


def validate_and_prepare_aoi(aoi_source):
    """
    Validate and prepare Area of Interest for Flood Finder.
    
    Args:
        aoi_source: Path to shapefile/geojson OR Shapely Polygon
        
    Returns:
        geopandas.GeoDataFrame: Validated and prepared GeoDataFrame
        
    Raises:
        ValueError: If AOI doesn't meet requirements
    """
    print("=" * 70)
    print("FLOOD FINDER: AOI VALIDATION AND PREPARATION")
    print("=" * 70)
    
    # Load AOI if file path provided
    if isinstance(aoi_source, str):
        print(f"\n📁 Loading AOI from: {aoi_source}")
        
        if not os.path.exists(aoi_source):
            raise FileNotFoundError(f"AOI file not found: {aoi_source}")
        
        if aoi_source.endswith('.shp'):
            gdf = gpd.read_file(aoi_source)
        elif aoi_source.endswith('.geojson') or aoi_source.endswith('.json'):
            gdf = gpd.read_file(aoi_source)
        else:
            raise ValueError("Supported formats: .shp, .geojson, .json")
            
        print(f"✓ Loaded {len(gdf)} feature(s)")
    else:
        # Assume it's a Shapely geometry
        print("\n📐 Using provided Shapely geometry")
        gdf = gpd.GeoDataFrame(geometry=[aoi_source], crs='epsg:4326')
    
    # Validation checks
    print("\n🔍 Validation Checks:")
    
    # Check 1: CRS
    print(f"  1. CRS Check: {gdf.crs}")
    if gdf.crs is None:
        print("     ⚠️  No CRS detected. Setting to EPSG:4326...")
        gdf.crs = 'epsg:4326'
    elif gdf.crs != 'EPSG:4326':
        print(f"     ⚠️  CRS is {gdf.crs}. Converting to EPSG:4326...")
        gdf = gdf.to_crs('epsg:4326')
    else:
        print("     ✓ CRS is correct (EPSG:4326)")
    
    # Check 2: Geometry validity
    print(f"  2. Geometry Validity:")
    valid_count = gdf.geometry.is_valid.sum()
    print(f"     {valid_count}/{len(gdf)} geometries are valid")
    if not gdf.geometry.is_valid.all():
        print("     ⚠️  Attempting to fix invalid geometries...")
        gdf['geometry'] = gdf.geometry.buffer(0)
        
        if not gdf.geometry.is_valid.all():
            raise ValueError("Cannot fix invalid geometries")
        print("     ✓ Fixed all invalid geometries")
    
    # Check 3: No null geometries
    print(f"  3. Null Geometry Check:")
    if gdf.geometry.isna().any():
        print("     ⚠️  Found null geometries. Removing...")
        gdf = gdf[gdf.geometry.notna()].copy()
    print(f"     ✓ No null geometries ({len(gdf)} features)")
    
    # Check 4: Geometry type
    print(f"  4. Geometry Type Check:")
    geom_types = gdf.geometry.geom_type.unique()
    print(f"     Found types: {', '.join(geom_types)}")
    if not gdf.geometry.geom_type.isin(['Polygon', 'MultiPolygon']).all():
        raise ValueError("Only Polygon and MultiPolygon geometries supported")
    print("     ✓ Geometry types are correct")
    
    # Check 5: Coordinate bounds
    print(f"  5. Coordinate Bounds Check:")
    bounds = gdf.total_bounds
    print(f"     West: {bounds[0]:.4f}, South: {bounds[1]:.4f}")
    print(f"     East: {bounds[2]:.4f}, North: {bounds[3]:.4f}")
    
    # Sanity check: WGS84 coordinates should be within [-180,180], [-90,90]
    if not (-180 <= bounds[0] <= 180 and -180 <= bounds[2] <= 180 and
            -90 <= bounds[1] <= 90 and -90 <= bounds[3] <= 90):
        raise ValueError("Coordinates out of valid WGS84 range")
    print("     ✓ Coordinates are within valid WGS84 range")
    
    # Check 6: Area size warning
    print(f"  6. Area Size Check:")
    area_km2 = gdf.to_crs('epsg:3857').geometry.area.sum() / 1e6
    print(f"     Total area: {area_km2:.1f} km²")
    if area_km2 > 50000:
        print("     ⚠️  Large area (>50,000 km²). Processing may be slow/memory-intensive")
    elif area_km2 < 10:
        print("     ⚠️  Very small area (<10 km²). May have insufficient data coverage")
    else:
        print("     ✓ Area size is reasonable")
    
    # Summary
    print("\n" + "=" * 70)
    print("✅ AOI VALIDATION COMPLETE")
    print("=" * 70)
    print(f"Ready to process: {len(gdf)} feature(s), Total area: {area_km2:.1f} km²\n")
    
    return gdf


def prepare_output_directory(output_dir):
    """Create and prepare output directory."""
    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)
    print(f"📁 Output directory ready: {output_path.absolute()}")
    return output_path


def create_example_aoi(region_name='alegrete'):
    """
    Create example AOI for testing.
    
    Args:
        region_name: 'alegrete' or 'general' or 'test'
        
    Returns:
        shapely.geometry.Polygon
    """
    regions = {
        'alegrete': {  # Alegrete, RS Brazil (flood site)
            'coords': [(-55.85, -29.75), (-55.85, -29.83),
                      (-55.73, -29.83), (-55.73, -29.75)],
            'name': 'Alegrete, Brazil'
        },
        'general': {  # General example
            'coords': [(0, 40), (0, 42), (2, 42), (2, 40)],
            'name': 'Test Region 1°x1°'
        },
        'test': {  # Very small test
            'coords': [(-55.8, -29.8), (-55.8, -29.78),
                      (-55.78, -29.78), (-55.78, -29.8)],
            'name': 'Small Test Area'
        }
    }
    
    if region_name not in regions:
        raise ValueError(f"Unknown region. Available: {', '.join(regions.keys())}")
    
    region = regions[region_name]
    print(f"\n📍 Using example region: {region['name']}")
    return Polygon(region['coords'])


# =============================================================================
# MAIN EXECUTION
# =============================================================================

if __name__ == "__main__":
    """
    Main script execution
    """
    
    print("\n" + "=" * 70)
    print("SENTINEL-1 FLOOD FINDER - DATA PREPARATION & EXECUTION")
    print("=" * 70)
    print(f"Start time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
    
    # Step 1: Create or load AOI
    print("STEP 1: Setting up Area of Interest")
    print("-" * 70)
    
    # Option A: Use example region (for testing)
    print("\nOptions for AOI:")
    print("  1. Use EXAMPLE region (Alegrete, Brazil) - for testing")
    print("  2. Provide PATH to shapefile/geojson")
    print("  3. Define coordinates manually")
    
    choice = input("\nSelect option (1-3) [default=1]: ").strip() or "1"
    
    if choice == "1":
        # Example uses Alegrete, Brazil flood from 2019
        aoi_polygon = create_example_aoi('alegrete')
        aoi_gdf = validate_and_prepare_aoi(aoi_polygon)
        
    elif choice == "2":
        file_path = input("Enter path to shapefile/geojson: ").strip()
        aoi_gdf = validate_and_prepare_aoi(file_path)
        
    elif choice == "3":
        print("\nEnter coordinates as (lon, lat) pairs")
        coords = []
        print("Enter at least 3 points. Empty line to finish:")
        while len(coords) < 3 or input("Add more points? (y/n) [default=n]: ").lower() == 'y':
            try:
                lon = float(input("  Longitude: "))
                lat = float(input("  Latitude: "))
                coords.append((lon, lat))
                print(f"    Added point {len(coords)}")
            except ValueError:
                print("    Invalid input. Please enter numbers.")
        
        # Close the polygon
        if coords[0] != coords[-1]:
            coords.append(coords[0])
        
        aoi_polygon = Polygon(coords)
        aoi_gdf = validate_and_prepare_aoi(aoi_polygon)
    else:
        print("Invalid option. Using example region.")
        aoi_polygon = create_example_aoi('alegrete')
        aoi_gdf = validate_and_prepare_aoi(aoi_polygon)
    
    # Step 2: Prepare output directory
    print("\n\nSTEP 2: Output Directory Setup")
    print("-" * 70)
    
    output_dir = input("\nEnter output directory [default=./flood_results]: ").strip() or "./flood_results"
    output_path = prepare_output_directory(output_dir)
    
    # Step 3: Time range selection
    print("\n\nSTEP 3: Time Range Selection")
    print("-" * 70)
    print("\nTime range format: YYYY-MM or YYYY-MM-DD")
    print("Example: '2019-01/2019-03' or '2019-01-01/2019-01-31'")
    print("Leave blank to use all available data (2015-present)")
    
    time_range = input("\nEnter time range (or leave blank): ").strip()
    if not time_range:
        time_range = None
        print("Using entire available time series (2015-present)")
    else:
        print(f"Time range: {time_range}")
    
    # Step 4: Processing parameters
    print("\n\nSTEP 4: Processing Parameters")
    print("-" * 70)
    
    print("\nAdvanced parameters (press Enter to use defaults):")
    lee_size = input("  Lee filter size [default=7]: ").strip()
    lee_size = int(lee_size) if lee_size else 7
    
    group_items = input("  Group multiple scenes per date? (y/n) [default=n]: ").lower() == 'y'
    
    use_gfm = input("  Use GFM water recurrence baseline? (y/n) [default=n]: ").lower() == 'y'
    
    print("\n" + "=" * 70)
    print("CONFIGURATION SUMMARY")
    print("=" * 70)
    print(f"  AOI Features: {len(aoi_gdf)}")
    print(f"  AOI Area: {aoi_gdf.to_crs('epsg:3857').geometry.area.sum()/1e6:.1f} km²")
    print(f"  Output Dir: {output_path.absolute()}")
    print(f"  Time Range: {time_range or 'All available (2015-present)'}")
    print(f"  Lee Filter Size: {lee_size}")
    print(f"  Group Items: {group_items}")
    print(f"  Use GFM Baseline: {use_gfm}")
    print("=" * 70)
    
    # Step 5: Ready to process
    print("\n✅ DATA PREPARATION COMPLETE!")
    print("\nNext steps:")
    print("  1. The AOI has been validated and prepared")
    print("  2. Use flood_finder_analysis.py to run the actual flood detection")
    print("  3. Or use this prepared GeoDataFrame in your own script")
    
    print("\n\nTo proceed with flood detection, run:")
    print(f"  python flood_finder_analysis.py --aoi-file <shapefile/geojson> --output {output_dir}")
    
    # Save the AOI for later use
    output_file = output_path / "aoi_prepared.geojson"
    aoi_gdf.to_file(output_file, driver='GeoJSON')
    print(f"\n💾 Prepared AOI saved to: {output_file}")
    
    print(f"\n\n✨ Ready to run flood detection analysis!")
    print(f"End time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
