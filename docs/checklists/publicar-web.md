# Publicar a versão web pública — roteiro

**Status:** Vigente (12/12/2026). Os passos 1 a 4 são **humanos**: usam a chave secreta do
Supabase e a conta do GitHub, que nenhum agente lê (`AGENTS.md`, regras de segurança). Os
passos 5 e 6 são scripts do repositório. Complementa o [plano unificado](../PLANO-UNIFICADO-2026-11-16.md)
(U8.2/U8.4) e o modelo de [`deploy/`](../../deploy/README.md).

## Estado medido em 12/12/2026

| Peça                 | Estado                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase `farol-dev` | No ar (`gdmfmgatgpabktnevhnz`), migrações até `20261120000400` aplicadas, RLS correta. **11 eventos, todos `fonte='seed'` (fictícios).** Pendentes: `20261212000100`, `…000200` e `…000300`. |
| Sincronização        | `COLETA_ATIVA` não existe e o ambiente `coleta` não existe: todas as execuções do `coleta.yml` foram puladas. Nenhum evento real chegou ao hospedado.                                        |
| Hospedagem web       | EAS Hosting verificado com um deploy de prévia: rotas profundas e inexistentes caem no `index.html` com 200 (SPA), HTTPS com HSTS, manifesto, ícones e imagem de link ok.                    |
| Prévia               | `farol-da-cultura--w1osi1qb9j` (dados fictícios do hospedado): **apagada** em 12/12. O endereço de desenvolvimento `farol-da-cultura.expo.app` segue reservado ao projeto.                   |
| Importação real      | Ensaiada numa pilha local isolada: 186 linhas, 169 eventos, 70 espaços, 0 rejeitadas; repetida, não muda nada (idempotente).                                                                 |

## 1. Enviar a migração nova (humano)

O CLI do Supabase mira o banco **local por padrão**: sem `--remote`, `db push` responde "Local database
is up to date" e não toca no hospedado (foi o que aconteceu em 12/12). O projeto já está ligado (o CLI
mostra `gdmfmgatgpabktnevhnz`).

```bash
pnpm supabase db push --remote --dry-run   # deve listar três: 20261212000100, 20261212000200 e 20261212000300
pnpm supabase db push --remote             # pede confirmação e aplica no farol-dev
```

Autenticação: o token de `pnpm supabase login` (precisa do escopo `database_write`) ou a senha do banco
com `--password` (Dashboard › Project Settings › Database). O `config.toml` não declara segredos do
Vault, então o `db push` não mexe neles.

Se o `--dry-run` listar mais do que a `20261212000100`, pare: o histórico do hospedado difere do
repositório, e vale entender por quê antes de aplicar qualquer coisa.

As três migrações: o carimbo da última sincronização (`agenda_atualizada_em`,
que passa a devolver a sincronização **mais antiga** entre as fontes ativas), as
fontes oficiais do [ADR-0010](../adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md)
(`rede-das-artes` e `mapas-tec-br`, ambas inativas) e as colunas de procedência.

**Ordem:** migrações primeiro, depois o app. O app novo repete a consulta sem as
colunas novas se o banco ainda não as tiver (agenda não cai; só some o rótulo),
mas o carimbo e as instâncias novas precisam estar lá para o aviso de fonte e
para o painel. Painel e função de borda (`instancias-oficiais`) publicam juntos:
o contrato de `listar` mudou junto com o worker.

A fonte `rede-das-artes` (Funarte) só entra na agenda quando uma migração
manual ligar `ativa = true` — e só depois da prévia no painel com
`rejeitadas = 0`.

## 2. Limpar a demonstração fictícia (humano, SQL Editor do painel)

A importação não toca registros de outras fontes, então o `seed` ficaria misturado aos eventos
reais. Datas, categorias e avaliações caem em cascata; os espaços só saem depois.

```sql
begin;
delete from public.eventos where fonte = 'seed';
delete from public.espacos e
where e.fonte = 'seed'
  and not exists (select 1 from public.eventos_datas d where d.espaco_id = e.id);
select (select count(*) from public.eventos where fonte = 'seed') as eventos_seed,
       (select count(*) from public.espacos where fonte = 'seed') as espacos_seed;
commit;  -- os dois números devem ser 0; senão, rollback
```

## 3. Primeira importação real (humano; a chave não vai para o chat)

