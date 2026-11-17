# Build from the repository root: docker build -f apps/backend/Dockerfile .
FROM node:24.22.3-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev --workspace @jalwa/backend --include-workspace-root=false

FROM node:24.22.3-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies /app/node_modules node_modules
COPY package.json ./
COPY packages/shared packages/shared
COPY apps/backend/package.json apps/backend/
COPY apps/backend/src apps/backend/src
USER node
WORKDIR /app/apps/backend
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node", "--import", "tsx", "src/index.ts"]
