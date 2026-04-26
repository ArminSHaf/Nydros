import requests
import json
from dotenv import load_dotenv
import os

load_dotenv()
CLIENT_ID = os.getenv("COPERNICUS_CLIENT_ID", "sh-9e88b15b-ddab-42c8-bf43-9930b44e2acd")
CLIENT_SECRET = os.getenv("COPERNICUS_CLIENT_SECRET", "6NZTMdymHy6VK71BtYlwCA8wdUXF3stp")

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
res = requests.post(TOKEN_URL, data={"grant_type": "client_credentials", "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET})
token = res.json()["access_token"]
PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process"

# Bucuresti Bbox
bbox = [25.9666745, 44.3342466, 26.2255768, 44.5413964]

payload = {
    "input": {
        "bounds": {"bbox": bbox},
        "data": [{"type": "sentinel-2-l2a", "dataFilter": {"timeRange": {"from": "2026-04-10T00:00:00Z", "to": "2026-04-25T23:59:59Z"}, "maxCloudCoverage": 30}}]
    },
    "output": {
        "responses": [
            {"identifier": "userdata", "format": {"type": "application/json"}}
        ]
    },
    "evalscript": """//VERSION=3
function setup() { 
  return { 
    input: ["B04"], 
    output: [
      { id: "userdata", bands: 1, sampleType: "AUTO" }
    ],
    mosaicking: "ORBIT"
  }; 
}
function updateOutputMetadata(scenes, inputMetadata, outputMetadata) {
  var dates = [];
  for (i=0; i<scenes.length; i++){
    dates.push(scenes[i].date);
  }
  outputMetadata.userData = { "acquisition_dates": dates };
}
function evaluatePixel(samples) { 
  return { userdata: [0] };
}"""
}

r = requests.post(PROCESS_URL, json=payload, headers={"Authorization": f"Bearer {token}"})
print(r.text)
