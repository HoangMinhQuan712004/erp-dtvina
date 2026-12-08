#!/bin/sh
# Runs the runner in the foreground. The first start installs and registers it with the application's own install script
# (the line "Thêm runner" shows, with --no-service: Docker restarts the process, not systemd); every later start
# only starts it, because the registration key and the install live in the volume. RUNNER_TOKEN is needed only once and
# is never written down here.
set -eu

server="${RUNNER_SERVER:?set RUNNER_SERVER to the application address, for example https://erpc.superbai.io/main}"
marker="$HOME/.nocobase-runner/.registered-by-container"

if [ ! -f "$marker" ]; then
  if [ -z "${RUNNER_TOKEN:-}" ]; then
    echo "This runner is not registered yet. Set RUNNER_TOKEN (a registration token, valid 10 minutes, from the Runner page or 'agents runner-token') and start again." >&2
    exit 1
  fi
  curl -fsSL "$server/api/agents/dist/installScript" |
    sh -s -- --runner --server "$server" --token "$RUNNER_TOKEN" --no-service ${RUNNER_NAME:+--name "$RUNNER_NAME"}
  mkdir -p "$HOME/.nocobase-runner"
  date -u +%Y-%m-%dT%H:%M:%SZ > "$marker"
  echo "registered; the token is used up and can be removed from the environment."
fi

# A restarted container has no runner process, but the pid files in the volume still name one (and a new container may
# reuse that pid), so clear them first; `start --foreground` keeps the runner as this container's main process.
nocobase-runner stop >/dev/null 2>&1 || true
exec nocobase-runner start --foreground
