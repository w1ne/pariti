#!/bin/sh
# The only thing GitHub's deploy key may do on the server (authorized_keys: command="…/write-env.sh",restrict):
# replace one copy's .env with the file on stdin. `prod` or `dev` comes as the SSH command.
# update.sh then sees the change and restarts that copy. Keys live in GitHub secrets (environment prod/dev, SERVER_ENV).
set -eu
case "${SSH_ORIGINAL_COMMAND:-}" in
  prod) dir=/home/ubuntu/pariti/voice ;;
  dev) dir=/home/ubuntu/pariti-dev/voice ;;
  *) echo "usage: prod or dev" >&2; exit 2 ;;
esac
new=$(mktemp "$dir/.env.new.XXXXXX")
head -c 200000 > "$new"
# Only NAME=value lines and comments, and the shared secret must be there: a wrong or empty secret changes nothing.
if grep -qvE '^([A-Z][A-Z0-9_]*=.*|#.*|)$' "$new" || ! grep -q '^VOICE_SECRET=.' "$new"; then
  rm -f "$new"; echo "rejected: not a .env file" >&2; exit 1
fi
cmp -s "$new" "$dir/.env" && { rm -f "$new"; echo "unchanged"; exit 0; }
cp "$dir/.env" "$dir/.env.before-$(date +%Y%m%d%H%M%S)"
ls -1t "$dir"/.env.before-* 2>/dev/null | tail -n +6 | xargs -r rm -f # keep the last five
chmod 600 "$new"; mv "$new" "$dir/.env"
echo "written; it restarts within a minute"
