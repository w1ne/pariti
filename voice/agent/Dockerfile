FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim
# Prefer IPv4: Google's API answers 403 to some hosting providers' IPv6 ranges.
RUN echo 'precedence ::ffff:0:0/96  100' >> /etc/gai.conf
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY bot.py phone.py recording.py ./
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
CMD ["uv", "run", "--no-sync", "bot.py"]
