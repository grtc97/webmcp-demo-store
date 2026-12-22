# ShopChrem MCP server.
#   docker build -t shopchrem-mcp .
#   docker run --rm -p 127.0.0.1:3001:3001 shopchrem-mcp
# Only the MCP server is containerised. The website is static files (npm run build, then
# dist/storefront) and needs no server.

# --- Stage 1: build the MCP App, a single HTML file the server hands to chat clients ---
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY frontend ./frontend
COPY shared ./shared
COPY backend ./backend
RUN npm run build:mcp

# --- Stage 2: the server, with production dependencies only ---
FROM node:22-slim
ENV NODE_ENV=production \
    MCP_HOST=0.0.0.0 \
    MCP_PORT=3001
WORKDIR /app

COPY package.json package-lock.json ./
# --omit=optional leaves out the Bun binaries that ext-apps lists as optional (about 200 MB); the server does not use them.
RUN npm ci --omit=dev --omit=optional && npm cache clean --force

COPY backend ./backend
COPY shared ./shared
COPY --from=build /app/dist/mcp-app ./dist/mcp-app

# A folder for MCP_DATA_FILE, owned by the unprivileged user the server runs as.
RUN mkdir /data && chown node:node /data
VOLUME /data

USER node
EXPOSE 3001

# Healthy when /health answers 200. Node is already here, so no curl is needed.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.MCP_PORT || 3001) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/mcp-server/index.js"]
