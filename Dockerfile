FROM apify/actor-node:20 AS build
USER root
WORKDIR /opt/imageforge
COPY package*.json ./
RUN npm ci --include=dev --include=optional
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM apify/actor-node:20
USER root
RUN if command -v apk >/dev/null; then \
      apk add --no-cache fontconfig font-dejavu font-noto-cjk; \
    else \
      apt-get update && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core fonts-noto-cjk && rm -rf /var/lib/apt/lists/*; \
    fi && fc-cache -f
WORKDIR /opt/imageforge
RUN chown 1000:1000 /opt/imageforge
USER 1000:1000
ENV HOME=/opt/imageforge
COPY package*.json ./
RUN npm ci --omit=dev --include=optional && node -e "require('sharp')" && npm cache clean --force
COPY --from=build /opt/imageforge/dist ./dist
CMD ["npm", "start"]