```bash
export SUPABASE_URL=https://gdmfmgatgpabktnevhnz.supabase.co
read -rs SUPABASE_SECRET_KEY && export SUPABASE_SECRET_KEY   # cole a chave secreta; não aparece na tela
pnpm --filter @farol/coleta importar
unset SUPABASE_SECRET_KEY
```

Saída esperada: uma linha de JSON com `linhas` perto de 190, `rejeitadas: {}` e `eventos.criados`
perto de 170 (a agenda muda todo dia). Se a função recusar o lote por "mais da metade das datas
sumiu", pare e olhe a fonte antes de insistir.

## 4. Sincronização diária (humano)

```bash
gh api -X PUT repos/Mutirao/farol-da-cultura/environments/coleta
gh variable set SUPABASE_URL --env coleta --body https://gdmfmgatgpabktnevhnz.supabase.co
gh secret set SUPABASE_SECRET_KEY --env coleta           # pergunta o valor
gh variable set COLETA_ATIVA --body true
gh workflow run coleta.yml && gh run watch
```

O `coleta.yml` roda todo dia às 05h17 (Fortaleza) e também mantém o projeto Free ativo (ele pausa
após cerca de 7 dias sem uso). Para desligar a sincronização: `gh variable set COLETA_ATIVA --body false`.

## 5. Verificar o Supabase (somente leitura, só chave publicável)

```bash
export EXPO_PUBLIC_SUPABASE_URL=https://gdmfmgatgpabktnevhnz.supabase.co
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…   # Dashboard > API Keys
pnpm web:verificar
```

Tudo deve sair `✔`: eventos, instância oficial, datas futuras, avisos, RLS (não publicados
ocultos) e **sincronização** ("última sincronização há menos de 1 h" logo após o passo 3). O script
recusa chave secreta e `service_role`, e `--permitir-local` só serve para ensaiar numa pilha local.

## 6. Publicar o site

```bash
export EXPO_PUBLIC_WEB_URL=https://farol-da-cultura.expo.app
pnpm web:publicar --dev-domain farol-da-cultura
```

O script, nesta ordem e parando no primeiro erro: valida o ambiente público (HTTPS, nada local,
chave publicável); roda a verificação do passo 5; exporta com `APP_VARIANT=production`; varre o
bundle por `sb_secret_`, JWT `service_role` e endereços locais; torna a `og:image` absoluta (sem
isso o WhatsApp não mostra a imagem do link); faz `eas deploy --prod`; confere o site publicado
(`/`, `/agenda`, `/evento/1`, manifesto, `robots.txt`, imagem de link, favicon).

**Use sempre o script.** Um `eas deploy` à mão leva para o manifesto do deploy o que houver em
`.env.local` (valores locais). E o `apps/app/dist` é compartilhado: não rode dois exports ao mesmo
tempo.

- Só gerar o export, sem enviar (por exemplo, para o modelo de `deploy/`): `--so-exportar`.
- Prévia sem tocar na produção: exporte com `--so-exportar` e rode, dentro de `apps/app`, `eas deploy --dev-domain
  <nome>` (sem `--prod`) **com as três variáveis `EXPO_PUBLIC_*` exportadas no shell**: elas vencem o
  `.env.local`, que de outro modo iria para o manifesto.
- Desfazer (dentro de `apps/app`: fora dele o EAS diz "project not configured"): `eas deploy:alias` aponta o
  endereço para um deploy anterior; `eas deploy:delete <id>` apaga um (o id é o trecho depois de `--` na URL de prévia).

## 7. Depois

- **Domínio próprio e TLS:** o mesmo export serve o modelo de `deploy/` (nginx no k3s) ou um domínio
  no EAS Hosting. Os links de convite usam `EXPO_PUBLIC_WEB_URL`: mudou o domínio, republique.
- **Deep links nativos** (Android App Links e iOS Universal Links) pedem `assetlinks.json` e
  `apple-app-site-association` no domínio; fazem parte do roteiro das lojas
  ([`publicar-lojas.md`](publicar-lojas.md)).
- **Limites do plano Free** (Supabase 5 GB de saída e 500 MB; EAS Hosting): a agenda inteira é uma
  requisição de poucas dezenas de KB comprimidos; olhe o consumo depois da divulgação.
- **Pendências conhecidas:** fonte da marca, imagens oficiais do Lab.Público no lugar das extraídas
  dos mockups, mapa embutido (H5), cabeçalhos de segurança (CSP) e cache imutável dos arquivos com hash.
