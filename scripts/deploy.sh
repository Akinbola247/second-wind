#!/usr/bin/env bash
# Sets up Second Wind on Fly.io Sprites, or updates it. Safe to run again.
#   ORG=personal ACCESS_CODE=... ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
FLY="${FLY:-fly}"; ORG="${ORG:-personal}"; KEEPER="${KEEPER:-sw-keeper}"
# The first lab brings finished projects back; the others do the rescues. One is enough, but then everything waits its turn.
LABS="${LABS:-sw-lab sw-lab-2}"
s() { "$FLY" sprites "$@"; }
s --help >/dev/null 2>&1 || { echo "This needs flyctl 0.5.34 or later. Run: fly version upgrade"; exit 1; }
have() { s info -o "$ORG" -s "$1" >/dev/null 2>&1; }

echo "== Sprites"
have "$KEEPER" || s create -o "$ORG" "$KEEPER" --skip-console --label sw-keeper --idle-timeout 10m
for LAB in $LABS; do have "$LAB" && continue
  s create -o "$ORG" "$LAB" --skip-console --label sw-lab --idle-timeout 5m
  s checkpoint create -o "$ORG" -s "$LAB" --comment blank >/dev/null   # flyctl names the first one v1
done
echo "== What the keeper may do to the labs"
for g in "sw-exec sprite.exec" "sw-restore sprite.restore" "sw-app app"; do set -- $g
  s grants get -o "$ORG" "$1" --service "$2" >/dev/null 2>&1 || s grants create -o "$ORG" "$1" --service "$2" --source-label sw-keeper --target-label sw-lab --description "Second Wind: keeper to lab" >/dev/null
done
# The revived app gets a public link. Only the app: nothing else on the lab is reachable.
s grants get -o "$ORG" sw-live --service app >/dev/null 2>&1 || s grants create -o "$ORG" sw-live --service app --source-label sprite_public_internet --target-label sw-lab --description "Second Wind: public link to the revived app" >/dev/null
echo "== What the labs may reach"
for LAB in $LABS; do
  s network-policy set -o "$ORG" -s "$LAB" --yes -f scripts/lab-policy.json >/dev/null
  s spend-limit set -o "$ORG" "$LAB" "${LAB_LIMIT:-10}" >/dev/null || echo "   (no spend limit set)"
done
s spend-limit set -o "$ORG" "$KEEPER" "${KEEPER_LIMIT:-10}" >/dev/null || echo "   (no spend limit set)"
BLANK_CHECKPOINT="${BLANK_CHECKPOINT:-v1}"

echo "== Model connector"
CONN=$(s exec -o "$ORG" -s "$KEEPER" -- sprite-env connectors list 2>/dev/null | python3 -c '
import json,sys
t=sys.stdin.read(); d=json.loads(t[t.index("{"):])
for c in d.get("connections",[]):
    if c.get("provider")==sys.argv[1]: print(c.get("gateway_base_url","")); break' openrouter || true)
if [ -z "$CONN" ]; then
  echo "   No OpenRouter connector is open to $KEEPER. Create one at https://fly.io/dashboard, give label sw-keeper access, and run this again."; exit 1
fi
GH=$(s exec -o "$ORG" -s "$KEEPER" -- sprite-env connectors list 2>/dev/null | python3 -c '
import json,sys
t=sys.stdin.read(); d=json.loads(t[t.index("{"):])
for c in d.get("connections",[]):
    if c.get("provider")=="github": print(c.get("gateway_base_url","").rstrip("/")); break' || true)
CLAUDE=$(s exec -o "$ORG" -s "$KEEPER" -- sprite-env connectors list 2>/dev/null | python3 -c '
import json,sys
t=sys.stdin.read(); d=json.loads(t[t.index("{"):])
for c in d.get("connections",[]):
    if c.get("provider") in ("claude","anthropic"): print(c.get("gateway_base_url","").rstrip("/")); break' || true)
echo "   paid backup: ${CLAUDE:-OpenRouter} (used only with PAID_USD_A_DAY)"
echo "   models: ${CONN%/}/v1   github: ${GH:-not connected (pull requests stay off)}"

echo "== Code"
T=$(mktemp -d); COPYFILE_DISABLE=1 tar -czf "$T/sw.tgz" package.json package-lock.json src public
s file push -o "$ORG" -s "$KEEPER" "$T/sw.tgz" /tmp/sw.tgz >/dev/null; rm -rf "$T"
LAB_LIST=""; for LAB in $LABS; do
LIVE=$(s exec -o "$ORG" -s "$LAB" -- sprite-env info 2>/dev/null | python3 -c '
import re,sys
m=re.search(r"https://http--[a-z0-9-]+\.sprites\.app",sys.stdin.read()); print(m.group(0).replace("https://http--","https://app--") if m else "")' || true)
LAB_LIST="$LAB_LIST $LAB,$BLANK_CHECKPOINT,$LIVE"; done
PAGE=$(s url -o "$ORG" -s "$KEEPER" 2>/dev/null | grep -oE 'https://[^ ]+' | head -1 || true)
CODE_LINE=""; [ -n "${ACCESS_CODE:-}" ] && CODE_LINE="export ACCESS_CODE='$ACCESS_CODE'"
s exec -o "$ORG" -s "$KEEPER" -- bash -lc "set -e; mkdir -p ~/second-wind ~/sw-data; cd ~/second-wind; rm -rf src public; tar xzf /tmp/sw.tgz 2>/dev/null
npm install --no-audit --no-fund --silent; ls ~/.cache/ms-playwright 2>/dev/null | grep -q chromium || npx playwright install --with-deps chromium >/dev/null 2>&1
OLD=\$(grep '^export ACCESS_CODE' ~/sw.env 2>/dev/null || true)
{ echo \"export PORT=8080 DATA_DIR=\$HOME/sw-data LABS='${LAB_LIST# }' MODEL_GATEWAY='${CONN%/}/v1/chat/completions' GITHUB_GATEWAY='$GH' CLAUDE_GATEWAY='$CLAUDE' PAGE_URL='$PAGE' OPEN_RESCUES_A_DAY=${OPEN_RESCUES_A_DAY:-12} PAID_USD_A_DAY=${PAID_USD_A_DAY:-0} PAID_UNTIL=${PAID_UNTIL:-}\"; echo \"${CODE_LINE}\"; [ -z \"${CODE_LINE}\" ] && echo \"\$OLD\"; true; } > ~/sw.env; chmod 600 ~/sw.env
printf '#!/bin/bash\n. ~/sw.env; cd ~/second-wind; exec node src/server.js\n' > ~/sw-start.sh
sprite-env services delete http >/dev/null 2>&1 || true
sprite-env services create http --cmd bash --args \$HOME/sw-start.sh --http-port 8080 >/dev/null
# Wakes the keeper just after the free models come back, for the lists people left with it.
sprite-env automation delete night >/dev/null 2>&1 || true
sprite-env automation create night --cron '2 0 * * *' --wake >/dev/null"
s config update -o "$ORG" "$KEEPER" --url-auth public >/dev/null
echo "== Ready: $(s url -o "$ORG" -s "$KEEPER" 2>/dev/null | grep -oE 'https://[^ ]+' | head -1)"
