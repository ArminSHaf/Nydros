"""
Quick Start Example - Flood Finder
Simplest way to get started with flood detection

This script shows the minimal code needed to run flood detection
on a predefined region (Alegrete, Brazil - 2019)
"""

import geopandas as gpd
from shapely.geometry import Polygon
from pathlib import Path


def example_1_simple_alegrete():
    """
    Example 1: Detect floods in Alegrete, Brazil (Jan-Mar 2019)
    This is where a major flood occurred in January 2019
    """
    print("=" * 70)
    print("EXAMPLE 1: Simple Flood Detection - Alegrete, Brazil (2019)")
    print("=" * 70)
    
    # Step 1: Define Area of Interest (AOI) as coordinates
    # Format: (longitude, latitude) for each corner
    coords = [
        (-55.85, -29.75),  # Southwest
        (-55.85, -29.83),  # Northwest
        (-55.73, -29.83),  # Northeast
        (-55.73, -29.75),  # Southeast
        (-55.85, -29.75),  # Close polygon
    ]
    
    # Create Polygon and GeoDataFrame
    polygon = Polygon(coords)
    gdf = gpd.GeoDataFrame(geometry=[polygon], crs='epsg:4326')
    
    print("\n✓ AOI created:")
    print(f"  Location: Alegrete, Brazil")
    print(f"  Coordinates: {coords}")
    print(f"  Area: {gdf.to_crs('epsg:3857').geometry.area.sum()/1e6:.1f} km²")
    
    # Step 2: Import flood finder
    from flood_finder.floodprocessor import FloodProcessor
    from flood_finder.reporter import ProcessorReporter
    
    # Step 3: Create output directory
    output_dir = Path('./flood_results_example1')
    output_dir.mkdir(parents=True, exist_ok=True)
    
    print(f"\n✓ Output directory: {output_dir.absolute()}")
    
    # Step 4: Initialize FloodProcessor
    print("\n[Processing...] This will take 5-30 minutes depending on data availability")
    
    processor = FloodProcessor(
        aoi_df=gdf,
        output_dir=str(output_dir),
        time_range='2019-01/2019-03',  # January to March 2019
        lee_size=7,
        print_log=True
    )
    
    print("\n✓ FloodProcessor initialized")
    
    # Step 5: Find water bodies
    print("\nFinding water bodies...")
    processor.find_water(
        model_path='./flood_finder_repo/model/RF_Model_v2.joblib',
        use_gfm=False,
        resume=True
    )
    print("✓ Water detection complete")
    
    # Step 6: Process floods
    print("\nProcessing flood extents...")
    processor.process_floods(use_hand=False)
    print("✓ Flood processing complete")
    
    # Step 7: Generate report
    print("\nGenerating report...")
    try:
        reporter = ProcessorReporter(processor, 'Alegrete Flood 2019')
        reporter.create_report()
        print("✓ Report generated")
    except Exception as e:
        print(f"⚠️  Could not generate report: {e}")
    
    # Step 8: Access results
    print("\nResults:")
    print(f"  Available dates: {len(processor.finder.s1imagery.dates)}")
    print(f"  Output saved to: {output_dir.absolute()}")
    print(f"  - waters/   : Water extent masks")
    print(f"  - floods/   : Flood maps")
    print(f"  - reports/  : PDF report")
    
    # Step 9: Visualize
    import matplotlib.pyplot as plt
    import contextily as cx
    
    print("\nVisualization:")
    # Plot flood extent for maximum flood
    try:
        processor.plot_flood(
            date='2019-01-18',
            background=cx.providers.OpenStreetMap.Mapnik,
            recurrence_threshold=10
        )
        plt.savefig(output_dir / 'flood_map.png', dpi=100, bbox_inches='tight')
        print("✓ Flood map saved: flood_map.png")
    except:
        print("⚠️  Could not create flood visualization")
    
    return processor


def example_2_custom_region():
    """
    Example 2: Custom region - define your own coordinates
    """
    print("\n\n" + "=" * 70)
    print("EXAMPLE 2: Custom Region")
    print("=" * 70)
    
    # Define your own region by specifying corner coordinates
    # You can use geojson.io to get coordinates from a map
    
    print("\n📌 To use your own region:")
    print("  1. Go to https://geojson.io")
    print("  2. Draw a polygon over your region of interest")
    print("  3. Copy the GeoJSON from the right panel")
    print("  4. Save it to a file (e.g., my_region.geojson)")
    print("  5. Load with: gdf = gpd.read_file('my_region.geojson')")
    
    # Example with another region
    print("\nExample: Loading from file")
    print("  gdf = gpd.read_file('path/to/your/region.geojson')")
    print("  gdf = gdf.to_crs('epsg:4326')  # Ensure correct CRS")
    
    # Then use it same way as Example 1
    print("  processor = FloodProcessor(aoi_df=gdf, output_dir='./results')")


def example_3_time_series():
    """
    Example 3: Multi-year time series analysis
    """
    print("\n\n" + "=" * 70)
    print("EXAMPLE 3: Multi-Year Time Series Analysis")
    print("=" * 70)
    
    print("\nTo analyze multiple years:")
    print("  processor = FloodProcessor(")
    print("      aoi_df=gdf,")
    print("      output_dir='./flood_results',")
    print("      time_range='2015/2021'  # 6 years of data")
    print("  )")
    
    print("\nTime range formats supported:")
    print("  - '2019'              : Entire year 2019")
    print("  - '2019-01'           : January 2019")
    print("  - '2019-01-01'        : Specific date")
    print("  - '2019-01/2019-03'   : January to March 2019")
    print("  - '2015/2021'         : 2015 to 2021")
    print("  - None/omitted        : All available data (2015-present)")
    
    print("\n⚠️  Warning: Multi-year analysis takes longer and uses more memory!")
    print("  Consider breaking into seasons or years if too slow.")


