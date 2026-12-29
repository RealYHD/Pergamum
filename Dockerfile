# Pergamum production image (adapter-node).
# Multi-stage: build with the full dev dependency set (svelte-check types etc.
# are not needed at build; npm ci keeps it reproducible), runtime stage carries
# only production deps plus the optional citeproc peer (installed here, never
# vendored in the repo; the ghcr package is PRIVATE so no copyleft distribution).
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx svelte-kit sync && npm run build
# Extension zips served by /api/extension/download for the install card.
RUN cd extension && npm ci --no-audit --no-fund \
	&& npx wxt build \
	&& npx wxt build -b firefox \
	&& cd /app \
	&& mkdir -p extension-dist \
	&& node scripts/zip-extension.ts

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
COPY package.json package-lock.json ./
# NODE_ENV=production must come AFTER the installs: with it set during
# `npm i --no-save`, npm silently skips the ad-hoc package (verified A/B).
RUN npm ci --omit=dev \
	&& npm i --no-save citeproc@^2.5.0
ENV NODE_ENV=production
COPY --from=build /app/build ./build
COPY --from=build /app/src/lib/server/csl/styles ./styles
COPY --from=build /app/extension-dist ./extension-dist
USER node
EXPOSE 3000
CMD ["node", "build"]