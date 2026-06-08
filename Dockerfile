ARG NODE_VERSION=22

# ---------- Base ----------
FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app
ENV CI=true

# ---------- Prod dependencies ----------
FROM base AS deps-prod
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---------- Dev dependencies ----------
FROM base AS deps-dev
COPY package.json package-lock.json ./
RUN npm ci

# ---------- Dev stage ----------
# Used by docker-compose.dev.yml with a bind mount on /app for hot reload.
FROM deps-dev AS dev
ENV NODE_ENV=development \
    PORT=4444
COPY . .
EXPOSE 4444
CMD ["npm", "run", "dev"]

# ---------- Prod stage ----------
FROM base AS prod
ENV NODE_ENV=production \
    PORT=4444
COPY --from=deps-prod /app/node_modules ./node_modules
COPY package.json ./
COPY server.js ./
COPY public ./public
USER node
EXPOSE 4444
CMD ["node", "server.js"]
