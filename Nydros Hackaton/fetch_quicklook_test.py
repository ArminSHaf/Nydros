import requests
from dotenv import load_dotenv
import os

load_dotenv("copernicus_api-main/.env")
USERNAME = os.getenv("COPERNICUS_USERNAME")
PASSWORD = os.getenv("COPERNICUS_PASSWORD")

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
payload = {"grant_type": "password", "client_id": "cdse-public", "username": USERNAME, "password": PASSWORD}
token = requests.post(TOKEN_URL, data=payload).json()["access_token"]

product_id = "d6b2c0ac-ab59-4eaa-82f8-b74949462d14" # The Sentinel-2 product found earlier
nodes_url = f"https://catalogue.dataspace.copernicus.eu/odata/v1/Products({product_id})/Nodes"
r = requests.get(nodes_url, headers={"Authorization": f"Bearer {token}"})
print([n["Name"] for n in r.json().get("value", [])])

