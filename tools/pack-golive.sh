#!/usr/bin/env bash
# Puts the website in this folder live, Pack (rapid-response.in/pack) included. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."; DESK="${PACK_DESK:-$HOME/Desktop}"
SITE="https://rapid-response.in"; CONSOLE="https://console.firebase.google.com/project/rrt-new-backend/authentication/settings"
say(){ printf '\n== %s\n' "$*"; }
domains(){ curl -fsS -m 20 "https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=AIzaSyAJBTF9xCIgl27yaf72DPug9nLdG-KddGs"; }

say "1. Google sign-in"
while :; do
  D="$(domains)" || { echo "Could not reach Google. Check your internet connection and run this again."; exit 1; }
  if grep -q '"rapid-response.in"' <<<"$D"; then echo "rapid-response.in is allowed"; break; fi
  echo "Firebase does not allow sign-in from rapid-response.in yet. The page is opening now:"
  echo "  1. Open 'Authorized domains'   2. Add domain   3. Type rapid-response.in   4. Add"
  open "$CONSOLE" 2>/dev/null || echo "  $CONSOLE"
  read -r -p "Press Enter here when it is added (Ctrl+C to stop). "
done

say "2. Tests and deploy"
bash tools/deploy-firebase.sh

# deploy.sh web copies apps/web over the website, so Pack has to be there too.
W="$DESK/rrt-platform/apps/web"
if [ -f "$W/vercel.json" ]; then
  say "3. Your rrt-platform folder"
  rm -rf "$W/assets/pack" "$W/functions-web/pack"; mkdir -p "$W/assets" "$W/functions-web" "$W/tools"
  cp pack.html pack-admin.html "$W/"; cp -R assets/pack assets/rr-pack* "$W/assets/"; cp -R functions-web/pack functions-web/pack.test.js "$W/functions-web/"; cp tools/pack-install.js tools/pack-golive.sh "$W/tools/"
  node "$W/tools/pack-install.js" || echo "NOTE: rrt-platform is older than the live site. Do not run 'deploy.sh web' from it until it is updated: it would take Pack off."
fi

say "4. Is it live?"
ok=1
for i in 1 2 3 4 5 6; do
  c="$(curl -s -m 20 "$SITE/pack-api/config?t=$RANDOM" || true)"; p="$(curl -s -m 20 "$SITE/pack?t=$RANDOM" || true)"; f="$(curl -s -m 20 "$SITE/pack-api/feed?t=$RANDOM" || true)"
  if grep -q '"topics"' <<<"$c" && grep -q 'rr-pack.js' <<<"$p" && grep -q '"posts"' <<<"$f"; then ok=0; break; fi
  sleep 10
done
if [ $ok -ne 0 ]; then echo "Deployed, but the page did not answer properly yet. Open $SITE/pack in a minute. If it still fails, send me this screen."; exit 1; fi
echo "Live: $SITE/pack   Admin: $SITE/pack-admin"
for u in "$SITE/pack" "$SITE/pack-admin" "https://rrt-new-backend.web.app"; do open "$u" 2>/dev/null || true; done
