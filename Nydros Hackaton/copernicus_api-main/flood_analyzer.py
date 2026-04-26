import argparse
import os
import requests
import urllib.parse
from datetime import date, timedelta
from dotenv import load_dotenv

load_dotenv()
CLIENT_ID = os.getenv("COPERNICUS_CLIENT_ID", "sh-9e88b15b-ddab-42c8-bf43-9930b44e2acd")
CLIENT_SECRET = os.getenv("COPERNICUS_CLIENT_SECRET", "6NZTMdymHy6VK71BtYlwCA8wdUXF3stp")

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process"

# Evalscripturi SPECIALE pentru DETECTIA INUNDATIILOR (Floods)
EVALSCRIPTS = {
    "S1_SAR_Flood_Map": {
        "type": "sentinel-1-grd",
        "description": "Imagine SAR. Penetreaza norii grosi. Apa absoarbe radarul si apare albastru-inchis, restul pamantului e deschis.",
        "script": """//VERSION=3
function setup() {
  return { input: ["VV", "VH", "dataMask"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  if (sample.dataMask === 0) return [0, 0, 0];
  let vv = Math.max(0, Math.log10(sample.VV) + 2) / 2;
  let vh = Math.max(0, Math.log10(sample.VH) + 2) / 2;
  
  // Conditie pt aripa de radar joasa => apa vizibila (ex: apa absoarbe radarul)
  if (vv < 0.15 && vh < 0.05) {
    return [0, 0.4, 0.9]; // Coloram apa cu albastru evident
  }
  return [vh, vv, vh]; // Vegetatia si pamantul apar verzui-gri
}"""
    },
    "S2_Apa_Index_NDWI": {
        "type": "sentinel-2-l2a",
        "description": "Indexul de umiditate NDWI - coloreaza instant cu albastru clar zonele masiv inundate/apa.",
        "script": """//VERSION=3
function setup() {
  return { input: ["B03", "B08", "dataMask"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  if (sample.dataMask === 0) return [0, 0, 0];
  let ndwi = (sample.B03 - sample.B08) / (sample.B03 + sample.B08);
  if (ndwi > 0.1) {
    return [0.1, 0.3, 0.9]; // Albastru pt apa
  }
  // Fundalul in alb-negru
  let b = sample.B03 * 2;
  return [b, b, b]; 
}"""
    },
    "S2_Fals_Color_Vegetatie": {
        "type": "sentinel-2-l2a",
        "description": "Infrarosul Mici - arata uscatul vegetatie vs pamant umed vs nori",
        "script": """//VERSION=3
function setup() {
  return { input: ["B08", "B04", "B03"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  return [sample.B08 * 2.5, sample.B04 * 2.5, sample.B03 * 2.5];
}"""
    },
    "S2_True_Color_Optic": {
        "type": "sentinel-2-l2a",
        "description": "Imagine vizuala optica peste locatie",
        "script": """//VERSION=3
function setup() {
  return { input: ["B04", "B03", "B02"], output: { bands: 3 } };
}
function evaluatePixel(sample) {
  return [2.5 * sample.B04, 2.5 * sample.B03, 2.5 * sample.B02];
}"""
    }
}

def get_token():
    res = requests.post(TOKEN_URL, data={
        "grant_type": "client_credentials", 
        "client_id": CLIENT_ID, 
        "client_secret": CLIENT_SECRET
    })
    if res.status_code == 200:
        return res.json()["access_token"]
    raise Exception(f"Eroare token: {res.text}")

def get_bbox(location: str):
    res = requests.get("https://nominatim.openstreetmap.org/search", 
                       params={"q": location, "format": "jsonv2", "limit": 1}, 
                       headers={"User-Agent": "NydrosFloodApp"})
    data = res.json()
    if not data:
        raise Exception("Niciun rezultat pentru aceasta locatie!")
    b = data[0]["boundingbox"]
    return [float(b[2]), float(b[0]), float(b[3]), float(b[1])]

def fetch_image(sat_key, details, bbox, token, out_folder, loc_name, start, end):
    payload = {
        "input": {
            "bounds": {"bbox": bbox},
            "data": [{
                "type": details["type"], 
                "dataFilter": {
                    "timeRange": {"from": f"{start}T00:00:00Z", "to": f"{end}T23:59:59Z"}
                }
            }]
        },
        "output": {
            "width": 1024, 
            "height": 1024, 
            "responses": [{"identifier": "default", "format": {"type": "image/jpeg"}}]
        },
        "evalscript": details["script"]
    }
    
    if "sentinel-2" in details["type"]:
         payload["input"]["data"][0]["dataFilter"]["maxCloudCoverage"] = 30

    print(f"-> Analizam {sat_key} ({details['description']})...")
    res = requests.post(PROCESS_URL, json=payload, headers={"Authorization": f"Bearer {token}"})
    
    if res.status_code == 200:
        os.makedirs(out_folder, exist_ok=True)
        safe_loc = loc_name.replace(" ", "_").replace(",", "")
        file_path = os.path.join(out_folder, f"{safe_loc}_{sat_key}.jpg")
        with open(file_path, "wb") as f:
            f.write(res.content)
        print(f" ✓ Gata: {file_path}")
    else:
        print(f" X Error for {sat_key}: {res.status_code} - {res.text}")

def main():
    parser = argparse.ArgumentParser(description="Modul Analiza Inundatii (Sentinel-1 & Sentinel-2)")
    parser.add_argument("--loc", type=str, required=True, help="Numele locatiei, ex: 'Galati, Romania'")
    parser.add_argument("--zile", type=int, default=15, help="Cate zile in urma cautam")
    args = parser.parse_args()

    token = get_token()
    print(f"Caut coordinate pentru: {args.loc}")
    bbox = get_bbox(args.loc)
    
    out_dir = "Imagini_Inundatii_Analizate"
    end_date = date.today()
    start_date = end_date - timedelta(days=args.zile)
    
    print(f"✓ Bounding box gasit: {bbox}. Preluam straturile de inundatii...\n")
    
    for sat_key, details in EVALSCRIPTS.items():
        fetch_image(sat_key, details, bbox, token, out_dir, args.loc, start_date.isoformat(), end_date.isoformat())

if __name__ == "__main__":
    main()
