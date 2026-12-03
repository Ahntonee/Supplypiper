# UNTESTED: written on a machine without Docker. Build it and run the checks in docs/deployment.md before trusting it.
# One image runs the API, the worker or the migration step; choose with the command.
#   docker build -t supplypiper .
#   docker run --rm --env-file <your env file> supplypiper node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma   (migrate target below)
#   docker run -d --env-file <your env file> -p 4000:4000 supplypiper                       (API)
#   docker run -d --env-file <your env file> supplypiper node dist/server/worker.js            (worker)
# The environment comes ONLY from the container's environment. No .env file is copied in (see .dockerignore), because @prisma/client would
# silently fill unset variables from one (docs/deployment.md).

FROM node:20.18-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
COPY prisma ./prisma
COPY scripts ./scripts
RUN npm ci
RUN npx prisma generate --schema prisma/schema.prisma
RUN npm run build:server && npm run build:web

# Migration target: needs the prisma CLI, which is a dev dependency, so it keeps the full install.
FROM build AS migrate
CMD ["node_modules/.bin/prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"]

FROM node:20.18-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/server ./dist/server
COPY --from=build /app/apps/web/dist ./web
COPY --from=build /app/prisma ./prisma
# Dev dependencies (including the prisma CLI) are removed from the runtime image. The generated Prisma client lives in node_modules/.prisma:
# check after the first build that it survived the prune (docs/deployment.md, step "image check").
RUN npm prune --omit=dev
USER node
EXPOSE 4000
CMD ["node", "dist/server/api.js"]
