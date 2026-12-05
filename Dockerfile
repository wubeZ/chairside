# Production image. Build with `docker build -t chairside .`
# See docs/deploying.md, "Deploying with Docker", for the environment variables it needs.

FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# SvelteKit checks required environment variables during the build. These placeholders only
# satisfy that check: the real values are read when the app starts, and none are built in.
RUN DATABASE_URL=postgres://build-placeholder ORIGIN=http://build-placeholder \
	BETTER_AUTH_SECRET=build-placeholder-never-used-at-runtime \
	npm run build && npm prune --omit=dev

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/scripts/migrate.mjs ./scripts/migrate.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
	CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
# `exec` makes Node replace the shell, so it receives the stop signal and shuts down cleanly.
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node build"]
