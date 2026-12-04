FROM node:24.21.0-bookworm-slim AS dependencies

WORKDIR /app

RUN npm install --global pnpm@12.6.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/ai-service/package.json ./apps/ai-service/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile --prod=false

COPY tsconfig.base.json ./

FROM dependencies AS api

COPY apps/api ./apps/api
RUN pnpm --filter @kazhen/api build

WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]

FROM dependencies AS web

COPY apps/web ./apps/web

ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL \
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

RUN pnpm --filter @kazhen/web build

WORKDIR /app/apps/web
EXPOSE 3000
CMD ["pnpm", "start"]
