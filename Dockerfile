# ============================================
# Stage 1: Base image with dumb-init
# ============================================
FROM node:22-alpine AS base

RUN apk add --no-cache dumb-init
WORKDIR /usr/src/app

# ============================================
# Stage 2: Production dependencies
# ============================================
FROM base AS deps

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ============================================
# Stage 3: Development image (hot-reload)
# ============================================
FROM base AS development

ENV NODE_ENV=development
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
CMD ["npm", "run", "dev"]

# ============================================
# Stage 4: Production image (lean & non-root)
# ============================================
FROM base AS production

ENV NODE_ENV=production \
    PORT=3000

# Create non-root user and group
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 -G nodejs

# Copy production dependencies and application source
COPY --from=deps --chown=nodejs:nodejs /usr/src/app/node_modules ./node_modules
COPY --chown=nodejs:nodejs package.json package-lock.json ./
COPY --chown=nodejs:nodejs src ./src

# Drop root privileges
USER nodejs

EXPOSE 3000

# Container health check using Node's native fetch
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/server.js"]
