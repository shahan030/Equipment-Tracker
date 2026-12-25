# syntax=docker/dockerfile:1

FROM node:24-alpine AS deps
WORKDIR /app
ENV NG_CLI_ANALYTICS=false
COPY package.json package-lock.json ./
RUN npm ci

# ---- Development: ng serve with hot reload; source is bind-mounted ----
FROM deps AS dev
COPY . .
EXPOSE 4200
# --poll so changes on Windows/macOS bind mounts are detected inside the container.
CMD ["npx", "ng", "serve", "--host", "0.0.0.0", "--port", "4200", "--poll", "1000"]

# ---- Build the production bundle ----
FROM deps AS build
COPY . .
RUN npx ng build --configuration production

# ---- Production: static files served by nginx, which also proxies /api and /socket.io ----
FROM nginx:1.29-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
