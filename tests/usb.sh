#!/bin/bash
# Prueba el inicio desde un pendrive virtual, con la imitación y con el Claude Code oficial.
# Uso: tests/usb.sh <plataforma> <carpeta de binarios>
set -eu
p=$1 bin=$2 tmp=$(mktemp -d)
export HOME="$tmp/casa" ANTHROPIC_API_KEY=clave-del-equipo
mkdir -p "$HOME/Desktop"

copiar() {
    mkdir -p "$1/app/lanzadores" "$1/app/$p"
    cp plantilla/iniciar.sh "$1/ClaudePortable.command"
    cp "$bin/claude-portable" "$1/app/lanzadores/$p"
    cp "$bin/examples/imitacion" "$1/app/$p/claude"
}
probar() {
    echo "== $1"
    copiar "$2/Claude Portable"
    codigo=0
    sh "$2/Claude Portable/ClaudePortable.command" </dev/null || codigo=$?
    cat "$2/Claude Portable/log.txt"
    [ "$codigo" = 7 ] || { echo "código $codigo"; exit 1; }
    [ "$(ls -A "$2/Claude Portable/datos/config")" = settings.json ]
    [ -z "$(find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'claude-portable-*' 2>/dev/null)" ]
}

if [ "$(uname)" = Darwin ]; then
    for fs in ExFAT "MS-DOS FAT32"; do
        hdiutil create -quiet -size 100m -fs "$fs" -volname PRUEBA "$tmp/usb.dmg"
        hdiutil attach -quiet -nobrowse -mountpoint "$tmp/usb" "$tmp/usb.dmg"
        probar "$fs" "$tmp/usb"
        hdiutil detach -quiet "$tmp/usb"
        rm "$tmp/usb.dmg"
    done
else
    mkdir "$tmp/usb"
    for modo in showexec noexec; do
        truncate -s 100M "$tmp/usb.img"
        mkfs.vfat -F 32 "$tmp/usb.img" >/dev/null
        sudo mount -o "loop,uid=$(id -u),gid=$(id -g),$modo" "$tmp/usb.img" "$tmp/usb"
        probar "FAT32 $modo" "$tmp/usb"
        sudo umount "$tmp/usb"
    done
fi

echo "== medidas"
"$bin/claude-portable" --medir

echo "== Claude Code oficial"
real="$tmp/real"
copiar "$real"
rm -r "${real:?}/app/$p"
case $p in
    linux-x64) n=linux ;; linux-arm64) n=linux-arm ;;
    darwin-x64) n=mac-intel ;; darwin-arm64) n=mac ;;
esac
sh "$real/ClaudePortable.command" --agregar $n 2>/dev/null
"$real/app/$p/claude" --version
sh "$real/ClaudePortable.command" --actualizar

# ¿Usa BROWSER? ¿Cómo llama al Llavero? Se sustituyen por programas que solo anotan.
unset ANTHROPIC_API_KEY
mkdir "$tmp/bin"
printf '#!/bin/sh\necho "$#|${1%%%%\\?*}" >>"%s/navegador.log"\n' "$tmp" >"$tmp/bin/navegador"
printf '#!/bin/sh\necho "$@" >>"%s/security.log"\nexit 44\n' "$tmp" >"$tmp/bin/security"
chmod +x "$tmp/bin/"*
export CLAUDE_CONFIG_DIR="$real/datos/config" BROWSER="$tmp/bin/navegador" PATH="$tmp/bin:$PATH"
mkdir -p "$CLAUDE_CONFIG_DIR"
"$real/app/$p/claude" auth login --claudeai >/dev/null 2>&1 < <(sleep 20) &
pid=$!
for _ in $(seq 60); do [ -s "$tmp/navegador.log" ] && break; sleep 0.25; done
kill $pid 2>/dev/null || true
echo "navegador: $(cat "$tmp/navegador.log")"
if [ "$(uname)" = Darwin ]; then
    "$real/app/$p/claude" auth logout || true
    h=$(printf %s "$CLAUDE_CONFIG_DIR" | shasum -a 256 | cut -c1-8)
    echo "huella esperada: $h"
    sort -u "$tmp/security.log" | cut -c1-200
    grep -q -- "-credentials-$h" "$tmp/security.log"
fi
