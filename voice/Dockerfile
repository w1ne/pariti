# Build from the repository root: docker build -f voice/Dockerfile .
FROM node:26-slim
# Prefer IPv4: Google's API answers 403 to some hosting providers' IPv6 ranges.
RUN echo 'precedence ::ffff:0:0/96  100' >> /etc/gai.conf
# opusenc: Pariti's spoken replies become WhatsApp voice notes (voice/speak.ts).
RUN apt-get update && apt-get install -y --no-install-recommends opus-tools && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY voice/package.json voice/package-lock.json voice/
RUN cd voice && npm ci --omit=dev
COPY voice/*.ts voice/
COPY voice/fonts voice/fonts
COPY web/lib web/lib
# web/lib/schema.ts needs zod; it is installed with the voice packages.
RUN ln -s /app/voice/node_modules /app/web/node_modules
WORKDIR /app/voice
CMD ["node", "server.ts"]
