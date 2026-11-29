FROM node:20-alpine AS builder

RUN apk add --no-cache tzdata
ENV TZ=America/Mexico_City

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine AS dev

RUN apk add --no-cache tzdata

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY tsconfig.json ./
# For dev, nodemon and ts-node are installed
CMD ["npm", "run", "dev"]

FROM node:20-alpine AS prod

RUN apk add --no-cache tzdata

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/db/migrations ./migrations

EXPOSE 3000
CMD ["npm", "start"]
