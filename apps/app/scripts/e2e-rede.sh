#!/usr/bin/env bash
# Specs de ponta a ponta do app da Rede contra o servidor local. Exporta a web com
# EXPO_PUBLIC_ORG=rede EXPO_PUBLIC_SUPERFICIE=app, sobe apps/app/server em localhost:4321 (o único
# redirect local que o Dex de produção aceita: só um servidor por vez) e roda cada spec com
# BASE_URL=http://localhost:4321.
#
#   bash apps/app/scripts/e2e-rede.sh app-perfil.spec.mjs [outro.spec.mjs ...]
#
# Os specs ficam em E2E_DIR (padrão: integracao/e2e do repositório planejamento) e usam o Playwright
# de PLAYWRIGHT_MODULE. Recebem BASE_URL, APP_DIST e APP_DIR (o export desta execução e a pasta
# apps/app desta árvore, para subir instâncias próprias com outra configuração). Eles entram pelo Dex e pelo Decidim de produção com as contas
# de teste de ~/.config/decide-test-accounts. Variáveis EXPO_PUBLIC_* e APP_* de quem chama seguem
# para o export e para o servidor; o .env.local não entra.
#
# Antes dos specs roda scripts/sonda-sair.mjs: no servidor exportado, "Sair" tem de encerrar a
# sessão em todas as rotas (a cópia do cookie deixa de valer) e gravar o encerramento no arquivo.
#
# Segredos só em memória, nunca em arquivo nem na saída: APP_SESSION_KEY é gerada a cada execução;
# XMPP_JWT_KEY é lida do cluster (só leitura) quando o export tem a rota que a usa.
#
# No fim, o resumo traz pass, fail e skipped de cada spec, com o motivo de cada teste pulado.
# Também antes dos specs, a fonte dos ícones do export tem de responder 200 no servidor.
#
# Sai 0 se nenhum spec falha (pulado não é falha, mas aparece no resumo), 1 se algum falha, 2 se o export ou o servidor não sobem e
# 3 (PARKED) se a guarda de memória não deixa rodar: a máquina de desenvolvimento é nó de produção.
# O servidor e os temporários caem no fim, com sucesso ou com falha (trap).
set -euo pipefail

app=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
e2e=${E2E_DIR:-/mnt/data/code/soberania-digital/planejamento/integracao/e2e}
export PLAYWRIGHT_MODULE=${PLAYWRIGHT_MODULE:-/mnt/data/code/soberania-digital/crm/node_modules/playwright/index.mjs}
porta=4321

