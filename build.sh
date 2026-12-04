#!/usr/bin/env bash
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$raiz"
export PATH="$raiz/builds/.node/node/bin:$PATH"

linux() {
  node scripts/generate-builds.cjs --platform linux
}

windows() {
  node scripts/generate-builds.cjs --platform windows
}

todos() {
  node scripts/generate-builds.cjs --platform all --clean
}

case "${1:-todos}" in
  linux)
    linux
    ;;
  windows)
    windows
    ;;
  windows81)
    node scripts/generate-builds.cjs --platform windows81
    ;;
  all|todos)
    todos
    ;;
  *)
    echo "Uso: $0 [linux|windows|windows81|all]" >&2
    exit 1
    ;;
esac
