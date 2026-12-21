#!/bin/sh
# Lance les tests sans télécharger discord.js : utilise une imitation légère (tests/stub/discord.js).
# Usage : sh scripts/test-sans-internet.sh   (depuis la racine du dépôt)
set -e
DIR=$(mktemp -d)
cp -r src tests package.json "$DIR"/
mkdir -p "$DIR/node_modules"
cp -r tests/stub/discord.js "$DIR/node_modules/discord.js"
cd "$DIR"
for f in src/*.js; do node --check "$f"; done
node --test tests/*.test.js
