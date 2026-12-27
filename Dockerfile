FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js index.html app.js styles.css cardiology_case_dataset_2026-11-08.xlsx cardiology-case-details.json ./

USER node
EXPOSE 3000
CMD ["node", "server.js"]
