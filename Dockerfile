# One image serves the API and the web app.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci
COPY backend backend
COPY frontend frontend
COPY scripts scripts
RUN npm run build && npm run build:dist   # backend + optimised website (dist/)

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY backend/src backend/src
COPY backend/tsconfig.json backend/
COPY database database
COPY frontend frontend
COPY --from=build /app/dist dist
USER node
WORKDIR /app/backend
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:4000/api/health || exit 1
CMD ["node", "dist/server.js"]
