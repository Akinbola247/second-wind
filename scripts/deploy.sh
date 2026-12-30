#!/usr/bin/env bash
# Sets up Second Wind on Fly.io Sprites, or updates it. Safe to run again.
#   ORG=personal ACCESS_CODE=... ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
FLY="${FLY:-fly}"; ORG="${ORG:-personal}"; KEEPER="${KEEPER:-sw-keeper}"; LAB="${LAB:-sw-lab}"
s() { "$FLY" sprites "$@"; }
s --help >/dev/null 2>&1 || { echo "This needs flyctl 0.5.34 or later. Run: fly version upgrade"; exit 1; }
have() { s info -o "$ORG" -s "$1" >/dev/null 2>&1; }

echo "== Sprites"
have "$KEEPER" || s create -o "$ORG" "$KEEPER" --skip-console --label sw-keeper --idle-timeout 10m
if ! have "$LAB"; then
  s create -o "$ORG" "$LAB" --skip-console --label sw-lab --idle-timeout 5m
  s checkpoint create -o "$ORG" -s "$LAB" --comment blank >/dev/null   # flyctl names the first one v1
fi
echo "== What the keeper may do to the lab"
for g in "sw-exec sprite.exec" "sw-restore sprite.restore" "sw-app app"; do set -- $g
  s grants get -o "$ORG" "$1" --service "$2" >/dev/null 2>&1 || s grants create -o "$ORG" "$1" --service "$2" --source-label sw-keeper --target-label sw-lab --description "Second Wind: keeper to lab" >/dev/null
done
# The revived app gets a public link. Only the app: nothing else on the lab is reachable.
s grants get -o "$ORG" sw-live --service app >/dev/null 2>&1 || s grants create -o "$ORG" sw-live --service app --source-label sprite_public_internet --target-label sw-lab --description "Second Wind: public link to the revived app" >/dev/null
echo "== What the lab may reach"
s network-policy set -o "$ORG" -s "$LAB" --yes -f scripts/lab-policy.json >/dev/null
s spend-limit set -o "$ORG" "$LAB" "${LAB_LIMIT:-3}" >/dev/null || echo "   (no spend limit set)"
s spend-limit set -o "$ORG" "$KEEPER" "${KEEPER_LIMIT:-3}" >/dev/null || echo "   (no spend limit set)"
BLANK_CHECKPOINT="${BLANK_CHECKPOINT:-v1}"