def example_4_access_data():
    """
    Example 4: Access and analyze processed data
    """
    print("\n\n" + "=" * 70)
    print("EXAMPLE 4: Accessing and Analyzing Results")
    print("=" * 70)
    
    print("\nAfter processing, access results with:")
    print("""
# Get available dates
dates = processor.finder.s1imagery.dates
print(f"Available dates: {dates}")

# Get data table with statistics
data_table = processor['data_table']
print(data_table)

# Access water extent maps
waters = processor['waters']  # xarray Dataset
print(f"Water extents: {waters}")

# Load specific NetCDF file
import xarray as xr
waters = xr.open_dataset('flood_results/waters/2019-01-18.nc')

# Extract numpy array
water_mask = waters['water'].values

# Plot specific date
processor.plot_flood(date='2019-01-18')

# Get Sentinel-1 imagery for visualization
s1_image = processor.finder.s1imagery['2019-01-18']
s1_image.plot.imshow()  # xarray visualization
    """)


def example_5_batch_processing():
    """
    Example 5: Process multiple regions
    """
    print("\n\n" + "=" * 70)
    print("EXAMPLE 5: Batch Processing Multiple Regions")
    print("=" * 70)
    
    print("\nExample code for processing multiple regions:")
    print("""
import geopandas as gpd
from flood_finder.floodprocessor import FloodProcessor

# Define multiple regions
regions = {
    'region1': gpd.read_file('region1.geojson'),
    'region2': gpd.read_file('region2.geojson'),
    'region3': gpd.read_file('region3.geojson'),
}

# Process each
for name, gdf in regions.items():
    print(f"Processing {name}...")
    
    processor = FloodProcessor(
        aoi_df=gdf,
        output_dir=f'./results/{name}',
        time_range='2019-01/2019-03'
    )
    
    processor.find_water(
        model_path='./model/RF_Model_v2.joblib',
        use_gfm=False,
        resume=True
    )
    
    processor.process_floods(use_hand=False)
    print(f"  ✓ {name} complete")
    """)


def example_6_advanced():
    """
    Example 6: Advanced options
    """
    print("\n\n" + "=" * 70)
    print("EXAMPLE 6: Advanced Configuration")
    print("=" * 70)
    
    print("\nFloodProcessor advanced parameters:")
    print("""
processor = FloodProcessor(
    aoi_df=gdf,
    output_dir='./results',
    time_range='2019-01/2019-03',
    
    # Processing options
    lee_size=7,              # Speckle filter size (3-15)
    group_items=False,       # Group scenes by date
    max_nodata=0.05,         # Max 5% missing data tolerance
    shape=None,              # Custom output resolution (height, width)
    print_log=True,          # Print progress
)

# find_water() advanced:
processor.find_water(
    model_path='./model/RF_Model_v2.joblib',
    use_gfm=False,           # Use Global Flood Monitoring baseline
    resume=True              # Skip if already processed
)

# process_floods() advanced:
processor.process_floods(
    use_hand=False           # Use HAND (Height Above Nearest Drainage)
)

# plot_flood() advanced:
processor.plot_flood(
    date='2019-01-18',
    background=None,         # Basemap (contextily.providers)
    recurrence_threshold=10, # Filter permanent water
    figsize=(12, 10),
    cmap='Reds'              # Colormap
)
    """)


if __name__ == "__main__":
    print("\n")
    print("╔" + "═" * 68 + "╗")
    print("║" + " " * 68 + "║")
    print("║" + "    SENTINEL-1 FLOOD FINDER - QUICK START EXAMPLES".center(68) + "║")
    print("║" + " " * 68 + "║")
    print("╚" + "═" * 68 + "╝")
    
    print("\nAvailable examples:")
    print("  1. Simple example (Alegrete, Brazil - 2019)")
    print("  2. Custom region")
    print("  3. Multi-year time series")
    print("  4. Accessing results")
    print("  5. Batch processing")
    print("  6. Advanced configuration")
    
    choice = input("\nSelect example (1-6) [default=show all]: ").strip() or "all"
    
    if choice == "1":
        try:
            example_1_simple_alegrete()
        except ImportError:
            print("\n❌ flood_finder package not installed")
            print("Install with: pip install git+https://github.com/cordmaur/Sentinel1-Flood-Finder.git@main")
    elif choice == "2":
        example_2_custom_region()
    elif choice == "3":
        example_3_time_series()
    elif choice == "4":
        example_4_access_data()
    elif choice == "5":
        example_5_batch_processing()
    elif choice == "6":
        example_6_advanced()
    else:
        example_1_simple_alegrete() if input("Run Example 1?) (y/n): ").lower() == 'y' else None
        example_2_custom_region()
        example_3_time_series()
        example_4_access_data()
        example_5_batch_processing()
        example_6_advanced()
    
    print("\n\n" + "=" * 70)
    print("For more information, see: FLOOD_FINDER_GUIDE.md")
    print("=" * 70)
