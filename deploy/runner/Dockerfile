# syntax=docker/dockerfile:1
#
# The always-on runner of the AI assistant (docs/guides/runner-vi.md, .agents/rules/agents.md "Runner"): Node.js, git,
# Claude Code and Codex CLI, nothing else. It carries no credential and no configuration: the registration token comes
# from the environment on the first start and the sign-in of each tool lives in the volume mounted at /home/node.
# Versions are pinned so a rebuild never changes the tools silently; to update, change the two ARGs and rebuild.
FROM node:24.15.0-bookworm-slim

ARG CLAUDE_CODE_VERSION=2.1.337
ARG CODEX_VERSION=0.174.0

# curl and tar: the application's install script; git: the agents' working directories; procps: ps for the runner.
# No ssh client, no docker client, no build tools: the agent can only use what is here.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git tar gzip procps \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-audit --no-fund \
        @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
        @openai/codex@${CODEX_VERSION} \
    && npm cache clean --force \
    && corepack enable

# The machine's own time zone, not only the TZ variable: the runner starts each coding tool with a fixed list of
# variables that leaves TZ out (@nocobase/agent-runner, agent/env.js ENV_WHITELIST), so the tool fell back to UTC and
# took "today" for yesterday before 07:00 (seen 2026-12-09). /etc/localtime is read with or without TZ.
RUN ln -sf /usr/share/zoneinfo/Asia/Ho_Chi_Minh /etc/localtime \
    && echo Asia/Ho_Chi_Minh > /etc/timezone

COPY --chmod=0755 entrypoint.sh /usr/local/bin/runner-entrypoint

# The unprivileged `node` user of the base image (uid 1000); its home is the volume.
USER node
ENV HOME=/home/node \
    PATH=/home/node/.local/bin:/usr/local/bin:/usr/bin:/bin \
    DISABLE_AUTOUPDATER=1
WORKDIR /home/node
ENTRYPOINT ["runner-entrypoint"]
