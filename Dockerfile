# ---- Build ----
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

# ---- Run ----
FROM node:20-alpine

WORKDIR /app

# 从 builder 复制 node_modules
COPY --from=builder /app/node_modules ./node_modules
COPY src/ ./src/

# 使用非 root 用户运行
USER node

EXPOSE 8080

ENV NODE_ENV=production

CMD ["node", "src/index.js"]
