FROM node:24.19.0-alpine AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/counter-web/package.json apps/counter-web/package.json
COPY packages packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY apps/counter-web apps/counter-web
ARG VITE_API_URL=http://localhost:3001/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm --filter @karaoke/counter-web build

FROM caddy:2-alpine AS runtime

COPY docker/counter-web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /workspace/apps/counter-web/dist /srv
EXPOSE 80
