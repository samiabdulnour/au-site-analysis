# Autonomous Site Analyst — web interface.
#   docker build -t site-analyst .
#   docker run -p 3000:3000 -e ACCESS_CODE=… -e TFNSW_API_KEY=… site-analyst
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-dejavu-core fonts-inter python3 python3-pip qpdf cabextract curl ca-certificates \
 && curl -fsSL -o /tmp/arial32.exe https://downloads.sourceforge.net/corefonts/arial32.exe \
 && mkdir -p /usr/share/fonts/truetype/msttcorefonts && cabextract -q -L -F '*.ttf' -d /usr/share/fonts/truetype/msttcorefonts /tmp/arial32.exe \
 && rm /tmp/arial32.exe && fc-cache -f \
 && pip3 install --break-system-packages --no-cache-dir ezdxf pyproj duckdb \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY web ./web
COPY assets ./assets
# the unit library, which the feasibility's floors are planned with (src/lib/unitLibrary.ts)
COPY library/units.json ./library/units.json

ARG GIT_SHA=dev
ENV CHROMIUM_PATH=/usr/bin/chromium \
    CHROMIUM_NO_SANDBOX=1 \
    PORT=3000 \
    GIT_SHA=$GIT_SHA \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

EXPOSE 3000
CMD ["npx", "tsx", "src/server.ts"]
