"""
Flood Finder - Main Analysis Script
Runs flood detection on prepared AOI

Requires:
- Prepared GeoDataFrame (from flood_finder_prep.py)
- Model file (RF_Model_v2.joblib) should be in the repo

Author: AI Assistant
"""

import geopandas as gpd
import argparse
from pathlib import Path
from datetime import datetime
import logging
import sys


def setup_logging(output_dir):
    """Configure logging."""
    log_file = Path(output_dir) / "flood_finder.log"
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler(log_file),
            logging.StreamHandler()
        ]
    )
    return logging.getLogger(__name__)


def find_model_file():
    """Find the pre-trained RF model."""
    # Look in common locations
    search_paths = [
        Path('./flood_finder_repo/model/RF_Model_v2.joblib'),
        Path('./model/RF_Model_v2.joblib'),
        Path('../model/RF_Model_v2.joblib'),
        Path('flood_finder_repo/model/RF_Model_v2.joblib'),
    ]
    
    for path in search_paths:
        if path.exists():
            return path
    
    raise FileNotFoundError(
        "Could not find RF_Model_v2.joblib. "
        "Please download it from: "
        "https://github.com/cordmaur/Sentinel1-Flood-Finder"
    )


def run_flood_detection(aoi_gdf, output_dir, time_range=None, 
                       lee_size=7, group_items=False, use_gfm=False):
    """
    Run flood detection analysis.
    
    Args:
        aoi_gdf: GeoDataFrame with Area of Interest
        output_dir: Output directory path
        time_range: Time range string (optional)
        lee_size: Lee filter size
        group_items: Whether to group items
        use_gfm: Use GFM baseline
    """
    
    logger = setup_logging(output_dir)
    
    logger.info("=" * 70)
    logger.info("SENTINEL-1 FLOOD FINDER - ANALYSIS")
    logger.info("=" * 70)
    logger.info(f"Start time: {datetime.now()}")
    
    # Import here to avoid issues if dependencies aren't available
    try:
        from flood_finder import FloodProcessor
        from flood_finder.reporter import ProcessorReporter
    except ImportError as e:
        logger.error(f"Failed to import flood_finder: {e}")
        logger.error("Make sure it's installed: pip install git+https://github.com/cordmaur/Sentinel1-Flood-Finder.git@main")
        sys.exit(1)
    
    # Validate input
    logger.info(f"Input AOI: {len(aoi_gdf)} features, {aoi_gdf.to_crs('epsg:3857').geometry.area.sum()/1e6:.1f} km²")
    logger.info(f"Output directory: {Path(output_dir).absolute()}")
    
    try:
        # Step 1: Initialize FloodProcessor
        logger.info("\n[1/4] Initializing FloodProcessor...")
        processor = FloodProcessor(
            aoi_df=aoi_gdf,
            output_dir=str(output_dir),
            time_range=time_range,
            lee_size=lee_size,
            group_items=group_items,
            print_log=True,
        )
        logger.info("✓ FloodProcessor initialized")
        
        # Step 2: Find water bodies
        logger.info("\n[2/4] Finding water bodies...")
        model_path = find_model_file()
        logger.info(f"Using model: {model_path}")
        
        processor.find_water(
            model_path=str(model_path),
            use_gfm=use_gfm,
            resume=True
        )
        logger.info("✓ Water detection complete")
        
        # Step 3: Process floods
        logger.info("\n[3/4] Processing flood extents...")
        processor.process_floods(use_hand=False)
        logger.info("✓ Flood processing complete")
        
        # Step 4: Generate report
        logger.info("\n[4/4] Generating report...")
        try:
            reporter = ProcessorReporter(processor, 'Flood Analysis')
            report_path = Path(output_dir) / 'reports'
            report_path.mkdir(parents=True, exist_ok=True)
            
            logger.info("Creating PDF report...")
            reporter.create_report()
            logger.info(f"✓ Report saved to {report_path}")
        except Exception as e:
            logger.warning(f"Could not generate report: {e}")
        
        # Step 5: Summary statistics
        logger.info("\n" + "=" * 70)
        logger.info("ANALYSIS COMPLETE - SUMMARY")
        logger.info("=" * 70)
        
        # Display available dates
        dates = processor.finder.s1imagery.dates
        logger.info(f"Available dates: {len(dates)} observations")
        logger.info(f"  First: {dates[0]}")
        logger.info(f"  Last: {dates[-1]}")
        
        # Display data table if available
        if 'data_table' in processor:
            data_table = processor['data_table']
            logger.info(f"\nFlood Statistics:")
            logger.info(data_table.describe())
        
        logger.info(f"\nOutput files saved to: {Path(output_dir).absolute()}")
        logger.info("  - waters/     : Water extent masks (NetCDF)")
        logger.info("  - floods/     : Flood maps (NetCDF)")
        logger.info("  - reports/    : PDF reports")
        logger.info("  - logs/       : Processing logs")
        
        logger.info(f"\nEnd time: {datetime.now()}")
        logger.info("=" * 70)
        logger.info("✅ FLOOD DETECTION SUCCESSFUL")
        logger.info("=" * 70)
        
        return processor
        
    except Exception as e:
        logger.error(f"❌ Error during flood detection: {e}", exc_info=True)
        sys.exit(1)


