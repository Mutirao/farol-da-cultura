#!/usr/bin/env bash
# Prova que o build web do Farol (sem EXPO_PUBLIC_ORG) não mudou: refaz o export e compara a lista
# de arquivos e o index.html com scripts/app-org/referencia-farol/, gerada do código de 63a2e58.
# Os nomes de bundle levam o hash do conteúdo e mudam a cada linha de JS; por isso são normalizados.
# Também o hash de peers do pnpm no caminho dos assets (`expo-router@58.1.2_<hash>`), que muda quando
# entra qualquer dependência no app; a versão do pacote e o hash do conteúdo do asset ficam.
#
#   bash scripts/app-org/compara-farol.sh            # 0 = igual, 1 = diferente
#   bash scripts/app-org/compara-farol.sh --gravar   # refaz a referência (só com mudança aceita no Farol)
#
# Sai 2 se o export falhar e 3 (PARKED) se a guarda de memória não deixar rodar: a máquina de
# desenvolvimento é nó de produção.
set -euo pipefail

raiz=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
referencia="$raiz/scripts/app-org/referencia-farol"
modo=${1:-comparar}
case "$modo" in
comparar | --gravar) ;;
*)
  echo "uso: $0 [--gravar]" >&2
  exit 2
  ;;
esac

disponivel() { free -m | awk '/^Mem:/{print $7}'; }
swap_usado() { free -m | awk '/^Swap:/{print $3}'; }
if (($(disponivel) < 3000 || $(swap_usado) > 10000)); then
  echo "PARKED: memória $(disponivel)/$(swap_usado) MiB" >&2
  exit 3
fi

tmp=$(mktemp -d)
pid=""
limpar() {
  if [[ -n "$pid" ]]; then kill -- "-$pid" 2>/dev/null || true; fi
  find "$tmp" -type f -delete
  find "$tmp" -depth -type d -empty -delete
}
trap limpar EXIT
trap 'exit 130' INT TERM

# O build do Farol é o que não recebe nenhuma variável pública, nem de um .env.local esquecido.
for v in $(compgen -e EXPO_PUBLIC_ || true); do unset "$v"; done
export EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 CI=1 APP_VARIANT=production
export NODE_OPTIONS=--max-old-space-size=2048

cd "$raiz/apps/app"
# Grupo próprio (setsid), para derrubar também os workers do Metro.
setsid npx expo export --platform web --max-workers 2 --output-dir "$tmp/dist" \
  >"$tmp/export.log" 2>&1 &
pid=$!
while kill -0 "$pid" 2>/dev/null; do
  if (($(disponivel) < 1200)); then
    echo "PARKED: memória $(disponivel)/$(swap_usado) MiB durante o export" >&2
    exit 3
  fi
  sleep 2
done
if ! wait "$pid"; then
  pid=""
  echo "o export do Farol falhou:" >&2
  tail -n 40 "$tmp/export.log" >&2
  exit 2
fi
pid=""

normalizar() { sed -E 's/-[0-9a-f]{32}\.(js|css)/-HASH.\1/g; s/(@[0-9][^/_]*)_[0-9a-f]{32}\//\1_PEERS\//g'; }
mkdir "$tmp/atual"
(cd "$tmp/dist" && find . -type f | sed 's|^\./||') | normalizar | LC_ALL=C sort >"$tmp/atual/arquivos.txt"
normalizar <"$tmp/dist/index.html" >"$tmp/atual/index.html"

if [[ "$modo" == --gravar ]]; then
  mkdir -p "$referencia"
  cp "$tmp/atual/arquivos.txt" "$tmp/atual/index.html" "$referencia/"
  echo "referência gravada em ${referencia#"$raiz/"} ($(wc -l <"$tmp/atual/arquivos.txt") arquivos)"
elif diff -ru "$referencia" "$tmp/atual"; then
  echo "Farol igual à referência ($(wc -l <"$tmp/atual/arquivos.txt") arquivos e index.html)"
else
  echo "o build web do Farol mudou em relação à referência (diff acima)" >&2
  exit 1
fi
