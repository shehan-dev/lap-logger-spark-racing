# Lap Timers on Railway (or any Docker host).
# The base image already contains Chromium and its system libraries for this exact Playwright
# version. Keep the tag in step with "playwright" in package.json.
FROM mcr.microsoft.com/playwright:v1.48.2-noble

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Race data goes here. On Railway, attach a volume mounted at /data so it survives redeploys.
ENV DATA_DIR=/data

CMD ["node", "server.js"]
