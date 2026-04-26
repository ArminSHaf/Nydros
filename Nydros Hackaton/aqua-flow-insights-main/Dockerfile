# Use Python 3.11 as base because geospatial libs are easier to manage here
FROM python:3.11-slim

# Install system dependencies for geospatial libs and Node.js
RUN apt-get update && apt-get install -y \
    curl \
    git \
    build-essential \
    libgdal-dev \
    gdal-bin \
    libproj-dev \
    python3-dev \
    python3-gdal \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

# Set environment variables for GDAL
ENV CPLUS_INCLUDE_PATH=/usr/include/gdal
ENV C_INCLUDE_PATH=/usr/include/gdal
# Ensure pip uses the system GDAL
ENV GDAL_CONFIG=/usr/bin/gdal-config

WORKDIR /app

# Copy the entire project
COPY . .

# Install Python dependencies
RUN pip install --no-cache-dir -r python_pipelines/requirements.txt
# Specifically install the Flood Finder package as instructed in requirements.txt
RUN python -m pip install --no-build-isolation git+https://github.com/cordmaur/Sentinel1-Flood-Finder.git@main

# Install Node dependencies
RUN npm install

# Build the TanStack Start app
RUN npm run build

# Expose the port (TanStack Start defaults to 3000 or similar, check vite.config)
EXPOSE 3000

# Start the application
CMD ["npm", "run", "dev"] 
# Note: Using 'dev' for now to ensure server handlers work as expected in the hackathon context.
# For a true production build, you'd use 'npm run start'.
