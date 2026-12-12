# Marvice Lead Desk + BuCo. concept site. Built by Coolify from this folder.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Build tools are only used if better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ curl && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production APP_MODE=DEMO DATABASE_PATH=/app/data/lead-desk.sqlite
VOLUME /app/data
EXPOSE 3000

# ADMIN_PASSWORD must be set in Coolify: without it every request from the domain is refused.
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npx tsx scripts/seed.ts && exec npx next start -H 0.0.0.0 -p 3000"]
