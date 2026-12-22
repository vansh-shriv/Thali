# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app
# The public address goes into link previews and the sitemap, which are made during the build
ARG APP_URL=http://localhost:3000
ENV NEXT_TELEMETRY_DISABLED=1 BUILD_STANDALONE=1 APP_URL=$APP_URL
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# Brings the database up to date each time a new version starts
ENV MIGRATE_ON_START=1
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
