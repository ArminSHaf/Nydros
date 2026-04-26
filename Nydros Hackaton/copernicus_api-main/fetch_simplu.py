import argparse
import os
import requests
from datetime import date, timedelta
from dotenv import load_dotenv

load_dotenv()
CLIENT_ID = os.getenv("COPERNICUS_CLIENT_ID", "sh-9e88b15b-ddab-42c8-bf43-9930b44e2acd")
CLIENT_SECRET = os.getenv("COPERNICUS_CLIENT_SECRET", "6NZTMdymHy6VK71BtYlwCA8wdUXF3stp")

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process"

EVALSCRIPTS = {
    "SENTINEL-1": {
        "type": "sentinel-1-grd",
        "script": """//VERSION=3
function setup() {
  return { input: ["VV"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  let val = Math.max(0, Math.log10(sample.VV) + 2) / 2;
  return [val, val, val];
}"""
    },
    "SENTINEL-2": {
        "type": "sentinel-2-l2a",
        "script": """//VERSION=3
function setup() {
  return { input: ["B04", "B03", "B02"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  return [2.5 * sample.B04, 2.5 * sample.B03, 2.5 * sample.B02];
}"""
    },
    "SENTINEL-3": {
        "type": "sentinel-3-olci",
        "script": """//VERSION=3
function setup() {
  return { input: ["B08", "B06", "B04", "dataMask"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  if (sample.dataMask === 0) return [0,0,0];
  return [sample.B08*2.5, sample.B06*2.5, sample.B04*2.5];
}"""
    },
    "SENTINEL-5P": {
        "type": "sentinel-5p-l2",
        "script": """//VERSION=3
function setup() {
  return { input: ["NO2"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  let val = sample.NO2 * 10000;
  return [val, val*.5, 0];
}"""
    }
}

def get_token():
    res = requests.post(TOKEN_URL, data={"grant_type": "client_credentials", "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET})
    if res.status_code == 200:
        return res.json()["access_token"]
    raise Exception(f"Eroare token: {res.text}")

def get_bbox(location: str):
    res = requests.get("https://nominatim.openstreetmap.org/search", params={"q": location, "format": "jsonv2", "limit": 1}, headers={"User-Agent": "cdse-fetcher-bot"})
    b = res.json()[0]["boundingbox"]
    return [float(b[2]), float(b[0]), float(b[3]), float(b[1])]

def fetch_image(sat, bbox, token, out_folder, start, end):
    payload = {
        "input": {
            "bounds": {"bbox": bbox},
            "data": [{"type": EVALSCRIPTS[sat]["type"], "dataFilter": {"timeRange": {"from": f"{start}T00:00:00Z", "to": f"{end}T23:59:59Z"}}}]
        },
        "output": {"width": 1024, "height": 1024, "responses": [{"identifier": "default", "format": {"type": "image/jpeg"}}]},
        "evalscript": EVALSCRIPTS[sat]["script"]
    }
    print(f"[{sat}] Extracting visual map...")
    res = requests.post(PROCESS_URL, json=payload, headers={"Authorization": f"Bearer {token}"})
    if res.status_code == 200:
        os.makedirs(out_folder, exist_ok=True)
        with open(os.path.join(out_folder, f"{sat}_Bucuresti.jpg"), "wb") as f:
            f.write(res.content)
        print(f" ✓ Gata: {sat}_Bucuresti.jpg")
    else:
        print(f" X Failed {sat}:", res.status_code)

def main():
    token = get_token()
    bbox = get_bbox("Bucuresti, Romania")
    out_dir = "Imagini_Bucuresti_Gata"
    end_date = date.today()
    start_date = end_date - timedelta(days=15)
    
    print(f"Am gasit bbox:{bbox}. Generam imaginile JPG finale...\n")
    for sat in EVALSCRIPTS.keys():
        fetch_image(sat, bbox, token, out_dir, start_date.isoformat(), end_date.isoformat())

if __name__ == "__main__":
    main()
