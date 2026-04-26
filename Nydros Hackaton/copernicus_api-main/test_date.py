import os, requests
from dotenv import load_dotenv

load_dotenv("copernicus_api-main/.env")
CLIENT_ID = os.getenv("COPERNICUS_CLIENT_ID")
CLIENT_SECRET = os.getenv("COPERNICUS_CLIENT_SECRET")

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
res = requests.post(TOKEN_URL, data={"grant_type": "client_credentials", "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET})
token = res.json()["access_token"]

bbox = [25.9666745, 44.3342466, 26.2255768, 44.5413964]

payload = {
    "input": {
        "bounds": {"bbox": bbox},
        "data": [{"type": "sentinel-2-l2a", "dataFilter": {"timeRange": {"from": "2026-04-10T00:00:00Z", "to": "2026-04-25T23:59:59Z"}, "maxCloudCoverage": 30}}]
    },
    "output": {"responses": [{"identifier": "default", "format": {"type": "image/jpeg"}}]},
    "evalscript": """//VERSION=3
function setup() { return { input: ["B04", "B03", "B02"], output: { bands: 3 } }; }
function evaluatePixel(sample) { return [2.5 * sample.B04, 2.5 * sample.B03, 2.5 * sample.B02]; }"""
}
r = requests.post("https://sh.dataspace.copernicus.eu/api/v1/process", json=payload, headers={"Authorization": f"Bearer {token}"})
print("Headers:", r.headers)
