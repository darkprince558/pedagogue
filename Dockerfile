# syntax=docker/dockerfile:1
# Needs `output: "standalone"` in next.config.ts. Debian rather than Alpine: libSQL's prebuilt binary is glibc.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# NEXT_PUBLIC_* values are baked into the browser bundle, so they are build arguments.
ARG NEXT_PUBLIC_DEEPGRAM_LANGUAGE
ENV NEXT_PUBLIC_DEEPGRAM_LANGUAGE=$NEXT_PUBLIC_DEEPGRAM_LANGUAGE
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN mkdir -p public && npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 DATABASE_PATH=/data/pedagogue.db
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# libSQL picks its native binary by platform at run time, which file tracing can miss.
COPY --from=deps --chown=node:node /app/node_modules/@libsql ./node_modules/@libsql
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
