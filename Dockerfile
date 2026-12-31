FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.mjs ./
COPY src/ src/
COPY server/ server/
COPY public/icons/ public/icons/
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS workload
WORKDIR /app
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/dist/client site/
COPY server/*.mjs server/
COPY package.json LICENSE NOTICE.md ./
ENV PORTAL_STATIC_ROOT=/app/site PORTAL_DRAFT_FILE=/data/drafts.json
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8080
CMD ["node", "/app/server/drafts.mjs"]
