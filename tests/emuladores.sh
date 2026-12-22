#!/bin/sh
# Requer Firebase CLI, Java, Chromium e Playwright para Python.
set -eu
cd "$(dirname "$0")/.."
exec firebase emulators:exec --config emuladores/firebase.json --project demo-sgpa \
  --only auth,firestore 'node tests/seguranca.mjs && python3 -B tests/sincronizacao.py && python3 -B tests/integracao.py && python3 -B tests/entidades.py && node tests/etapa22-emuladores.mjs && node tests/revisoes35.mjs && python3 -B tests/contas24.py --firestore && python3 -B tests/portugues.py --firestore && python3 -B tests/etapa29.py --firestore && python3 -B tests/constitucional-conta.py && python3 -B tests/etapa65.py'
