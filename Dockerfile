FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY . .
RUN pnpm install --frozen-lockfile
ARG VITE_SETPIECE_HOSTING=google-cloud
RUN PORT=8080 BASE_PATH=/ NODE_ENV=production pnpm --filter @workspace/setpiece build \
    && NODE_ENV=production pnpm --filter @workspace/api-server build

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/artifacts/api-server/node_modules ./artifacts/api-server/node_modules
COPY --from=build /app/artifacts/api-server/dist ./artifacts/api-server/dist
COPY --from=build /app/artifacts/setpiece/dist/public ./artifacts/setpiece/dist/public
USER node
CMD ["node", "--enable-source-maps", "artifacts/api-server/dist/index.mjs"]
