FROM node:24.19.0-alpine AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /workspace

FROM base AS build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/public-web/package.json apps/public-web/package.json
COPY packages/config packages/config
COPY packages/ui packages/ui
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY apps/public-web apps/public-web
ARG NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm --filter @karaoke/public-web build

FROM node:24.19.0-alpine AS runtime

ENV HOSTNAME=0.0.0.0
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /workspace/apps/public-web/.next/standalone ./
COPY --from=build --chown=node:node /workspace/apps/public-web/.next/static ./apps/public-web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/public-web/server.js"]
