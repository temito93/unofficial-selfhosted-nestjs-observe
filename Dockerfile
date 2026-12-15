# syntax=docker/dockerfile:1

# One image for the whole app: the NestJS API (plus bundled dashboard) and a `migrator` target.
#   docker build -t unofficial-selfhosted-nestjs-observe .
#   docker build --target migrator -t unofficial-selfhosted-nestjs-observe-migrator .

ARG NODE_VERSION=26.13.0
ARG PNPM_VERSION=12.17.0

FROM --platform=$BUILDPLATFORM ghcr.io/pnpm/pnpm:${PNPM_VERSION}-alpine AS pnpm-source

# ---- base: Node + pnpm + RDS CA bundle --------------------------------------------------
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
COPY --from=pnpm-source /opt/pnpm /opt/pnpm
RUN for bin in pnpm pn pnpx pnx; do ln -s "/opt/pnpm/$bin" "/usr/local/bin/$bin"; done
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/certs/rds-global-bundle.pem
RUN chmod 0644 /etc/ssl/certs/rds-global-bundle.pem
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/rds-global-bundle.pem
WORKDIR /repo

# ---- builder: install, compile api + web, stage production deploy ----------------------
FROM base AS builder

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm fetch --frozen-lockfile

COPY apps ./apps
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile

# An empty API URL makes the dashboard call the origin it is served from.
RUN pnpm --filter api build \
 && VITE_API_URL= pnpm --filter web build

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter api deploy --prod --legacy /deploy \
 && rm -rf /deploy/src /deploy/dist \
 && cp -r apps/api/dist /deploy/dist \
 && cp -r apps/web/dist /deploy/public

# ---- runner: runtime image -------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    API_PORT=3000 \
    DASHBOARD_DIR=/app/public \
    DATABASE_MIGRATE_ON_START=false \
    NODE_EXTRA_CA_CERTS=/etc/ssl/certs/rds-global-bundle.pem
WORKDIR /app

COPY --from=base /etc/ssl/certs/rds-global-bundle.pem /etc/ssl/certs/rds-global-bundle.pem
COPY --from=builder --chown=node:node /deploy/ .

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.API_PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# No --enable-source-maps here: the self-observe agent maps frames itself
# (sourceContext.sourceMaps) from dist/**/*.js.map, which inline the TypeScript
# source, so src/ is not copied into the image.
CMD ["node", "dist/main.js"]

# ---- migrator: one-shot Kysely migration job -------------------------------------------
FROM runner AS migrator
CMD ["node", "dist/database/migrate.js"]
