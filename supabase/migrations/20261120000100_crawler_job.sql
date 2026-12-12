-- C1.3 do plano de crawlers (docs/plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md
-- §6.3) — concessão de execução e finalização, para coleta em rede (C1.2).
-- Decisão de escopo de 2026-11-20: piloto cobre Fortaleza, fuso
-- America/Fortaleza (horário de Brasília) e qualquer categoria; o filtro
-- por categoria é do painel, não do crawler — por isso não há parâmetro de
-- recorte/categoria aqui, só a fonte.
--
-- Contrato:
--   public.conceder_execucao_coleta(p_source_slug text, p_lease_segundos int)
--     returns jsonb {job_run_id, lock_key, expira_em} — só service_role.
--   public.registrar_coleta_com_lease(p_job_run_id int, p_lock_key uuid,
--       p_run_key uuid, p_eventos jsonb)
--     returns jsonb (resultado de registrar_coleta_minima) — só service_role.
--   public.finalizar_execucao_coleta(p_job_run_id int, p_lock_key uuid,
--       p_status text, p_counters jsonb, p_error jsonb)
--     returns jsonb {job_run_id, status, counters} — só service_role.
--   public.resumo_cobertura_fontes()
--     returns table (...) — só authenticated (security invoker, respeita RLS).
--
-- A concessão reserva, com lease, o direito de coletar por fonte; a gravação
-- em rede passa por `registrar_coleta_com_lease`, que verifica a lease sob o
-- mesmo `pg_advisory_xact_lock` antes de delegar a `registrar_coleta_minima`
-- (S0 intacto) e marca o job_run filho com `crawl_job_run_id` para não contar
-- duas vezes na cobertura. Duas fontes não se bloqueiam entre si.
--
-- job_runs.lock_key guarda o token da concessão; job_runs.details guarda
-- `expira_em`/`lease_segundos` (job_type = 'crawl'), sem reaproveitar o
-- `details` de job_type = 'collect' (chaves diferentes, mesma coluna).

