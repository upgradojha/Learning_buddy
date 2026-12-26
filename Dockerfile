FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY --chown=node:node package*.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node tsconfig.json vite.config.ts index.html core.ts ./
COPY --chown=node:node server ./server
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json core.ts tsconfig.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node seed ./seed
COPY --chown=node:node public ./public
USER node
EXPOSE 3000
CMD ["node","--import","tsx","server/index.ts"]
