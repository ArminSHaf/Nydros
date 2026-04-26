#!/bin/bash

# Configure these variables
SERVER_IP="100.77.183.100"
SERVER_USER="root" # Schimba cu user-ul tau (ex: ubuntu) daca nu esti root
SERVER_PATH="/opt/nydros-app"

echo "🚀 Incepem asamblarea aplicatiei locale (Docker Build)..."
docker build -t nydros-app:latest .

echo "📦 Salvam si arhivam imaginea Docker (poate dura cateva minute)..."
docker save nydros-app:latest | gzip > nydros-app.tar.gz

echo "🌐 Transferam fisierele catre server ($SERVER_IP) via rsync..."
# Cream directorul pe server daca nu exista
ssh $SERVER_USER@$SERVER_IP "mkdir -p $SERVER_PATH"

# Transferam imaginea, docker-compose si .env
rsync -avz --progress nydros-app.tar.gz docker-compose.yml .env $SERVER_USER@$SERVER_IP:$SERVER_PATH/

echo "🔥 Incarcam imaginea pe server si rulam aplicatia..."
ssh $SERVER_USER@$SERVER_IP "cd $SERVER_PATH && \
    docker load < nydros-app.tar.gz && \
    docker compose up -d"

echo "🧹 Curatam fisierele locale temporare..."
rm nydros-app.tar.gz

echo "✅ Deployment complet!"
echo "Aplicația rulează pe server pe portul 3579."
