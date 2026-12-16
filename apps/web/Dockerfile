# Build from the repository root: docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=https://api.example.com .
FROM node:24.22.3-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/client/package.json packages/client/
COPY packages/hooks/package.json packages/hooks/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace @jalwa/web --include-workspace-root=false
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web

# The app's settings are fixed when it is built (see apps/web/.env.example)
ARG VITE_API_URL
ARG VITE_LINK_URL
ARG VITE_SUPPORT_EMAIL
ARG VITE_BILLING_URL
ARG BUILD_ID
# Coolify passes the commit as this, with Include Source Commit in Build turned on
ARG SOURCE_COMMIT
RUN test -n "$VITE_API_URL" || (echo 'Pass --build-arg VITE_API_URL, the backend address' && exit 1)
RUN npm run build --workspace @jalwa/web

FROM caddy:2.11.9-alpine
ARG VITE_API_URL
# The CSP lets the app reach the backend it was built for
ENV API_URL=$VITE_API_URL
COPY apps/web/hosting/Caddyfile /etc/caddy/Caddyfile
COPY apps/web/hosting/start.sh /usr/local/bin/start.sh
COPY --from=build /app/apps/web/dist /srv
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://localhost:8080/health || exit 1
CMD ["/usr/local/bin/start.sh"]
