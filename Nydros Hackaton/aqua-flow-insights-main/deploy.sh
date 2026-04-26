#!/bin/bash

echo "🚀 Starting Nydros Deployment..."

# Check if Docker is installed
if ! [ -x "$(command -v docker)" ]; then
  echo "❌ Error: docker is not installed." >&2
  exit 1
fi

# Build and start the containers
echo "📦 Building and starting containers..."
docker compose up -d --build

echo "✅ Deployment successful!"
echo "🌐 Your app should be accessible via your Cloudflare Tunnel."
echo "🔒 To access via Tailscale, ensure Tailscale is installed on the host and use the host's Tailscale IP."
