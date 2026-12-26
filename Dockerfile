FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts index.html core.ts ./
COPY server ./server
COPY src ./src
COPY public ./public
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json core.ts tsconfig.json ./
COPY server ./server
COPY seed ./seed
COPY public ./public
USER node
EXPOSE 3000
CMD ["node","--import","tsx","server/index.ts"]
