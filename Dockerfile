FROM oven/bun:latest
WORKDIR /app

COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile

COPY src ./src
COPY .env.example ./.env.example

RUN mkdir -p /app/data

EXPOSE 3002

CMD ["bun", "run", "start"]
