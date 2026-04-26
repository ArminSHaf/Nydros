import zipfile
from pathlib import Path
import shutil

downloads = Path("copernicus_api-main/downloads")
for zip_path in downloads.rglob("*.zip"):
    print(f"Inspecting {zip_path.name}...")
    with zipfile.ZipFile(zip_path, 'r') as z:
        for info in z.infolist():
            if info.filename.endswith(('.png', '.jpg', '.jpeg', '.jp2', '.tif', '.tiff')):
                print("  -", info.filename)
