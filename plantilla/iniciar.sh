#!/bin/sh
# Inicia Claude Portable en Linux y macOS.
base=$(cd "$(dirname "$0")" && pwd -P) || exit 1
case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) p=darwin-arm64 ;;
    Darwin-x86_64) p=darwin-x64 ;;
    Linux-x86_64) p=linux-x64 ;;
    Linux-aarch64 | Linux-arm64) p=linux-arm64 ;;
    *) echo "Sistema no compatible: $(uname -sm)"; exit 1 ;;
esac
export CLAUDE_PORTABLE_BASE="$base"
lanzador="$base/app/lanzadores/$p"
[ -x "$lanzador" ] && exec "$lanzador" "$@"

# Linux no ejecuta programas desde pendrives FAT32: se usa una copia que se borra al salir.
CLAUDE_PORTABLE_COPIA=$(mktemp -d) || exit 1
export CLAUDE_PORTABLE_COPIA
cp "$lanzador" "$CLAUDE_PORTABLE_COPIA/lanzador" && chmod 700 "$CLAUDE_PORTABLE_COPIA/lanzador" || exit 1
exec "$CLAUDE_PORTABLE_COPIA/lanzador" "$@"
