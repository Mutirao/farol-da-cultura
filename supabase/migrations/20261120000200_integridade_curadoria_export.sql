-- P2 (M3: U3.1/U3.3/U4.2/U4.3) — integridade de confirmação, unicidade do
-- vínculo institucional, gate de versão na curadoria/incorporação e geração +
-- download autenticados do CSV compatível de 29 colunas (`mapas-eventos-v1`).
--
-- Nenhuma função aqui escreve na agenda pública (public.eventos, eventos_datas,
-- espacos). Exportar ou aprovar nunca publica; a confirmação só grava se o
-- destino não mudou desde a leitura na API da instância.

-- 1) Unicidade do destino institucional: dois eventos coletados distintos não
-- podem reivindicar o mesmo (base, tipo_entidade, mapas_id).
create unique index vinculos_institucionais_destino_uidx
  on private.vinculos_institucionais (base, tipo_entidade, mapas_id);

-- 2) Confirmação imune à corrida TOCTOU entre leitura na API (fase 1) e
-- gravação (fase 2): só atualiza se instancia/base/mapas_id ainda forem os
-- conferidos; se o curador mudou o destino no meio, devolve PT409 sem gravar.
create function public.confirmar_incorporacao_destino(
  p_event_id integer,
  p_instancia text,
  p_base text,
  p_mapas_id text,
  p_confere boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_instancia text := btrim(p_instancia);
  v_base text := btrim(p_base);
  v_mapas_id text := btrim(p_mapas_id);
  v_vinculo private.vinculos_institucionais;
begin
  if p_event_id is null
    or coalesce(v_instancia, '') = ''
    or coalesce(v_base, '') = ''
    or coalesce(v_mapas_id, '') = ''
    or p_confere is null
  then
    raise exception using
      errcode = '22023',
      message = 'confirmar_incorporacao_destino: evento, destino e resultado são obrigatórios';
  end if;

  update private.vinculos_institucionais v
  set
    estado = case when p_confere then 'confirmado' else 'divergente' end,
    verificado_em = now()
  where v.event_id = p_event_id
    and v.instancia = v_instancia
    and v.base = v_base
    and v.mapas_id = v_mapas_id
  returning * into v_vinculo;

  if not found then
    if exists (
      select 1 from private.vinculos_institucionais v where v.event_id = p_event_id
    ) then
      raise exception using
        errcode = 'PT409',
        message = 'confirmar_incorporacao_destino: vínculo alterado durante a conferência';
    end if;
    raise exception using
      errcode = '23503',
      message = 'confirmar_incorporacao_destino: evento sem vínculo registrado';
  end if;

  return to_jsonb(v_vinculo);
end;
$$;

revoke all on function public.confirmar_incorporacao_destino(integer, text, text, text, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.confirmar_incorporacao_destino(integer, text, text, text, boolean)
to service_role;

-- 3) Gate de versão (U3.1/U4.3): curar_evento registra `decidedVersion` junto
-- ao autor/instante em curation_error (coluna nunca tocada pela recoleta). Se
-- uma recoleta incrementar `events.version` depois da aprovação, exportação e
-- registro de incorporação bloqueiam até a versão nova ser revisada.
create or replace function public.curar_evento(
  p_event_id integer,
  p_version integer,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_curador integer;
  v_status text := btrim(p_status);
  v_evento public.events;
begin
  v_curador := public.current_curator();
  if v_curador is null then
    raise exception using
      errcode = '42501',
      message = 'curar_evento: operador sem vínculo de curador ativo';
  end if;

  if p_event_id is null or p_version is null then
    raise exception using
      errcode = '22023',
      message = 'curar_evento: evento e version são obrigatórios';
  end if;

  if v_status is null or v_status not in ('approved', 'rejected') then
    raise exception using
      errcode = '22023',
      message = 'curar_evento: status deve ser approved ou rejected';
  end if;

  select e.* into v_evento
  from public.events e
  where e.id = p_event_id
  for no key update;

  if not found then
    raise exception using
      errcode = '23503',
      message = 'curar_evento: evento coletado não encontrado';
  end if;

  if v_evento.version <> p_version then
    raise exception using
      errcode = '23505',
      message = 'curar_evento: version divergente, recarregue o evento';
  end if;

  update public.events e
  set
    curation_status = v_status,
    curation_at = now(),
    curation_error = jsonb_build_object(
      'decidedBy', v_curador,
      'decidedAt', now(),
      'decidedVersion', v_evento.version
    )
  where e.id = p_event_id
  returning * into v_evento;

  return to_jsonb(v_evento);
end;
$$;

create or replace function public.registrar_incorporacao(
  p_event_id integer,
  p_instancia text,
  p_base text,
  p_mapas_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_curador integer;
  v_instancia text;
  v_base text;
  v_mapas_id text;
  v_curadoria text;
  v_version integer;
  v_curation_error jsonb;
  v_vinculo private.vinculos_institucionais;
begin
  v_curador := public.current_curator();
  if v_curador is null then
    raise exception using
      errcode = '42501',
      message = 'registrar_incorporacao: operador sem vínculo de curador ativo';
  end if;

  v_instancia := btrim(p_instancia);
  v_base := btrim(p_base);
  v_mapas_id := btrim(p_mapas_id);

  if p_event_id is null
    or coalesce(v_instancia, '') = ''
    or coalesce(v_base, '') = ''
    or coalesce(v_mapas_id, '') = ''
  then
    raise exception using
      errcode = '22023',
      message = 'registrar_incorporacao: evento, instância, base e ID no Mapas são obrigatórios';
  end if;

  select e.curation_status, e.version, e.curation_error
  into v_curadoria, v_version, v_curation_error
  from public.events e
  where e.id = p_event_id
  for no key update;

  if not found then
    raise exception using
      errcode = '23503',
      message = 'registrar_incorporacao: evento coletado não encontrado';
  end if;

  if v_curadoria <> 'approved' then
    raise exception using
      errcode = '23514',
      message = 'registrar_incorporacao: evento não aprovado na curadoria';
  end if;

  if (v_curation_error ->> 'decidedVersion') is not null
    and (v_curation_error ->> 'decidedVersion')::integer <> v_version
  then
    raise exception using
      errcode = '23505',
      message = 'registrar_incorporacao: evento alterado após aprovação; aprove a versão atual';
  end if;

  select v.*
  into v_vinculo
  from private.vinculos_institucionais v
  where v.event_id = p_event_id
  for update;

  if not found then
    insert into private.vinculos_institucionais
      (event_id, instancia, base, mapas_id, registrado_por)
    values (p_event_id, v_instancia, v_base, v_mapas_id, v_curador)
    returning * into v_vinculo;
  elsif v_vinculo.estado = 'divergente'
    or (v_vinculo.instancia, v_vinculo.base, v_vinculo.mapas_id)
      is distinct from (v_instancia, v_base, v_mapas_id)
  then
    if v_vinculo.estado = 'confirmado' then
      raise exception using
        errcode = '23505',
        message = 'registrar_incorporacao: vínculo já confirmado não pode ser alterado';
    end if;

    update private.vinculos_institucionais v
    set
      instancia = v_instancia,
      base = v_base,
      mapas_id = v_mapas_id,
      estado = 'registrado',
      registrado_por = v_curador,
      registrado_em = now(),
      verificado_em = null
    where v.id = v_vinculo.id
    returning * into v_vinculo;
  end if;

  return to_jsonb(v_vinculo);
end;
$$;

-- 4) Recibo de idempotência para lotes de exportação CSV.
alter table private.recibos_idempotencia
  add column export_id integer references public.exports (id) on delete set null;

-- Helpers privados de renderização CSV (`mapas-eventos-v1`, 29 colunas, `;`,
-- BOM UTF-8, CRLF), equivalentes a `packages/compat-csv/src/index.ts`.
create function private.csv_limpar_texto(p_texto text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_txt text;
begin
  if p_texto is null or p_texto = '' then
    return '';
  end if;
  v_txt := regexp_replace(p_texto, '<[^>]*>', ' ', 'g');
  -- `&amp;` por último preserva passagem única (ex.: `&amp;lt;` → `&lt;`).
  v_txt := replace(v_txt, '&lt;', '<');
  v_txt := replace(v_txt, '&gt;', '>');
  v_txt := replace(v_txt, '&quot;', '"');
  v_txt := replace(v_txt, '&#39;', '''');
  v_txt := replace(v_txt, '&apos;', '''');
  v_txt := replace(v_txt, '&nbsp;', ' ');
  v_txt := replace(v_txt, '&amp;', '&');
  return btrim(regexp_replace(v_txt, '[[:space:]]+', ' ', 'g'));
end;
$$;

create function private.csv_celula_segura(p_texto text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_txt text := coalesce(p_texto, '');
begin
  if v_txt ~ '^[[:space:][:cntrl:]]*[=+\-@]' then
    return '''' || v_txt;
  end if;
  return v_txt;
end;
$$;

create function private.csv_escapar(p_valor text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_txt text := coalesce(p_valor, '');
begin
  if v_txt ~ E'[;"\r\n]' then
    return '"' || replace(v_txt, '"', '""') || '"';
  end if;
  return v_txt;
end;
$$;

revoke all on function private.csv_limpar_texto(text) from public, anon, authenticated, service_role;
revoke all on function private.csv_celula_segura(text) from public, anon, authenticated, service_role;
revoke all on function private.csv_escapar(text) from public, anon, authenticated, service_role;

-- 5) Geração transacional e idempotente do CSV de 29 colunas (U4.2/U4.3).
-- Em uma única transação: trava os aprovados não exportados cuja versão ainda
-- corresponde à revisão aprovada, resolve o espaço aceito (ou venue_name),
-- gera o CSV com BOM/CRLF/SHA-256, grava exports + export_items e marca
-- export_status = 'exported'. Sem Edge Function extra.
create function public.gerar_exportacao_mapas(
  p_run_key uuid,
  p_fuso text default 'America/Fortaleza'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_origem constant text := 'gerar_exportacao_mapas';
  c_schema constant text := 'mapas-eventos-v1';
  c_cabecalho constant text :=
    'Validação;Status;Nome (até 110 caracteres);Nome do Artista;Descrição curta (até 900 caracteres);Qtd. Caracteres;Frequencia;Data inicial;Data final;Seg;Ter;Qua;Qui;Sex;Sáb;Dom;Hora inicial;Hora Final;Espaço;Projeto;Organizador;Área;Classificação indicativa;Público;Acessibilidade;Acesso;Link para ingresso / inscrição;Link para imagem de Divulgação;Observações';
  v_curador integer;
  v_email text;
  v_fuso text := coalesce(nullif(btrim(p_fuso), ''), 'America/Fortaleza');
  v_recibo private.recibos_idempotencia;
  v_export public.exports;
  v_ev record;
  v_espaco_aceito text;
  v_espaco_nome text;
  v_espaco_origem text;
  v_nome text;
  v_desc text;
  v_csv text := U&'\FEFF' || c_cabecalho || E'\r\n';
  v_contagem integer := 0;
  v_bytes bytea;
  v_checksum text;
  v_base64 text;
  v_ids integer[] := '{}';
  v_itens jsonb := '[]'::jsonb;
begin
  v_curador := public.current_curator();
  if v_curador is null then
    raise exception using
      errcode = '42501',
      message = 'gerar_exportacao_mapas: operador sem vínculo de curador ativo';
  end if;

  if p_run_key is null then
    raise exception using
      errcode = '22023',
      message = 'gerar_exportacao_mapas: run key é obrigatório';
  end if;

  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_fuso) then
    raise exception using
      errcode = '22023',
      message = 'gerar_exportacao_mapas: fuso IANA inválido';
  end if;

  insert into private.recibos_idempotencia (chave, origem)
  values (p_run_key, c_origem)
  on conflict (chave) do nothing;

  if not found then
    select * into v_recibo
    from private.recibos_idempotencia r
    where r.chave = p_run_key;

    if v_recibo.origem <> c_origem then
      raise exception using
        errcode = '23505',
        message = 'gerar_exportacao_mapas: run key já usado por outra operação';
    end if;

    select * into v_export from public.exports ex where ex.id = v_recibo.export_id;
    if v_export.id is null then
      raise exception using
        errcode = 'P0002',
        message = 'gerar_exportacao_mapas: recibo sem exportação gravada';
    end if;

    return jsonb_build_object(
      'export_id', v_export.id,
      'row_count', v_export.row_count,
      'checksum_sha256', v_export.checksum_sha256,
      'schema_version', v_export.schema_version
    );
  end if;

  select u.email into v_email from public.users u where u.id = v_curador;

  for v_ev in
    select e.*
    from public.events e
    where e.curation_status = 'approved'
      and e.export_status = 'not_exported'
      and (
        e.curation_error ->> 'decidedVersion' is null
        or (e.curation_error ->> 'decidedVersion')::integer = e.version
      )
    order by e.id
    for update
  loop
    select s.source_name into v_espaco_aceito
    from public.event_space_candidates c
    join public.spaces s on s.id = c.space_id
    where c.event_id = v_ev.id
      and c.curator_decision = 'accepted'
      and s.source_name is not null
      and s.source_name <> ''
    order by c.rank asc, c.id asc
    limit 1;

    if v_espaco_aceito is not null then
      v_espaco_nome := v_espaco_aceito;
      v_espaco_origem := 'accepted';
    elsif v_ev.venue_name is not null and v_ev.venue_name <> '' then
      v_espaco_nome := v_ev.venue_name;
      v_espaco_origem := 'venue_name';
    else
      v_espaco_nome := '';
      v_espaco_origem := 'empty';
    end if;

    v_nome := left(private.csv_celula_segura(private.csv_limpar_texto(v_ev.title)), 110);
    v_desc := left(private.csv_celula_segura(private.csv_limpar_texto(v_ev.description)), 900);

    v_csv := v_csv || array_to_string(array[
      '',
      '',
      private.csv_escapar(v_nome),
      '',
      private.csv_escapar(v_desc),
      char_length(v_desc)::text,
      '',
      coalesce(to_char(v_ev.starts_at at time zone v_fuso, 'DD/MM/YYYY'), ''),
      coalesce(to_char(coalesce(v_ev.ends_at, v_ev.starts_at) at time zone v_fuso, 'DD/MM/YYYY'), ''),
      '', '', '', '', '', '', '',
      coalesce(to_char(v_ev.starts_at at time zone v_fuso, 'HH24:MI'), ''),
      coalesce(to_char(v_ev.ends_at at time zone v_fuso, 'HH24:MI'), ''),
      private.csv_escapar(private.csv_celula_segura(v_espaco_nome)),
      '', '', '', '', '', '',
      case when v_ev.is_free then 'Gratuito' else '' end,
      private.csv_escapar(private.csv_celula_segura(v_ev.source_url)),
      private.csv_escapar(private.csv_celula_segura(v_ev.avatar_url)),
      ''
    ], ';') || E'\r\n';

    v_contagem := v_contagem + 1;
    v_ids := v_ids || v_ev.id;
    v_itens := v_itens || jsonb_build_object(
      'event_id', v_ev.id,
      'version', v_ev.version,
      'spaceSource', v_espaco_origem
    );
  end loop;

  if v_contagem = 0 then
    raise exception using
      errcode = 'P0002',
      message = 'gerar_exportacao_mapas: nenhum evento elegível para exportação';
  end if;

  v_bytes := convert_to(v_csv, 'UTF8');
  v_checksum := encode(sha256(v_bytes), 'hex');
  v_base64 := replace(encode(v_bytes, 'base64'), E'\n', '');

  insert into public.exports (
    csv_content_base64, checksum_sha256, schema_version, row_count, created_by, status
  )
  values (
    v_base64, v_checksum, c_schema, v_contagem, coalesce(v_email, 'curador:' || v_curador::text), 'completed'
  )
  returning * into v_export;

  insert into public.export_items (export_id, event_id, result)
  select
    v_export.id,
    (item ->> 'event_id')::integer,
    jsonb_build_object(
      'status', 'included',
      'spaceSource', item ->> 'spaceSource',
      'exportedVersion', (item ->> 'version')::integer
    )
  from jsonb_array_elements(v_itens) as item;

  update public.events e
  set
    export_status = 'exported',
    export_at = now(),
    export_error = jsonb_build_object('exportId', v_export.id, 'exportedVersion', e.version)
  where e.id = any(v_ids);

  update private.recibos_idempotencia r
  set export_id = v_export.id
  where r.chave = p_run_key;

  return jsonb_build_object(
    'export_id', v_export.id,
    'row_count', v_export.row_count,
    'checksum_sha256', v_export.checksum_sha256,
    'schema_version', v_export.schema_version
  );
end;
$$;

revoke all on function public.gerar_exportacao_mapas(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function public.gerar_exportacao_mapas(uuid, text)
to authenticated;

-- 6) Download autenticado dos bytes imutáveis armazenados em public.exports.
-- Mantém csv_content_base64 fora do GRANT SELECT de coluna da tabela (U1.2).
create function public.baixar_exportacao_csv(p_export_id integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_export public.exports;
begin
  if public.current_curator() is null then
    raise exception using
      errcode = '42501',
      message = 'baixar_exportacao_csv: operador sem vínculo de curador ativo';
  end if;

  if p_export_id is null then
    raise exception using
      errcode = '22023',
      message = 'baixar_exportacao_csv: export_id é obrigatório';
  end if;

  select * into v_export from public.exports ex where ex.id = p_export_id;
  if v_export.id is null or v_export.csv_content_base64 is null then
    raise exception using
      errcode = 'P0002',
      message = 'baixar_exportacao_csv: exportação não encontrada';
  end if;

  return jsonb_build_object(
    'id', v_export.id,
    'schema_version', v_export.schema_version,
    'checksum_sha256', v_export.checksum_sha256,
    'row_count', v_export.row_count,
    'csv_content_base64', v_export.csv_content_base64
  );
end;
$$;

revoke all on function public.baixar_exportacao_csv(integer)
from public, anon, authenticated, service_role;
grant execute on function public.baixar_exportacao_csv(integer)
to authenticated;
