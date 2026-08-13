FROM node:24.19.0-alpine AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /workspace

FROM base AS build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY apps/api apps/api
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN pnpm --filter @karaoke/api db:generate && pnpm --filter @karaoke/api build
RUN pnpm --filter @karaoke/api deploy --prod --no-optional /opt/api

FROM node:24.19.0-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /opt/api ./
EXPOSE 3001
USER node
CMD ["node", "dist/main.js"]
