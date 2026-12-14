FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=80 DATA_DIR=/data NODE_NO_WARNINGS=1
COPY package.json ./
COPY server ./server
COPY public ./public
RUN mkdir -p /data
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s CMD wget -qO- http://127.0.0.1/healthz || exit 1
CMD ["node", "server/server.js"]
