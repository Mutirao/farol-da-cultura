#!/usr/bin/env bash
# Publica a função de borda `instancias-oficiais` no Supabase próprio base.mutirao.org.br (ADR-0016).
#
# O edge-runtime do base só enxerga a pasta da função, então o código de workers/coleta/src que ela
# importa vai junto, numa subpasta `coleta/`, com os imports reescritos:
#   1. copia supabase/functions/instancias-oficiais (index.ts, deno.json);
#   2. copia workers/coleta/src/*.ts para coleta/, sem testes, importar.ts e confirmar.ts;
#   3. troca `../../../workers/coleta/src/` por `./coleta/` nos imports;
#   4. roda `deno check --config deno.json index.ts`;
#   5. empacota em instancias-oficiais.tgz.
# Sem --aplicar, para aí e mostra onde ficou a montagem. Com --aplicar, envia o pacote por ssh e troca
# a pasta em volumes/functions, guardando a anterior em instancias-oficiais.antes-<data>.
#
# Uso: scripts/funcoes/publicar-base.sh [--aplicar] [--saida <pasta>]
#   BASE_SSH (padrão ubuntu@167.114.100.53) e BASE_SERVICO (pasta do serviço Supabase no Coolify)
#   podem ser trocados por variável de ambiente.
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
funcao=instancias-oficiais
base_ssh="${BASE_SSH:-ubuntu@167.114.100.53}"
base_servico="${BASE_SERVICO:-/data/coolify/services/nmjz3hzwz8ynfgxzbmrfdozw}"
aplicar=0
saida=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --aplicar) aplicar=1; shift ;;
    --saida) saida="${2:?--saida pede uma pasta}"; shift 2 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "publicar-base: argumento desconhecido: $1" >&2; exit 2 ;;
  esac
done

command -v deno >/dev/null || { echo "publicar-base: deno não encontrado no PATH" >&2; exit 1; }

if [[ -z "$saida" ]]; then
  saida="$(mktemp -d "${TMPDIR:-/tmp}/publicar-base.XXXXXX")"
fi
montagem="$saida/$funcao"
rm -rf "$montagem"
mkdir -p "$montagem/coleta"

cp "$raiz/supabase/functions/$funcao/index.ts" "$raiz/supabase/functions/$funcao/deno.json" "$montagem/"
for f in "$raiz"/workers/coleta/src/*.ts; do
  nome="$(basename "$f")"
  case "$nome" in
    *.test.ts|importar.ts|confirmar.ts) continue ;;
  esac
  cp "$f" "$montagem/coleta/$nome"
done

sed -i 's#\.\./\.\./\.\./workers/coleta/src/#./coleta/#g' "$montagem/index.ts"
if grep -n '\.\./' "$montagem/index.ts" "$montagem"/coleta/*.ts; then
  echo "publicar-base: ainda há import relativo para fora da pasta (acima)" >&2
  exit 1
fi

echo "publicar-base: montagem em $montagem"
(cd "$montagem" && ls coleta)
(cd "$montagem" && deno check --config deno.json index.ts)

pacote="$saida/$funcao.tgz"
tar -C "$saida" -czf "$pacote" "$funcao"
echo "publicar-base: pacote $pacote ($(tar -tzf "$pacote" | wc -l) entradas)"

if [[ $aplicar -eq 0 ]]; then
  echo "publicar-base: só montagem e check (use --aplicar para enviar ao base)"
  exit 0
fi

destino="$base_servico/volumes/functions"
carimbo="$(date -u +%Y%m%dT%H%M%SZ)"
remoto="/tmp/$funcao-$carimbo.tgz"
echo "publicar-base: enviando para $base_ssh:$destino/$funcao"
scp -o BatchMode=yes -q "$pacote" "$base_ssh:$remoto"
# shellcheck disable=SC2029  # as variáveis são expandidas aqui de propósito
ssh -o BatchMode=yes "$base_ssh" "set -eu
  novo=\$(mktemp -d)
  sudo -n tar --no-same-owner -xzf '$remoto' -C \"\$novo\"
  if sudo -n test -d '$destino/$funcao'; then
    sudo -n mv '$destino/$funcao' '$destino/$funcao.antes-$carimbo'
  fi
  sudo -n mv \"\$novo/$funcao\" '$destino/$funcao'
  sudo -n rm -rf \"\$novo\" '$remoto'
  sudo -n sha256sum '$destino/$funcao/index.ts' '$destino/$funcao'/coleta/*.ts"
echo "publicar-base: publicada; anterior em $destino/$funcao.antes-$carimbo"
