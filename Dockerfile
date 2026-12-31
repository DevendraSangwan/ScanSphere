FROM node:22-bookworm-slim AS client-build
WORKDIR /workspace/client
COPY client/package*.json ./
RUN npm ci
COPY client/index.html client/vite.config.js ./
COPY client/src ./src
RUN npm run build

FROM node:22-bookworm-slim AS app
WORKDIR /app/server
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=client-build /workspace/client/dist /app/client/dist
ENV NODE_ENV=production PORT=5000 UPLOAD_DIR=/data/uploads
RUN mkdir -p /data/uploads && chown -R node:node /app /data/uploads
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