create function public.conceder_execucao_coleta(
  p_source_slug text,
  p_lease_segundos integer default 1080
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_origem constant text := 'conceder_execucao_coleta';
  c_job_type constant text := 'crawl';
  v_slug text := btrim(p_source_slug);
  v_fonte public.sources;
  v_ativo public.job_runs;
  v_job public.job_runs;
  v_lock_key uuid := gen_random_uuid();
  v_agora timestamptz;
  v_expira timestamptz;
begin
  if v_slug is null or v_slug = '' then
    raise exception using
      errcode = '22023',
      message = 'conceder_execucao_coleta: fonte é obrigatória';
  end if;
  if p_lease_segundos is null or p_lease_segundos < 60 or p_lease_segundos > 3600 then
    raise exception using
      errcode = '22023',
      message = 'conceder_execucao_coleta: lease deve ser entre 60 e 3600 segundos';
  end if;

  select * into v_fonte from public.sources s where s.slug = v_slug;
  if v_fonte.id is null then
    raise exception using
      errcode = '22023',
      message = 'conceder_execucao_coleta: fonte desconhecida';
  end if;
  if not v_fonte.is_active then
    raise exception using
      errcode = '55000',
      message = 'conceder_execucao_coleta: fonte inativa';
  end if;

  -- Serializa concessões concorrentes só para esta fonte; outra fonte segue
  -- liberada. O lock é da transação da RPC, nunca retido durante a rede
  -- (a concessão não navega; só reserva o direito de rastrear a coleta).
  perform pg_advisory_xact_lock(hashtext('crawler_lease:' || v_fonte.id::text));
  v_agora := clock_timestamp();

  select * into v_ativo
  from public.job_runs j
  where j.source_id = v_fonte.id
    and j.job_type = c_job_type
    and j.status = 'running'
    and (j.details ->> 'expira_em')::timestamptz > v_agora
  order by j.started_at desc
  limit 1;

  if v_ativo.id is not null then
    raise exception using
      errcode = '55P03',
      message = format(
        'conceder_execucao_coleta: já existe concessão ativa (job_run %s, expira %s)',
        v_ativo.id, v_ativo.details ->> 'expira_em'
      );
  end if;

  -- Concessão anterior sem finalização e já expirada: fecha como falha,
  -- preservando counters/erro já gravados, sem apagar nada do lote que a
  -- RPC de coleta já possa ter escrito via registrar_coleta_minima.
  update public.job_runs j
  set status = 'failed', finished_at = v_agora,
      error = coalesce(j.error, jsonb_build_object('motivo', 'lease_expirada_sem_finalizacao'))
  where j.source_id = v_fonte.id
    and j.job_type = c_job_type
    and j.status = 'running'
    and (j.details ->> 'expira_em')::timestamptz <= v_agora;

  v_expira := v_agora + make_interval(secs => p_lease_segundos);

  insert into public.job_runs (job_type, source_id, status, owner, lock_key, details)
  values (
    c_job_type, v_fonte.id, 'running', c_origem, v_lock_key::text,
    jsonb_build_object('expira_em', v_expira, 'lease_segundos', p_lease_segundos)
  )
  returning * into v_job;

  return jsonb_build_object(
    'job_run_id', v_job.id,
    'lock_key', v_lock_key,
    'expira_em', v_expira
  );
end;
$$;

revoke all on function public.conceder_execucao_coleta(text, integer)
from public, anon, authenticated, service_role;
grant execute on function public.conceder_execucao_coleta(text, integer)
to service_role;

create function public.finalizar_execucao_coleta(
  p_job_run_id integer,
  p_lock_key uuid,
  p_status text,
  p_counters jsonb default '{}'::jsonb,
  p_error jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_id integer;
  v_job public.job_runs;
begin
  if p_status not in ('succeeded', 'partial', 'failed', 'skipped') then
    raise exception using
      errcode = '22023',
      message = 'finalizar_execucao_coleta: status inválido';
  end if;
  if p_job_run_id is null or p_lock_key is null then
    raise exception using
      errcode = '22023',
      message = 'finalizar_execucao_coleta: job_run_id e lock_key são obrigatórios';
  end if;

  -- Mesma ordem de lock de conceder_execucao_coleta para serializar
  -- finalização concorrente ou expiração de lease sem deadlock.
  select j.source_id into v_source_id from public.job_runs j where j.id = p_job_run_id;
  if v_source_id is not null then
    perform pg_advisory_xact_lock(hashtext('crawler_lease:' || v_source_id::text));
  end if;

  select * into v_job from public.job_runs j where j.id = p_job_run_id for update;
  if v_job.id is null or v_job.job_type <> 'crawl' then
    raise exception using
      errcode = 'P0002',
      message = 'finalizar_execucao_coleta: concessão não encontrada';
  end if;
  if v_job.lock_key is distinct from p_lock_key::text then
    raise exception using
      errcode = '42501',
      message = 'finalizar_execucao_coleta: lock_key não corresponde à concessão';
  end if;

  -- Replay idempotente: já finalizada pelo próprio worker, devolve o mesmo
  -- resultado sem reescrever. Se foi encerrada por expiração de lease, segue
  -- sendo erro 55P03 para o worker atrasado não sair como sucesso.
  if v_job.status <> 'running' then
    if v_job.error ->> 'motivo' = 'lease_expirada_sem_finalizacao' then
      raise exception using
        errcode = '55P03',
        message = 'finalizar_execucao_coleta: concessão expirada; outra pode já estar em curso';
    end if;
    return jsonb_build_object(
      'job_run_id', v_job.id, 'status', v_job.status, 'counters', v_job.counters
    );
  end if;

  if (v_job.details ->> 'expira_em')::timestamptz <= clock_timestamp() then
    raise exception using
      errcode = '55P03',
      message = 'finalizar_execucao_coleta: concessão expirada; outra pode já estar em curso';
  end if;

  update public.job_runs j
  set status = p_status, finished_at = now(),
      counters = coalesce(p_counters, '{}'::jsonb), error = p_error
  where j.id = p_job_run_id and j.status = 'running'
  returning * into v_job;

  return jsonb_build_object(
    'job_run_id', v_job.id, 'status', v_job.status, 'counters', v_job.counters
  );
end;
$$;

revoke all on function public.finalizar_execucao_coleta(integer, uuid, text, jsonb, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.finalizar_execucao_coleta(integer, uuid, text, jsonb, jsonb)
to service_role;

create function public.registrar_coleta_com_lease(
  p_job_run_id integer,
  p_lock_key uuid,
  p_run_key uuid,
  p_eventos jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_id integer;
  v_job public.job_runs;
  v_fonte public.sources;
  v_resultado jsonb;
begin
  if p_job_run_id is null or p_lock_key is null then
    raise exception using
      errcode = '22023',
      message = 'registrar_coleta_com_lease: job_run_id e lock_key são obrigatórios';
  end if;

  select j.source_id into v_source_id from public.job_runs j where j.id = p_job_run_id;
  if v_source_id is not null then
    perform pg_advisory_xact_lock(hashtext('crawler_lease:' || v_source_id::text));
  end if;

  select * into v_job from public.job_runs j where j.id = p_job_run_id for update;
  if v_job.id is null or v_job.job_type <> 'crawl' then
    raise exception using
      errcode = 'P0002',
      message = 'registrar_coleta_com_lease: concessão não encontrada';
  end if;
  if v_job.lock_key is distinct from p_lock_key::text then
    raise exception using
      errcode = '42501',
      message = 'registrar_coleta_com_lease: lock_key não corresponde à concessão';
  end if;
  if v_job.status <> 'running'
     or (v_job.details ->> 'expira_em')::timestamptz <= clock_timestamp() then
    raise exception using
      errcode = '55P03',
      message = 'registrar_coleta_com_lease: concessão expirada ou encerrada; gravação recusada';
  end if;

  select * into v_fonte from public.sources s where s.id = v_job.source_id;
  if v_fonte.id is null or not v_fonte.is_active then
    raise exception using
      errcode = '55000',
      message = 'registrar_coleta_com_lease: fonte inativa';
  end if;

  v_resultado := public.registrar_coleta_minima(p_run_key, v_fonte.slug, p_eventos);

  -- Vincula o job_run de escrita ao crawl pai para não duplicar contagens na cobertura.
  update public.job_runs j
  set details = jsonb_set(j.details, '{crawl_job_run_id}', to_jsonb(p_job_run_id))
  where j.id = (v_resultado ->> 'job_run_id')::integer;

  return v_resultado;
end;
$$;

revoke all on function public.registrar_coleta_com_lease(integer, uuid, uuid, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.registrar_coleta_com_lease(integer, uuid, uuid, jsonb)
to service_role;

-- Agregação por fonte no banco para o painel de cobertura: evita truncar em N
-- linhas recentes, exclui o job_run filho de escrita de um crawl e preserva o
-- último erro mesmo depois de um sucesso mais recente. security invoker mantém
-- a RLS existente (ler_curador em job_runs/sources).
create function public.resumo_cobertura_fontes()
returns table (
  slug text,
  nome text,
  running bigint,
  succeeded bigint,
  partial bigint,
  failed bigint,
  skipped bigint,
  ultima_execucao timestamptz,
  ultimo_erro_em timestamptz,
  ultimo_erro_detalhe jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  with validas as (
    select
      j.id,
      s.slug,
      coalesce(s.name, 'Sem fonte') as nome,
      j.status,
      j.started_at,
      j.error
    from public.job_runs j
    left join public.sources s on s.id = j.source_id
    where j.details ->> 'crawl_job_run_id' is null
  ),
  erros as (
    select distinct on (v.slug)
      v.slug,
      v.started_at as ultimo_erro_em,
      v.error as ultimo_erro_detalhe
    from validas v
    where v.status in ('failed', 'partial')
      and v.error is not null
    order by v.slug, v.started_at desc, v.id desc
  )
  select
    v.slug,
    max(v.nome) as nome,
    count(*) filter (where v.status = 'running') as running,
    count(*) filter (where v.status = 'succeeded') as succeeded,
    count(*) filter (where v.status = 'partial') as partial,
    count(*) filter (where v.status = 'failed') as failed,
    count(*) filter (where v.status = 'skipped') as skipped,
    max(v.started_at) as ultima_execucao,
    e.ultimo_erro_em,
    e.ultimo_erro_detalhe
  from validas v
  left join erros e on e.slug is not distinct from v.slug
  group by v.slug, e.ultimo_erro_em, e.ultimo_erro_detalhe
  order by max(v.started_at) desc;
$$;

revoke all on function public.resumo_cobertura_fontes()
from public, anon, authenticated, service_role;
grant execute on function public.resumo_cobertura_fontes()
to authenticated;
