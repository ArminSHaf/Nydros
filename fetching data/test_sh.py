import requests
import os

client_id = "sh-9e88b15b-ddab-42c8-bf43-9930b44e2acd"
client_secret = "6NZTMdymHy6VK71BtYlwCA8wdUXF3stp"

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
payload = {"grant_type": "client_credentials", "client_id": client_id, "client_secret": client_secret}
r = requests.post(TOKEN_URL, data=payload)
token = r.json()["access_token"]
print("Token ok.")

EVALSCRIPT = """
//VERSION=3
function setup() {
  return {
    input: ["B04", "B03", "B02", "dataMask"],
    output: { bands: 3 }
  };
}
let minVal = 0.0;
let maxVal = 0.4;
function evaluatePixel(sample) {
  return [2.5 * sample.B04, 2.5 * sample.B03, 2.5 * sample.B02];
}
"""

req_body = {
  "input": {
    "bounds": {
      "bbox": [25.9, 44.3, 26.2, 44.5] # Bucuresti approx
    },
    "data": [
      {
        "type": "sentinel-2-l2a",
        "dataFilter": {"timeRange": {"from": "2026-04-10T00:00:00Z", "to": "2026-04-25T23:59:59Z"}}
      }
    ]
  },
  "output": {"width": 512, "height": 512, "responses": [{"identifier": "default", "format": {"type": "image/jpeg"}}]},
  "evalscript": EVALSCRIPT
}

headers = {
    "Authorization": f"Bearer {token}",
    "Content-Type": "application/json"
}

res = requests.post("https://sh.dataspace.copernicus.eu/api/v1/process", json=req_body, headers=headers)
print("SH Process API Status:", res.status_code)
if res.status_code == 200:
    with open("bucuresti_s2.jpg", "wb") as f:
        f.write(res.content)
    print("Saved bucuresti_s2.jpg!")
else:
    print(res.text)

