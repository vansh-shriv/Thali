# Runs the check inside a build that never finishes on purpose, so it can never replace the live site
mkdir -p node_modules/server-only && echo '{"name":"server-only","main":"i.js"}' > node_modules/server-only/package.json && : > node_modules/server-only/i.js
npx tsx accuracy/run.ts || true
sleep 300
exit 1
