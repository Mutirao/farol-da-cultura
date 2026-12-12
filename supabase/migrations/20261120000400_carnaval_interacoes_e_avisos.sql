-- Carnaval 2027 (Eixos 1 e 2 + Frente Transversal T1) — decisões D1–D4:
-- * Sem login obrigatório e sem PII (LGPD): avaliações, buscas sem resultado e
--   métricas de uso (QR, convite, rota) são gravadas de forma anônima e já
--   agregadas no schema `private`.
-- * Sem overhead de camada manual paralela (D2): nenhuma função aqui altera
--   `public.eventos`/`eventos_datas`/`espacos` (Mapas Culturais segue sendo a
--   referência oficial da agenda). `public.avisos_publicos` é uma camada enxuta
--   de comunicados oficiais exibida na área de avisos universal (Android/iOS/web).

-- ============ 1. Área de avisos oficial (E1.5) ============
create table public.avisos_publicos (
  id bigint generated always as identity primary key,
  evento_id bigint references public.eventos (id) on delete set null,
  polo text check (polo is null or char_length(btrim(polo)) between 1 and 80),
  tipo text not null default 'geral'
    check (tipo in ('geral', 'alteracao', 'cancelamento', 'transporte')),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 140),
  mensagem text not null check (char_length(btrim(mensagem)) between 3 and 600),
  ativo boolean not null default true,
  publicado_por integer not null references public.users (id),
  publicado_em timestamptz not null default now(),
  expira_em timestamptz
);

revoke all on public.avisos_publicos
from public, anon, authenticated, service_role;
grant select on public.avisos_publicos
to anon, authenticated, service_role;

alter table public.avisos_publicos enable row level security;

create policy ler_avisos_ativos_anon on public.avisos_publicos
  for select to anon
  using (ativo = true and (expira_em is null or expira_em > now()));

create policy ler_avisos_autenticado on public.avisos_publicos
  for select to authenticated
  using (
    (ativo = true and (expira_em is null or expira_em > now()))
    or public.current_curator() is not null
  );

