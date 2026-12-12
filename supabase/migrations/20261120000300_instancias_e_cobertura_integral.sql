-- P3 (U1.5 + revisão 2026-11-30 de ADR-0007/§4.3) — catálogo de instâncias
-- oficiais de Mapas Culturais (instância, base compartilhada, URL, fuso IANA e
-- flag `cobertura_integral`) e generalização do guard de `importar_agenda` e
-- do versionamento otimista por fonte.
--
-- Invariantes:
-- * Nova fonte full-coverage só entra via migração (nunca pelo cliente).
-- * Subsite de base compartilhada (`slug <> base`) é estruturalmente impedido
--   de ter `cobertura_integral = true`, evitando remoções cruzadas na base.
-- * Fontes de cobertura parcial (ex.: Sympla/scraping) não entram aqui e
--   continuam recusadas com `22023` antes da validação de janela/lote.
-- * `mapa-cultural-ce` nasce registrada e ativa; `versao_agenda_ce()` preserva
--   retrocompatibilidade delegando para `versao_agenda('mapa-cultural-ce')`.

create table public.instancias_oficiais (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  nome text not null check (btrim(nome) <> ''),
  base text not null check (base ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  site_url text not null check (site_url ~ '^https://'),
  api_url text not null check (api_url ~ '^https://'),
  fuso text not null check (fuso ~ '^[A-Za-z_]+/[A-Za-z0-9_/-]+$'),
  municipio_ibge text check (municipio_ibge is null or municipio_ibge ~ '^[0-9]{7}$'),
  cobertura_integral boolean not null default false,
  ativa boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- Subsite (`slug <> base`) nunca pode usar snapshot destrutivo da base inteira.
  constraint instancias_cobertura_integral_base_check
    check (not cobertura_integral or slug = base)
);

revoke all on public.instancias_oficiais
from public, anon, authenticated, service_role;
grant select on public.instancias_oficiais
to anon, authenticated, service_role;

alter table public.instancias_oficiais enable row level security;

create policy ler_ativas_publico on public.instancias_oficiais
  for select to anon
  using (ativa = true);

create policy ler_curador_ou_ativa on public.instancias_oficiais
  for select to authenticated
  using (ativa = true or public.current_curator() is not null);

insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values (
  'mapa-cultural-ce',
  'Mapa Cultural do Ceará',
  'mapa-cultural-ce',
  'https://mapacultural.secult.ce.gov.br',
  'https://mapacultural.secult.ce.gov.br',
  'America/Fortaleza',
  true,
  true
);

-- Generaliza a tabela de versões de importação para qualquer fonte registrada.
alter table private.versao_importacao_agenda
  drop constraint versao_importacao_agenda_fonte_check;

alter table private.versao_importacao_agenda
  add constraint versao_importacao_agenda_fonte_fk
  foreign key (fonte) references public.instancias_oficiais (slug) on delete restrict;

create function public.versao_agenda(p_fonte text)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_fonte is null or not exists (
    select 1
    from public.instancias_oficiais i
    where i.slug = p_fonte
      and i.cobertura_integral
      and i.ativa
  ) then
    raise exception using
      errcode = '22023',
      message = 'importar_agenda: fonte não autorizada para snapshot por janela';
  end if;

  return coalesce(
    (select v.versao from private.versao_importacao_agenda v where v.fonte = p_fonte),
    0
  );
end;
$$;

revoke all on function public.versao_agenda(text)
from public, anon, authenticated, service_role;
grant execute on function public.versao_agenda(text)
to service_role;

create or replace function public.versao_agenda_ce()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select public.versao_agenda('mapa-cultural-ce')
$$;

-- Atualiza o guard interno para a tabela de configuração full-coverage,
-- preservando exatamente o algoritmo de snapshot e a proteção contra remoção em massa.
create or replace function private.importar_agenda(p_fonte text, p_lote jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_de timestamptz;
  v_ate timestamptz;
  v_espacos_recebidos int;
  v_espacos_criados int;
  v_espacos_alterados int;
  v_eventos_recebidos int;
  v_eventos_criados int;
  v_eventos_alterados int;
  v_datas_recebidas int;
  v_datas_criadas int;
  v_datas_alteradas int;
  v_datas_na_janela int;
  v_datas_removidas int;
begin
  if p_fonte is null or not exists (
    select 1
    from public.instancias_oficiais i
    where i.slug = p_fonte
      and i.cobertura_integral
      and i.ativa
  ) then
    raise exception using
      errcode = '22023',
      message = 'importar_agenda: fonte não autorizada para snapshot por janela';
  end if;

  v_de := (p_lote #>> '{janela,de}')::timestamptz;
  v_ate := (p_lote #>> '{janela,ate}')::timestamptz;

  if coalesce(p_fonte, '') = '' then
    raise exception 'importar_agenda: fonte obrigatória';
  end if;

  if v_de is null or v_ate is null or v_ate <= v_de then
    raise exception 'importar_agenda: janela inválida';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(coalesce(p_lote -> 'eventos', '[]'::jsonb)) as e
    cross join lateral jsonb_array_elements(coalesce(e -> 'datas', '[]'::jsonb))
  ) then
    raise exception 'importar_agenda: lote sem datas, recusado';
  end if;

  with entrada as (
    select *
    from jsonb_to_recordset(coalesce(p_lote -> 'espacos', '[]'::jsonb)) as x (
      id_externo text, nome text, descricao text, endereco text, municipio text,
      latitude double precision, longitude double precision, acessibilidade_fisica text[]
    )
  ),
  gravados as (
    insert into public.espacos as atual
      (fonte, id_externo, nome, descricao, endereco, municipio, latitude, longitude,
       acessibilidade_fisica, publicado)
    select p_fonte, id_externo, nome, descricao, endereco, municipio, latitude, longitude,
      coalesce(acessibilidade_fisica, '{}'), true
    from entrada
    on conflict (fonte, id_externo) do update set
      nome = excluded.nome,
      descricao = excluded.descricao,
      endereco = excluded.endereco,
      municipio = excluded.municipio,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      acessibilidade_fisica = excluded.acessibilidade_fisica
    where (atual.nome, atual.descricao, atual.endereco, atual.municipio, atual.latitude,
           atual.longitude, atual.acessibilidade_fisica)
      is distinct from
          (excluded.nome, excluded.descricao, excluded.endereco, excluded.municipio,
           excluded.latitude, excluded.longitude, excluded.acessibilidade_fisica)
    returning (atual.xmax = 0) as criado
  )
  select
    (select count(*) from entrada),
    count(*) filter (where criado),
    count(*) filter (where not criado)
  into v_espacos_recebidos, v_espacos_criados, v_espacos_alterados
  from gravados;

  with entrada as (
    select *
    from jsonb_to_recordset(p_lote -> 'eventos') as x (
      id_externo text, nome text, descricao_curta text, descricao_longa text,
      classificacao_etaria text, imagem_url text
    )
  ),
  gravados as (
    insert into public.eventos as atual
      (fonte, id_externo, nome, descricao_curta, descricao_longa, classificacao_etaria,
       imagem_url, publicado)
    select p_fonte, id_externo, nome, descricao_curta, descricao_longa, classificacao_etaria,
      imagem_url, true
    from entrada
    on conflict (fonte, id_externo) do update set
      nome = excluded.nome,
      descricao_curta = excluded.descricao_curta,
      descricao_longa = excluded.descricao_longa,
      classificacao_etaria = excluded.classificacao_etaria,
      imagem_url = excluded.imagem_url
    where (atual.nome, atual.descricao_curta, atual.descricao_longa,
           atual.classificacao_etaria, atual.imagem_url)
      is distinct from
          (excluded.nome, excluded.descricao_curta, excluded.descricao_longa,
           excluded.classificacao_etaria, excluded.imagem_url)
    returning (atual.xmax = 0) as criado
  )
  select
    (select count(*) from entrada),
    count(*) filter (where criado),
    count(*) filter (where not criado)
  into v_eventos_recebidos, v_eventos_criados, v_eventos_alterados
  from gravados;

  insert into public.categorias (nome)
  select distinct c.nome
  from jsonb_array_elements(p_lote -> 'eventos') as e
  cross join lateral jsonb_array_elements_text(coalesce(e -> 'categorias', '[]'::jsonb)) as c (nome)
  on conflict (nome) do nothing;

  with entrada as (
    select ev.id as evento_id, cat.id as categoria_id
    from jsonb_array_elements(p_lote -> 'eventos') as e
    join public.eventos ev on ev.fonte = p_fonte and ev.id_externo = e ->> 'id_externo'
    cross join lateral jsonb_array_elements_text(coalesce(e -> 'categorias', '[]'::jsonb)) as c (nome)
    join public.categorias cat on cat.nome = c.nome
  ),
  removidos as (
    delete from public.eventos_categorias ec
    using public.eventos ev
    where ev.id = ec.evento_id
      and ev.fonte = p_fonte
      and ev.id_externo in (
        select e ->> 'id_externo' from jsonb_array_elements(p_lote -> 'eventos') as e
      )
      and not exists (
        select 1 from entrada i
        where i.evento_id = ec.evento_id and i.categoria_id = ec.categoria_id
      )
  )
  insert into public.eventos_categorias (evento_id, categoria_id)
  select distinct evento_id, categoria_id from entrada
  on conflict do nothing;

  with entrada as (
    select ev.id as evento_id, esp.id as espaco_id, d.id_externo, d.inicio, d.fim, d.preco,
      d.gratuito
    from jsonb_array_elements(p_lote -> 'eventos') as e
    join public.eventos ev on ev.fonte = p_fonte and ev.id_externo = e ->> 'id_externo'
    cross join lateral jsonb_to_recordset(coalesce(e -> 'datas', '[]'::jsonb)) as d (
      id_externo text, espaco_id_externo text, inicio timestamptz, fim timestamptz,
      preco text, gratuito boolean
    )
    left join public.espacos esp
      on esp.fonte = p_fonte and esp.id_externo = d.espaco_id_externo
  ),
  gravadas as (
    insert into public.eventos_datas as atual
      (evento_id, espaco_id, id_externo, inicio, fim, preco, gratuito)
    select evento_id, espaco_id, id_externo, inicio, fim, preco, gratuito
    from entrada
    on conflict (evento_id, id_externo) do update set
      espaco_id = excluded.espaco_id,
      inicio = excluded.inicio,
      fim = excluded.fim,
      preco = excluded.preco,
      gratuito = excluded.gratuito
    where (atual.espaco_id, atual.inicio, atual.fim, atual.preco, atual.gratuito)
      is distinct from
          (excluded.espaco_id, excluded.inicio, excluded.fim, excluded.preco, excluded.gratuito)
    returning (atual.xmax = 0) as criada
  )
  select
    (select count(*) from entrada),
    count(*) filter (where criada),
    count(*) filter (where not criada)
  into v_datas_recebidas, v_datas_criadas, v_datas_alteradas
  from gravadas;

  select count(*) into v_datas_na_janela
  from public.eventos_datas d
  join public.eventos ev on ev.id = d.evento_id
  where ev.fonte = p_fonte and d.inicio >= v_de and d.inicio < v_ate;

  with lote as (
    select e ->> 'id_externo' as evento, d ->> 'id_externo' as data
    from jsonb_array_elements(p_lote -> 'eventos') as e
    cross join lateral jsonb_array_elements(coalesce(e -> 'datas', '[]'::jsonb)) as d
  ),
  removidas as (
    delete from public.eventos_datas d
    using public.eventos ev
    where ev.id = d.evento_id
      and ev.fonte = p_fonte
      and d.inicio >= v_de
      and d.inicio < v_ate
      and not exists (
        select 1 from lote l where l.evento = ev.id_externo and l.data = d.id_externo
      )
    returning 1
  )
  select count(*) into v_datas_removidas from removidas;

  if v_datas_removidas * 2 > v_datas_na_janela
    and not coalesce((p_lote ->> 'permitir_remocao_em_massa')::boolean, false)
  then
    raise exception 'importar_agenda: remoção em massa recusada (% de % datas da janela)',
      v_datas_removidas, v_datas_na_janela
      using hint = 'Confira a fonte. Se o sumiço for real, repita com permitir_remocao_em_massa.';
  end if;

  return jsonb_build_object(
    'espacos', jsonb_build_object(
      'recebidos', v_espacos_recebidos,
      'criados', v_espacos_criados,
      'alterados', v_espacos_alterados
    ),
    'eventos', jsonb_build_object(
      'recebidos', v_eventos_recebidos,
      'criados', v_eventos_criados,
      'alterados', v_eventos_alterados
    ),
    'datas', jsonb_build_object(
      'recebidas', v_datas_recebidas,
      'criadas', v_datas_criadas,
      'alteradas', v_datas_alteradas,
      'removidas', v_datas_removidas
    )
  );
end;
$$;

revoke all on function private.importar_agenda(text, jsonb)
from public, anon, authenticated, service_role;

create or replace function public.importar_agenda(p_fonte text, p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_versao bigint;
  v_resultado jsonb;
begin
  if p_fonte is null or not exists (
    select 1
    from public.instancias_oficiais i
    where i.slug = p_fonte
      and i.cobertura_integral
      and i.ativa
  ) then
    raise exception using
      errcode = '22023',
      message = 'importar_agenda: fonte não autorizada para snapshot por janela';
  end if;

  insert into private.versao_importacao_agenda (fonte)
  values (p_fonte)
  on conflict (fonte) do nothing;

  select versao into strict v_versao
  from private.versao_importacao_agenda where fonte = p_fonte
  for update;

  if p_lote ? 'versao_esperada'
    and (p_lote ->> 'versao_esperada')::bigint is distinct from v_versao then
    raise exception using errcode = 'PT409', message = 'importar_agenda: versão da agenda mudou';
  end if;

  v_resultado := private.importar_agenda(p_fonte, p_lote);
  update private.versao_importacao_agenda set versao = v_versao + 1 where fonte = p_fonte;
  return v_resultado;
end;
$$;
