# Build from the repo root: docker build -f services/websocket/Dockerfile .
FROM node:22.23.4-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate
WORKDIR /repo

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY services/websocket/package.json services/websocket/package.json
COPY services/websocket/tsconfig.json services/websocket/tsconfig.json
COPY services/websocket/src services/websocket/src

RUN pnpm install --frozen-lockfile --filter @aazucena/websocket-bridge...
RUN pnpm --filter @aazucena/websocket-bridge build
RUN pnpm deploy --legacy --filter @aazucena/websocket-bridge --prod /out

FROM node:22.23.4-alpine
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /repo/services/websocket/dist ./dist
ENV NODE_ENV=production
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
