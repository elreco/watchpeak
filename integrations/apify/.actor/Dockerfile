FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY .actor .actor/
COPY main.js stats.js ./
USER node
CMD ["node", "main.js"]
