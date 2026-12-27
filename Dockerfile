FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/gold-miner.sqlite
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/*.mjs ./server/
COPY --from=build /app/src/engine/snapshot.ts ./src/engine/
COPY --from=build /app/src/config/items.ts /app/src/config/levels.ts /app/src/config/world.ts ./src/config/
# Exercise the shared TS imports with Node's runtime resolver before publishing.
RUN node --input-type=module -e "import { createApp } from './server/app.mjs'; createApp({dbPath: ':memory:'}).close()" \
    && mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
