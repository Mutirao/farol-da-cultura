-- ADR-0010 D3 — procedência do evento: quem registrou o evento no próprio Mapa.
--
-- `eventos.fonte` já diz de qual instância veio (nível 1). Estas duas colunas guardam o nível 2:
-- o rótulo que a regra da instância (workers/coleta/src/procedencia.ts) deu ao dono ou ao subsite
-- do evento, por exemplo `secultfor` / "Secult Fortaleza". Agente individual não tem rótulo e o
-- nome dele não é gravado: as duas colunas ficam nulas.
--
-- * Leitura pública igual à do resto de `eventos` (a política é `publicado`, o GRANT é da tabela).
-- * Só `importar_agenda` escreve; a escrita do cliente continua negada.
-- * O corpo de `private.importar_agenda` é o da migração 20261120000300 com a procedência
--   acrescentada ao recordset, ao insert e ao `on conflict ... where distinct from`; o resto
--   (guard de fonte, snapshot por janela, recusa de remoção em massa) não mudou.
-- * Evento já importado fica sem procedência até a próxima sincronização.

alter table public.eventos
  add column procedencia text,
  add column procedencia_nome text,
  add constraint eventos_procedencia_check check (
    (procedencia is null) = (procedencia_nome is null)
    and (procedencia is null or procedencia ~ '^[a-z0-9][a-z0-9-]{1,62}$')
    and (procedencia_nome is null or (btrim(procedencia_nome) <> '' and char_length(procedencia_nome) <= 80))
  );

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
      classificacao_etaria text, imagem_url text, procedencia text, procedencia_nome text
    )
  ),
  gravados as (
    insert into public.eventos as atual
      (fonte, id_externo, nome, descricao_curta, descricao_longa, classificacao_etaria,
       imagem_url, procedencia, procedencia_nome, publicado)
    select p_fonte, id_externo, nome, descricao_curta, descricao_longa, classificacao_etaria,
      imagem_url, procedencia, procedencia_nome, true
    from entrada
    on conflict (fonte, id_externo) do update set
      nome = excluded.nome,
      descricao_curta = excluded.descricao_curta,
      descricao_longa = excluded.descricao_longa,
      classificacao_etaria = excluded.classificacao_etaria,
      imagem_url = excluded.imagem_url,
      procedencia = excluded.procedencia,
      procedencia_nome = excluded.procedencia_nome
    where (atual.nome, atual.descricao_curta, atual.descricao_longa,
           atual.classificacao_etaria, atual.imagem_url, atual.procedencia,
           atual.procedencia_nome)
      is distinct from
          (excluded.nome, excluded.descricao_curta, excluded.descricao_longa,
           excluded.classificacao_etaria, excluded.imagem_url, excluded.procedencia,
           excluded.procedencia_nome)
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