def visualize_results(processor, output_dir):
    """Create visualizations of results."""
    logger = logging.getLogger(__name__)
    
    try:
        import matplotlib.pyplot as plt
        import contextily as cx
        
        logger.info("\nGenerating visualizations...")
        
        # Plot 1: Available dates
        fig, ax = plt.subplots(figsize=(12, 6))
        processor['data_table'].plot(ax=ax)
        ax.set_title('Water Extent Time Series')
        ax.set_ylabel('Area (pixels)')
        ax.set_xlabel('Date')
        plt.tight_layout()
        plt.savefig(Path(output_dir) / 'plot_01_timeseries.png', dpi=100)
        plt.close()
        
        logger.info("✓ Visualization saved: plot_01_timeseries.png")
        
        # Plot 2: Flood extent for maximum flood date
        try:
            # Find date with maximum flood
            max_date = processor['data_table'].idxmax(axis=0)[0]  # Adjust based on structure
            
            fig = processor.plot_flood(
                date=str(max_date),
                background=cx.providers.OpenStreetMap.Mapnik,
                recurrence_threshold=10,
                figsize=(14, 10)
            )
            
            # Save the figure if it was returned
            if fig:
                fig.savefig(Path(output_dir) / 'plot_02_max_flood.png', dpi=100, bbox_inches='tight')
                plt.close(fig)
                logger.info(f"✓ Visualization saved: plot_02_max_flood.png (date: {max_date})")
        except Exception as e:
            logger.warning(f"Could not create max flood plot: {e}")
        
    except ImportError:
        logger.warning("matplotlib/contextily not available for visualization")
    except Exception as e:
        logger.warning(f"Error creating visualizations: {e}")


def main():
    """Main entry point."""
    parser = argparse.ArgumentParser(
        description='Sentinel-1 Flood Finder - Flood Detection Analysis'
    )
    parser.add_argument(
        '--aoi-file',
        type=str,
        default='./flood_results/aoi_prepared.geojson',
        help='Path to AOI file (shapefile or geojson)'
    )
    parser.add_argument(
        '--output',
        type=str,
        default='./flood_results',
        help='Output directory'
    )
    parser.add_argument(
        '--time-range',
        type=str,
        default=None,
        help='Time range (e.g., "2019-01/2019-03")'
    )
    parser.add_argument(
        '--lee-size',
        type=int,
        default=7,
        help='Lee filter size in pixels'
    )
    parser.add_argument(
        '--group-items',
        action='store_true',
        help='Group multiple scenes per date'
    )
    parser.add_argument(
        '--use-gfm',
        action='store_true',
        help='Use GFM water recurrence baseline'
    )
    
    args = parser.parse_args()
    
    # Setup logging
    output_path = Path(args.output)
    output_path.mkdir(parents=True, exist_ok=True)
    logger = setup_logging(output_path)
    
    logger.info("Starting Flood Finder Analysis")
    
    # Load AOI
    logger.info(f"Loading AOI from: {args.aoi_file}")
    if not Path(args.aoi_file).exists():
        logger.error(f"AOI file not found: {args.aoi_file}")
        logger.info("Run flood_finder_prep.py first to prepare your AOI")
        sys.exit(1)
    
    aoi_gdf = gpd.read_file(args.aoi_file)
    
    # Run analysis
    processor = run_flood_detection(
        aoi_gdf=aoi_gdf,
        output_dir=args.output,
        time_range=args.time_range,
        lee_size=args.lee_size,
        group_items=args.group_items,
        use_gfm=args.use_gfm
    )
    
    # Create visualizations
    visualize_results(processor, args.output)
    
    print("\n✨ Flood detection analysis complete!")
    print(f"📁 Results saved to: {output_path.absolute()}")


if __name__ == "__main__":
    main()
