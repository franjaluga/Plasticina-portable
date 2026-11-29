#!/usr/bin/env bash
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$raiz"
export PATH="$raiz/builds/.node/node/bin:$PATH"

linux() {
  node scripts/generate-builds.cjs --platform linux
}

makensis_command() {
  local cache="$HOME/.cache/electron-builder/nsis/nsis-3.0.4.1/linux/makensis"
  if [[ -x "$cache" ]]; then
    echo "$cache"
    return
  fi
  if command -v makensis >/dev/null 2>&1; then
    command -v makensis
    return
  fi
  local archivo
  archivo="$(mktemp)"
  curl -fsSL -o "$archivo" "https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z"
  7z x -y -o"$HOME/.cache/electron-builder/nsis" "$archivo" >/dev/null
  rm -f "$archivo"
  echo "$cache"
}

instalador_windows() {
  local version
  version="$(node -p "require('./package.json').version")"
  "$(makensis_command)" \
    "-DAPP_VERSION=$version" \
    "-DPRODUCT_DIR=$raiz/packages/win-unpacked" \
    "-DOUTFILE=$raiz/packages/Plasticina-$version-win-x64.exe" \
    scripts/instalador-windows.nsi
}

windows() {
  node scripts/generate-builds.cjs --platform windows
  instalador_windows
}

todos() {
  node scripts/generate-builds.cjs --platform all --clean
  instalador_windows
}

case "${1:-todos}" in
  linux)
    linux
    ;;
  windows)
    windows
    ;;
  all|todos)
    todos
    ;;
  *)
    echo "Uso: $0 [linux|windows|all]" >&2
    exit 1
    ;;
esac
