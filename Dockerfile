FROM node:24-slim AS build
RUN npm install --global pnpm@12.4.1
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm -r run build
# A standalone copy of the API with production dependencies only; @wilco/contracts is copied in, not linked.
RUN pnpm --filter @wilco/api deploy --prod /deploy/api

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 WEB_DIST=/app/web
WORKDIR /app
# Only what runs: sources and tests stay out, since the test helpers name the migration role.
COPY --from=build /deploy/api/package.json apps/api/package.json
COPY --from=build /deploy/api/node_modules apps/api/node_modules
COPY --from=build /deploy/api/dist apps/api/dist
COPY --from=build /src/apps/web/dist/web/browser web
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