create function public.publicar_aviso_publico(
  p_titulo text,
  p_mensagem text,
  p_tipo text default 'geral',
  p_polo text default null,
  p_evento_id bigint default null,
  p_expira_em timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_curador integer;
  v_titulo text := btrim(p_titulo);
  v_mensagem text := btrim(p_mensagem);
  v_tipo text := coalesce(nullif(btrim(p_tipo), ''), 'geral');
  v_polo text := nullif(btrim(p_polo), '');
  v_aviso public.avisos_publicos;
begin
  v_curador := public.current_curator();
  if v_curador is null then
    raise exception using
      errcode = '42501',
      message = 'publicar_aviso_publico: operador sem vínculo de curador ativo';
  end if;

  if v_titulo is null or char_length(v_titulo) not between 3 and 140
    or v_mensagem is null or char_length(v_mensagem) not between 3 and 600
  then
    raise exception using
      errcode = '22023',
      message = 'publicar_aviso_publico: título (3–140) e mensagem (3–600) são obrigatórios';
  end if;

  if v_tipo not in ('geral', 'alteracao', 'cancelamento', 'transporte') then
    raise exception using
      errcode = '22023',
      message = 'publicar_aviso_publico: tipo inválido';
  end if;

  if v_polo is not null and char_length(v_polo) > 80 then
    raise exception using
      errcode = '22023',
      message = 'publicar_aviso_publico: polo excede 80 caracteres';
  end if;

  if p_evento_id is not null and not exists (
    select 1 from public.eventos e where e.id = p_evento_id
  ) then
    raise exception using
      errcode = '23503',
      message = 'publicar_aviso_publico: evento não encontrado na agenda';
  end if;

  insert into public.avisos_publicos (
    evento_id, polo, tipo, titulo, mensagem, publicado_por, expira_em
  ) values (
    p_evento_id, v_polo, v_tipo, v_titulo, v_mensagem, v_curador, p_expira_em
  )
  returning * into v_aviso;

  return to_jsonb(v_aviso);
end;
$$;

revoke all on function public.publicar_aviso_publico(text, text, text, text, bigint, timestamptz)
from public, anon, authenticated, service_role;
grant execute on function public.publicar_aviso_publico(text, text, text, text, bigint, timestamptz)
to authenticated;

create function public.encerrar_aviso_publico(p_aviso_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aviso public.avisos_publicos;
begin
  if public.current_curator() is null then
    raise exception using
      errcode = '42501',
      message = 'encerrar_aviso_publico: operador sem vínculo de curador ativo';
  end if;

  if p_aviso_id is null then
    raise exception using
      errcode = '22023',
      message = 'encerrar_aviso_publico: aviso_id é obrigatório';
  end if;

  update public.avisos_publicos a
  set ativo = false
  where a.id = p_aviso_id
  returning * into v_aviso;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'encerrar_aviso_publico: aviso não encontrado';
  end if;

  return to_jsonb(v_aviso);
end;
$$;

revoke all on function public.encerrar_aviso_publico(bigint)
from public, anon, authenticated, service_role;
grant execute on function public.encerrar_aviso_publico(bigint)
to authenticated;

-- ============ 2. Avaliações anônimas pós-início (E2.3, LGPD) ============
create table private.avaliacoes_eventos (
  id bigint generated always as identity primary key,
  evento_id bigint not null references public.eventos (id) on delete cascade,
  nota smallint not null check (nota between 1 and 5),
  tema text check (
    tema is null
    or tema in ('programacao', 'acesso_transporte', 'seguranca', 'informacao', 'estrutura')
  ),
  consentimento boolean not null check (consentimento = true),
  criado_em timestamptz not null default now()
);

revoke all on private.avaliacoes_eventos
from public, anon, authenticated, service_role;
alter table private.avaliacoes_eventos enable row level security;

create function public.registrar_avaliacao_evento(
  p_evento_id bigint,
  p_nota smallint,
  p_tema text default null,
  p_consentimento boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tema text := nullif(btrim(p_tema), '');
  v_id bigint;
begin
  if p_consentimento is distinct from true then
    raise exception using
      errcode = '22023',
      message = 'registrar_avaliacao_evento: consentimento é obrigatório';
  end if;

  if p_evento_id is null or p_nota is null or p_nota not between 1 and 5 then
    raise exception using
      errcode = '22023',
      message = 'registrar_avaliacao_evento: evento e nota (1 a 5) são obrigatórios';
  end if;

  if v_tema is not null
    and v_tema not in ('programacao', 'acesso_transporte', 'seguranca', 'informacao', 'estrutura')
  then
    raise exception using
      errcode = '22023',
      message = 'registrar_avaliacao_evento: tema inválido';
  end if;

  if not exists (
    select 1 from public.eventos e where e.id = p_evento_id and e.publicado = true
  ) then
    raise exception using
      errcode = '23503',
      message = 'registrar_avaliacao_evento: evento público não encontrado';
  end if;

  -- Corrige o achado heurístico #7: não aceita avaliação antes do início real.
  if not exists (
    select 1 from public.eventos_datas d
    where d.evento_id = p_evento_id and d.inicio <= now()
  ) then
    raise exception using
      errcode = '23514',
      message = 'registrar_avaliacao_evento: avaliação disponível apenas após o início do evento';
  end if;

  insert into private.avaliacoes_eventos (evento_id, nota, tema, consentimento)
  values (p_evento_id, p_nota, v_tema, true)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.registrar_avaliacao_evento(bigint, smallint, text, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.registrar_avaliacao_evento(bigint, smallint, text, boolean)
to anon, authenticated;

-- ============ 3. Escuta de buscas sem resultado (E2.5, pré-agregada) ============
create table private.buscas_sem_resultado (
  dia date not null,
  termo_normalizado text not null check (char_length(termo_normalizado) between 3 and 80),
  total integer not null default 1 check (total > 0),
  atualizado_em timestamptz not null default now(),
  primary key (dia, termo_normalizado)
);

revoke all on private.buscas_sem_resultado
from public, anon, authenticated, service_role;
alter table private.buscas_sem_resultado enable row level security;

create function public.registrar_busca_vazia(p_termo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_termo text;
  v_dia date := (now() at time zone 'America/Fortaleza')::date;
begin
  v_termo := left(
    lower(btrim(regexp_replace(coalesce(p_termo, ''), '[[:space:]]+', ' ', 'g'))),
    80
  );
  if char_length(v_termo) < 3 then
    raise exception using
      errcode = '22023',
      message = 'registrar_busca_vazia: informe um termo com ao menos 3 caracteres';
  end if;

  insert into private.buscas_sem_resultado (dia, termo_normalizado, total, atualizado_em)
  values (v_dia, v_termo, 1, now())
  on conflict (dia, termo_normalizado) do update set
    total = private.buscas_sem_resultado.total + 1,
    atualizado_em = now();

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.registrar_busca_vazia(text)
from public, anon, authenticated, service_role;
grant execute on function public.registrar_busca_vazia(text)
to anon, authenticated;

-- ============ 4. Uso agregado sem PII (T1: QR, convite, rota) ============
create table private.uso_agregado (
  dia date not null,
  hora smallint not null check (hora between 0 and 23),
  tipo text not null check (tipo in ('qr', 'convite', 'rota')),
  polo text not null default '' check (char_length(polo) <= 80),
  evento_id bigint not null default 0,
  total integer not null default 1 check (total > 0),
  primary key (dia, hora, tipo, polo, evento_id)
);

revoke all on private.uso_agregado
from public, anon, authenticated, service_role;
alter table private.uso_agregado enable row level security;

create function public.registrar_evento_uso(
  p_tipo text,
  p_evento_id bigint default null,
  p_polo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text := btrim(p_tipo);
  v_polo text := left(coalesce(btrim(p_polo), ''), 80);
  v_evento_id bigint := coalesce(p_evento_id, 0);
  v_local timestamp := now() at time zone 'America/Fortaleza';
begin
  if v_tipo is null or v_tipo not in ('qr', 'convite', 'rota') then
    raise exception using
      errcode = '22023',
      message = 'registrar_evento_uso: tipo deve ser qr, convite ou rota';
  end if;

  if p_evento_id is not null and not exists (
    select 1 from public.eventos e where e.id = p_evento_id and e.publicado = true
  ) then
    raise exception using
      errcode = '23503',
      message = 'registrar_evento_uso: evento público não encontrado';
  end if;

  insert into private.uso_agregado (dia, hora, tipo, polo, evento_id, total)
  values (v_local::date, extract(hour from v_local)::smallint, v_tipo, v_polo, v_evento_id, 1)
  on conflict (dia, hora, tipo, polo, evento_id) do update set
    total = private.uso_agregado.total + 1;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.registrar_evento_uso(text, bigint, text)
from public, anon, authenticated, service_role;
grant execute on function public.registrar_evento_uso(text, bigint, text)
to anon, authenticated;

-- ============ 5. Painel do Carnaval — resumo agregado (T1/T3) ============
create function public.resumo_painel_carnaval(p_dias integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dias integer := coalesce(p_dias, 7);
  v_inicio_dia date;
  v_inicio_ts timestamptz;
  v_uso_por_tipo jsonb;
  v_uso_por_polo jsonb;
  v_uso_por_hora jsonb;
  v_buscas jsonb;
  v_avaliacoes jsonb;
  v_avisos_ativos bigint;
begin
  if public.current_curator() is null then
    raise exception using
      errcode = '42501',
      message = 'resumo_painel_carnaval: operador sem vínculo de curador ativo';
  end if;

  if v_dias < 1 or v_dias > 90 then
    raise exception using
      errcode = '22023',
      message = 'resumo_painel_carnaval: p_dias deve ficar entre 1 e 90';
  end if;

  v_inicio_dia := (now() at time zone 'America/Fortaleza')::date - (v_dias - 1);
  v_inicio_ts := now() - make_interval(days => v_dias);

  select jsonb_build_object(
    'qr', coalesce(sum(u.total) filter (where u.tipo = 'qr'), 0),
    'convite', coalesce(sum(u.total) filter (where u.tipo = 'convite'), 0),
    'rota', coalesce(sum(u.total) filter (where u.tipo = 'rota'), 0)
  )
  into v_uso_por_tipo
  from private.uso_agregado u
  where u.dia >= v_inicio_dia;

  select coalesce(jsonb_agg(row_to_json(p) order by p.total desc, p.polo asc), '[]'::jsonb)
  into v_uso_por_polo
  from (
    select
      coalesce(nullif(u.polo, ''), 'Sem polo') as polo,
      sum(u.total) as total,
      coalesce(sum(u.total) filter (where u.tipo = 'qr'), 0) as qr,
      coalesce(sum(u.total) filter (where u.tipo = 'convite'), 0) as convite,
      coalesce(sum(u.total) filter (where u.tipo = 'rota'), 0) as rota
    from private.uso_agregado u
    where u.dia >= v_inicio_dia
    group by coalesce(nullif(u.polo, ''), 'Sem polo')
  ) as p;

  select coalesce(jsonb_agg(row_to_json(h) order by h.hora asc), '[]'::jsonb)
  into v_uso_por_hora
  from (
    select u.hora, sum(u.total) as total
    from private.uso_agregado u
    where u.dia >= v_inicio_dia
    group by u.hora
  ) as h;

  select coalesce(jsonb_agg(row_to_json(b) order by b.total desc, b.termo asc), '[]'::jsonb)
  into v_buscas
  from (
    select termo_normalizado as termo, sum(total) as total
    from private.buscas_sem_resultado
    where dia >= v_inicio_dia
    group by termo_normalizado
    order by sum(total) desc, termo_normalizado asc
    limit 30
  ) as b;

  select jsonb_build_object(
    'total', count(*),
    'media', round(avg(a.nota)::numeric, 2),
    'por_tema', coalesce(
      (
        select jsonb_agg(row_to_json(tm) order by tm.total desc, tm.tema asc)
        from (
          select coalesce(a2.tema, 'geral') as tema, count(*) as total
          from private.avaliacoes_eventos a2
          where a2.criado_em >= v_inicio_ts
          group by coalesce(a2.tema, 'geral')
        ) as tm
      ),
      '[]'::jsonb
    )
  )
  into v_avaliacoes
  from private.avaliacoes_eventos a
  where a.criado_em >= v_inicio_ts;

  select count(*) into v_avisos_ativos
  from public.avisos_publicos av
  where av.ativo = true and (av.expira_em is null or av.expira_em > now());

  return jsonb_build_object(
    'periodo_dias', v_dias,
    'uso_por_tipo', v_uso_por_tipo,
    'uso_por_polo', v_uso_por_polo,
    'uso_por_hora', v_uso_por_hora,
    'buscas_sem_resultado', v_buscas,
    'avaliacoes', v_avaliacoes,
    'avisos_ativos', v_avisos_ativos
  );
end;
$$;

revoke all on function public.resumo_painel_carnaval(integer)
from public, anon, authenticated, service_role;
grant execute on function public.resumo_painel_carnaval(integer)
to authenticated;
