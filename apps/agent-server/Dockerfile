# Demo agent server image. Build from the repo root: docker build -f apps/agent-server/Dockerfile .
# Runs as the real or the rogue server depending on AGENT_MODE; secrets come from the host's env, never the image.
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/sdk/package.json packages/sdk/
COPY packages/agent/package.json packages/agent/
COPY apps/agent-server/package.json apps/agent-server/
RUN pnpm install --frozen-lockfile --prod --filter @fleet/agent-server...
COPY deployments deployments
COPY packages/sdk/src packages/sdk/src
COPY packages/agent/src packages/agent/src
COPY apps/agent-server/src apps/agent-server/src
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER node
WORKDIR /app/apps/agent-server
CMD ["node_modules/.bin/tsx", "src/main.ts"]