if (($# == 0)); then
  echo "uso: $0 <spec> [<spec>...]   (arquivos de $e2e)" >&2
  exit 2
fi
for spec in "$@"; do
  if [[ ! -f "$e2e/$spec" ]]; then
    echo "spec não encontrado: $e2e/$spec" >&2
    exit 2
  fi
done

disponivel() { free -m | awk '/^Mem:/{print $7}'; }
swap_usado() { free -m | awk '/^Swap:/{print $3}'; }
guarda() {
  if (($(disponivel) < 3000 || $(swap_usado) > 10000)); then
    echo "PARKED: memória $(disponivel)/$(swap_usado) MiB" >&2
    exit 3
  fi
}
guarda
if (exec 3<>"/dev/tcp/127.0.0.1/$porta") 2>/dev/null; then
  echo "a porta $porta já está em uso: só um servidor do app por vez" >&2
  exit 2
fi

tmp=$(mktemp -d)
pesado=""
servidor=""
limpar() {
  # Grupos próprios (setsid): caem também os workers do Metro e o navegador dos specs.
  for pid in $pesado $servidor; do kill -- "-$pid" 2>/dev/null || true; done
  find "$tmp" -type f -delete
  find "$tmp" -depth -type d -empty -delete
}
trap limpar EXIT
trap 'exit 130' INT TERM

# Espera o processo pesado em primeiro plano ($pesado); com pouca memória, para tudo (PARKED).
esperar() {
  local estado=0
  while kill -0 "$pesado" 2>/dev/null; do
    if (($(disponivel) < 1200)); then
      echo "PARKED: memória $(disponivel)/$(swap_usado) MiB durante $1" >&2
      exit 3
    fi
    sleep 2
  done
  wait "$pesado" || estado=$?
  pesado=""
  return "$estado"
}

cd "$app"
echo "e2e-rede: exportando a web do app da Rede"
# A agenda que o navegador lê (aba Território): sem as variáveis de quem chama, um endereço que não
# existe (.invalid), para o spec responder por interceptação. Nenhuma chave de verdade.
export EXPO_PUBLIC_SUPABASE_URL=${EXPO_PUBLIC_SUPABASE_URL:-http://supabase.invalid}
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-chave-publica-e2e}
EXPO_PUBLIC_ORG=rede EXPO_PUBLIC_SUPERFICIE=app EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 CI=1 \
  APP_VARIANT=production NODE_OPTIONS=--max-old-space-size=2048 \
  setsid npx expo export --platform web --max-workers 2 --output-dir "$tmp/dist" \
  >"$tmp/export.log" 2>&1 &
pesado=$!
if ! esperar "o export"; then
  echo "o export do app da Rede falhou:" >&2
  tail -n 40 "$tmp/export.log" >&2
  exit 2
fi

guarda
# As chaves vão direto para o ambiente do servidor: nem argumento de comando, nem arquivo, nem saída.
chave_xmpp=${XMPP_JWT_KEY:-}
if [[ -z "$chave_xmpp" && -f "$tmp/dist/server/_expo/functions/api/xmpp-token+api.js" ]]; then
  if ! chave_xmpp=$(kubectl get secret ejabberd-jwt -n ejabberd -o json 2>/dev/null |
    jq -r '.data | to_entries[0].value' | base64 -d | jq -r .k) || [[ -z "$chave_xmpp" ]]; then
    echo "não foi possível ler a chave do XMPP no cluster (Secret ejabberd-jwt)" >&2
    exit 2
  fi
fi
chave_sessao=$(openssl rand -base64 32)
revogadas="$tmp/sessoes-revogadas"
APP_SESSION_KEY=$chave_sessao XMPP_JWT_KEY=$chave_xmpp \
  APP_SESSAO_REVOGADAS=$revogadas \
  APP_OIDC_ISSUER=${APP_OIDC_ISSUER:-https://auth.caicara.dev} \
  APP_OIDC_CLIENT_ID=${APP_OIDC_CLIENT_ID:-app-rede} \
  OIDC_CONNECTOR_ID=${OIDC_CONNECTOR_ID-decidim} \
  APP_DIST="$tmp/dist" APP_BASE=/app PORT=$porta HOST=127.0.0.1 \
  setsid node server/index.mts >"$tmp/servidor.log" 2>&1 &
servidor=$!
unset chave_xmpp
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://localhost:$porta/app/" 2>/dev/null; then break; fi
  if ! kill -0 "$servidor" 2>/dev/null; then break; fi
  sleep 0.5
done
if ! curl -fsS -o /dev/null "http://localhost:$porta/app/"; then
  echo "o servidor do app não respondeu em http://localhost:$porta/app/:" >&2
  tail -n 20 "$tmp/servidor.log" >&2
  exit 2
fi
echo "e2e-rede: servidor em http://localhost:$porta/app/"

# "Sair" no servidor exportado, antes dos specs: a cópia de um cookie de sessão para de valer em
# todas as rotas, e o encerramento fica gravado em APP_SESSAO_REVOGADAS.
if ! APP_SESSION_KEY=$chave_sessao APP_SESSAO_REVOGADAS=$revogadas \
  APP_OIDC_ISSUER=${APP_OIDC_ISSUER:-https://auth.caicara.dev} \
  node scripts/sonda-sair.mjs "http://localhost:$porta/app"; then
  echo "e2e-rede: a sonda do Sair FALHOU" >&2
  exit 1
fi
unset chave_sessao

# Os ícones: a fonte sai do export numa pasta com ponto (.pnpm), que o express não entrega por padrão.
fonte=$(cd "$tmp/dist/client" && find assets -name 'MaterialSymbols*.ttf' | sort | sed -n 1p)
if [[ -z "$fonte" ]] || ! curl -fsS -o /dev/null "http://localhost:$porta/app/$fonte"; then
  echo "e2e-rede: a fonte dos ícones não é entregue: ${fonte:-ausente do export}" >&2
  exit 1
fi

# Um número do rodapé TAP do node ("# pass 3"); vazio se o spec morreu antes de escrevê-lo.
total() { sed -n "s/^# $1 \([0-9][0-9]*\)$/\1/p" "$tmp/spec.tap" | tail -n 1; }

falhas=0
pulados=0
resumo=""
for spec in "$@"; do
  echo "e2e-rede: $spec"
  : >"$tmp/spec.tap"
  BASE_URL="http://localhost:$porta" APP_DIST="$tmp/dist" APP_DIR="$app" setsid node --test \
    --test-reporter=spec --test-reporter-destination=stdout \
    --test-reporter=tap --test-reporter-destination="$tmp/spec.tap" "$e2e/$spec" &
  pesado=$!
  estado=0
  esperar "$spec" || estado=$?
  pass=$(total pass)
  fail=$(total fail)
  skipped=$(total skipped)
  marca=""
  if ((estado != 0)) || [[ "$fail" != 0 ]]; then
    falhas=$((falhas + 1))
    marca="  FALHOU (saída $estado)"
  fi
  pulados=$((pulados + ${skipped:-0}))
  resumo+="  $spec: ${pass:-?} pass, ${fail:-?} fail, ${skipped:-?} skipped$marca"$'\n'
  motivos=$(sed -n 's/^ *ok [0-9]* - \(.*\) # SKIP *\(.*\)$/    pulado: \1: \2/p' "$tmp/spec.tap" |
    sed 's/: $/: (sem motivo)/')
  if [[ -n "$motivos" ]]; then resumo+="$motivos"$'\n'; fi
done
echo "e2e-rede: resumo"
printf '%s' "$resumo"
if ((falhas > 0)); then
  echo "e2e-rede: $falhas de $# spec(s) falharam; fim do registro do servidor:" >&2
  tail -n 20 "$tmp/servidor.log" >&2
  exit 1
fi
echo "e2e-rede: $# spec(s) passaram, com $pulados teste(s) pulado(s)"
