ARG NODE_VERSION=24.22.3

FROM node:${NODE_VERSION}-slim AS build
RUN npm install --global pnpm@12.31.0
WORKDIR /src
# Dependencies are fetched from the lockfile alone, so a source change does not refetch them.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
# Claude Desktop's add-on: the pinned bridge with its production dependencies, from its own lockfile, also fetched before the sources; the API zips it at start (apps/api/src/connect/mcpb.ts).
COPY apps/api/mcpb/package.json apps/api/mcpb/package-lock.json apps/api/mcpb/
RUN cd apps/api/mcpb && npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY . .
RUN pnpm install --offline --frozen-lockfile
RUN pnpm -r run build
# A standalone copy of the API with production dependencies only; @wilco/contracts is copied in, not linked.
RUN pnpm --filter @wilco/api deploy --prod /deploy/api

FROM node:${NODE_VERSION}-slim
ENV NODE_ENV=production PORT=3000 WEB_DIST=/app/web
WORKDIR /app
# Only what runs: sources and tests stay out, since the test helpers name the migration role.
COPY --from=build /deploy/api/package.json apps/api/package.json
COPY --from=build /deploy/api/node_modules apps/api/node_modules
COPY --from=build /deploy/api/dist apps/api/dist
COPY --from=build /src/apps/api/mcpb/package.json /src/apps/api/mcpb/bridge.mjs /src/apps/api/mcpb/icon.png apps/api/mcpb/
COPY --from=build /src/apps/api/mcpb/node_modules apps/api/mcpb/node_modules
COPY --from=build /src/apps/web/dist/web/browser web
# The guide Help shows and search_help reads (help prototype, notes.md): read once at start from docs/guide beside apps/ (apps/api/src/help/guide.ts).
COPY --from=build /src/docs/guide docs/guide
# The licences of what the image ships, libvips' LGPL notice among them.
COPY THIRD_PARTY_NOTICES.md ./
# Attachments' files (attachments design, "Volume and backups"): a volume is mounted here, and a new one starts as this directory, writable by the user the API runs as.
ENV ATTACHMENTS_DIR=/data/attachments
RUN mkdir -p /data/attachments && chown node:node /data/attachments
# The release this image is (update notice design): the publish workflow passes it (0.1.1, or main by hand from main); every other build is dev, which never asks GitHub for releases. Late, so a new version reuses every layer above.
ARG WILCO_VERSION=dev
ENV WILCO_VERSION=${WILCO_VERSION}
USER node
EXPOSE 3000
# Ready once the API answers /readyz (database reachable). The image has no curl, so Node asks. The migrate command runs from this image too and turns it off (docker-compose.yml).
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:'+(process.env.PORT||3000)+'/readyz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/api/dist/main.js"]
