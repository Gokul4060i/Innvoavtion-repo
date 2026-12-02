# Brightnest API — production image. Works on Render, Railway, Fly.io, Cloud Run, ECS or any Docker host.
#   docker build -t brightnest-api ./server
#   docker run --env-file server/.env.production -p 4000:4000 brightnest-api
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY scripts ./scripts
# Local uploads (STORAGE_DRIVER=local) need a mounted volume here; STORAGE_DRIVER=gridfs needs nothing.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
