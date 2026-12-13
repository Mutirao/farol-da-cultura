-- ADR-0010 — catálogo com as três fontes oficiais de Mapas: Mapa Cultural do Ceará (já existe),
-- Rede das Artes (Funarte) e mapas.tec.br.
--
-- * `subsite_id`: escopo da API de uma instância que é subsite de uma base compartilhada. O
--   domínio do subsite lista só os eventos dele (o domínio principal da base não os traz).
--   Sem escopo, a API cobre a base inteira.
-- * Uma instância integral é a base inteira (slug = base) ou declara o escopo (`subsite_id`).
--   Subsite sem escopo continua impedido de ter `cobertura_integral`.
-- * No máximo uma instância integral ativa por (base, escopo). Uma instância sem escopo e uma
--   de subsite da mesma base não podem ficar ativas juntas: seria o mesmo evento sob duas
--   fontes. Isso é revisão humana na ativação; a deduplicação automática é U3.5.
-- * `rede-das-artes` e `mapas-tec-br` nascem inativas. Ativar é migração humana, depois da
--   prévia no painel com `rejeitadas = 0` (ADR-0010 D4).
-- * `agenda_atualizada_em()` sem argumento devolve a sincronização mais antiga entre as
--   fontes ativas (o app mostra um aviso só, e ele não pode prometer mais do que a mais velha).

alter table public.instancias_oficiais
  add column subsite_id integer check (subsite_id is null or subsite_id > 0);

alter table public.instancias_oficiais
  drop constraint instancias_cobertura_integral_base_check;

alter table public.instancias_oficiais
  add constraint instancias_cobertura_integral_escopo_check
  check (not cobertura_integral or slug = base or subsite_id is not null);

create unique index instancias_integral_ativa_escopo_key
  on public.instancias_oficiais (base, coalesce(subsite_id, 0))
  where cobertura_integral and ativa;

insert into public.instancias_oficiais (
  slug, nome, base, subsite_id, site_url, api_url, fuso, cobertura_integral, ativa
) values
  -- Subsite 102 da base federal do MinC. Evidência da base compartilhada: os domínios
  -- `rededasartes.cultura.gov.br` e `mapa.cultura.gov.br` listam os mesmos 42 subsites.
  -- Território nacional: o fuso do horário vem da UF do espaço; este é o padrão.
  (
    'rede-das-artes', 'Rede das Artes (Funarte)', 'mapas-minc', 102,
    'https://rededasartes.cultura.gov.br', 'https://rededasartes.cultura.gov.br',
    'America/Sao_Paulo', true, false
  ),
  -- Destino dos scrapers (ADR-0010 D2). API ainda não verificada: a instância estava fora do
  -- ar em 2026-12-12. O fuso padrão é o do piloto (Fortaleza); a UF do espaço prevalece.
  (
    'mapas-tec-br', 'Mapas Culturais (mapas.tec.br)', 'mapas-tec-br', null,
    'https://mapas.tec.br', 'https://mapas.tec.br',
    'America/Fortaleza', true, false
  );

create or replace function public.agenda_atualizada_em(p_fonte text default null)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select min(v.atualizada_em)
  from private.versao_importacao_agenda v
  join public.instancias_oficiais i on i.slug = v.fonte
  where i.ativa and i.cobertura_integral
    and (p_fonte is null or v.fonte = p_fonte)
$$;

revoke all on function public.agenda_atualizada_em(text) from public;
grant execute on function public.agenda_atualizada_em(text) to anon, authenticated;
