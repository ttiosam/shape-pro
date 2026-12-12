-- =============================================================================
-- Etapa 8: gamificação e loja
--   * XP (nível, nunca expira) e Shape Coins (resgatáveis, validade e teto
--     mensal) em extratos imutáveis. Saldo = soma do extrato.
--   * Só eventos de constância pontuam (lista fechada). Nenhum resultado
--     corporal, nenhum dado médico. Só clientes pontuam.
--   * Antifraude: limite diário, duplicidade barrada por chave única, treino
--     com duração mínima, revisão e estorno pelo admin, bloqueio de usuário.
--   * Recompensas, resgate com cupom de uso único (QR), painel do atendente e
--     cartão de membro (plano e desconto, sem nenhum dado de saúde).
-- =============================================================================

create schema if not exists loja;
grant usage on schema loja to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Configuração
-- ---------------------------------------------------------------------------

create table engajamento.config_gamificacao (
  id                  smallint primary key default 1 check (id = 1),
  teto_mensal_coins   integer not null default 300 check (teto_mensal_coins between 0 and 100000),
  validade_meses      integer not null default 12 check (validade_meses between 1 and 60),
  meta_semanal        integer not null default 3 check (meta_semanal between 1 and 7),
  duracao_minima_min  integer not null default 15 check (duracao_minima_min between 0 and 180),
  -- [{nome, xp}] em ordem crescente de xp, começando em 0.
  niveis              jsonb not null default '[{"nome":"Iniciante","xp":0},{"nome":"Consistente","xp":1000},{"nome":"Performance","xp":4000},{"nome":"Elite","xp":10000}]',
  custo_coin_centavos numeric(6, 2) not null default 5 check (custo_coin_centavos > 0),
  atualizado_em       timestamptz not null default now(),
  check (jsonb_typeof(niveis) = 'array' and jsonb_array_length(niveis) >= 1)
);
insert into engajamento.config_gamificacao (id) values (1);

create table engajamento.regra_pontos (
  evento         text primary key check (evento in
                   ('treino_concluido', 'semana_meta', 'avaliacao_inicial', 'reavaliacao_no_prazo', 'desafio', 'indicacao')),
  nome           text not null,
  coins          integer not null check (coins between 0 and 10000),
  xp             integer not null check (xp between 0 and 10000),
  limite_diario  integer check (limite_diario > 0),
  conta_no_teto  boolean not null default true,
  ativo          boolean not null default true
);
insert into engajamento.regra_pontos (evento, nome, coins, xp, limite_diario, conta_no_teto) values
  ('treino_concluido', 'Treino concluído', 10, 10, 2, true),
  ('semana_meta', 'Semana com a meta de treinos', 25, 25, 1, true),
  ('avaliacao_inicial', 'Avaliação física inicial concluída', 50, 50, null, true),
  ('reavaliacao_no_prazo', 'Reavaliação feita no prazo', 100, 100, null, true),
  ('desafio', 'Desafio concluído', 50, 50, null, true),
  ('indicacao', 'Indicação que virou assinante', 300, 300, null, false);

alter table engajamento.config_gamificacao enable row level security;
alter table engajamento.regra_pontos enable row level security;
grant select, update on engajamento.config_gamificacao, engajamento.regra_pontos to authenticated;
grant all on engajamento.config_gamificacao, engajamento.regra_pontos to service_role;
create policy config_gam_ler on engajamento.config_gamificacao for select to authenticated using (true);
create policy config_gam_admin on engajamento.config_gamificacao for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());
create policy regra_ler on engajamento.regra_pontos for select to authenticated using (true);
create policy regra_admin on engajamento.regra_pontos for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

-- ---------------------------------------------------------------------------
-- Extratos imutáveis
-- ---------------------------------------------------------------------------

create table engajamento.ledger_coins (
  id                  bigint generated always as identity primary key,
  usuario_id          uuid not null references core.usuario (id) on delete cascade,
  origem              text not null check (origem in ('evento', 'resgate', 'estorno', 'expiracao', 'ajuste')),
  evento              text,
  referencia          text,
  valor               integer not null check (valor <> 0),
  expira_em           timestamptz,
  estorna_id          bigint references engajamento.ledger_coins (id),
  observacao          text,
  criado_por          uuid references core.usuario (id),
  criado_em           timestamptz not null default now(),
  check (valor < 0 or expira_em is not null)
);
create unique index ledger_coins_evento_unico on engajamento.ledger_coins (usuario_id, evento, referencia) where origem = 'evento';
create unique index ledger_coins_estorno_unico on engajamento.ledger_coins (estorna_id) where estorna_id is not null;
create index ledger_coins_usuario on engajamento.ledger_coins (usuario_id, criado_em desc);

create table engajamento.ledger_xp (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null references core.usuario (id) on delete cascade,
  evento      text not null,
  referencia  text not null,
  valor       integer not null check (valor <> 0),
  estorna_id  bigint references engajamento.ledger_xp (id),
  criado_em   timestamptz not null default now()
);
create unique index ledger_xp_evento_unico on engajamento.ledger_xp (usuario_id, evento, referencia) where estorna_id is null;
create index ledger_xp_usuario on engajamento.ledger_xp (usuario_id);

-- Só inserção: correções são lançamentos de estorno.
create or replace function engajamento.ledger_imutavel()
returns trigger
language plpgsql
as $$
begin
  raise exception 'O extrato é imutável: use um lançamento de estorno' using errcode = '42501';
end;
$$;
create trigger ledger_coins_imutavel before update or delete on engajamento.ledger_coins
  for each row execute function engajamento.ledger_imutavel();
create trigger ledger_xp_imutavel before update or delete on engajamento.ledger_xp
  for each row execute function engajamento.ledger_imutavel();

alter table engajamento.ledger_coins enable row level security;
alter table engajamento.ledger_xp enable row level security;
grant select on engajamento.ledger_coins, engajamento.ledger_xp to authenticated;
grant all on engajamento.ledger_coins, engajamento.ledger_xp to service_role;
create policy ledger_coins_ler on engajamento.ledger_coins for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());
create policy ledger_xp_ler on engajamento.ledger_xp for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());

create table engajamento.bloqueio_pontos (
  usuario_id   uuid primary key references core.usuario (id) on delete cascade,
  motivo       text not null,
  bloqueado_por uuid not null references core.usuario (id),
  bloqueado_em timestamptz not null default now()
);
alter table engajamento.bloqueio_pontos enable row level security;
grant all on engajamento.bloqueio_pontos to service_role;
grant select on engajamento.bloqueio_pontos to authenticated;
create policy bloqueio_admin on engajamento.bloqueio_pontos for select to authenticated using (core.eh_admin());

-- Coins vencidos e ainda não lançados como expiração (FIFO: débitos consomem
-- primeiro os créditos mais antigos).
create or replace function engajamento.coins_a_expirar(p_usuario uuid, p_ate timestamptz default now())
returns integer
language sql stable security definer set search_path = ''
as $$
  -- Créditos estornados pelo admin saem dos dois lados da conta.
  select greatest(0,
    coalesce((select sum(c.valor) from engajamento.ledger_coins c where c.usuario_id = p_usuario and c.valor > 0
               and c.expira_em <= p_ate
               and not exists (select 1 from engajamento.ledger_coins e where e.estorna_id = c.id and e.valor < 0)), 0)
    - coalesce((select -sum(d.valor) from engajamento.ledger_coins d where d.usuario_id = p_usuario and d.valor < 0
               and not (d.origem = 'estorno' and d.estorna_id is not null)), 0))::int
$$;
revoke execute on function engajamento.coins_a_expirar(uuid, timestamptz) from public, anon, authenticated;

create or replace function engajamento.saldo_coins(p_usuario uuid default auth.uid())
returns integer
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null or p_usuario = auth.uid() or core.eh_admin() then
    (coalesce((select sum(valor) from engajamento.ledger_coins where usuario_id = p_usuario), 0)
      - engajamento.coins_a_expirar(p_usuario))::int
  end
$$;

create or replace function engajamento.xp_total(p_usuario uuid default auth.uid())
returns integer
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null or p_usuario = auth.uid() or core.eh_admin() then
    coalesce((select sum(valor) from engajamento.ledger_xp where usuario_id = p_usuario), 0)::int
  end
$$;

create or replace function engajamento.nivel(p_xp integer)
returns text
language sql stable security definer set search_path = ''
as $$
  select n ->> 'nome' from engajamento.config_gamificacao c, jsonb_array_elements(c.niveis) n
   where (n ->> 'xp')::int <= p_xp order by (n ->> 'xp')::int desc limit 1
$$;

-- Coins do mês (horário de Brasília) que contam no teto.
create or replace function engajamento.coins_no_teto_mes(p_usuario uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(l.valor), 0)::int
    from engajamento.ledger_coins l join engajamento.regra_pontos r on r.evento = l.evento
   where l.usuario_id = p_usuario and l.origem = 'evento' and r.conta_no_teto
     and date_trunc('month', l.criado_em at time zone 'America/Sao_Paulo') = date_trunc('month', now() at time zone 'America/Sao_Paulo')
$$;
revoke execute on function engajamento.coins_no_teto_mes(uuid) from public, anon, authenticated;

-- Concede pontos de um evento. Devolve os coins concedidos (0 se nada).
create or replace function engajamento.pontuar(
  p_usuario uuid, p_evento text, p_referencia text, p_coins integer default null, p_xp integer default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  r engajamento.regra_pontos;
  c engajamento.config_gamificacao;
  v_coins integer;
  v_xp integer;
  v_nivel_antes text;
  v_nivel_depois text;
begin
  select * into r from engajamento.regra_pontos where evento = p_evento and ativo;
  if not found then
    return 0;
  end if;
  -- Só clientes pontuam (nunca médicos, profissionais ou equipe da loja).
  if (select papel from core.usuario where id = p_usuario) is distinct from 'cliente' then
    return 0;
  end if;
  if exists (select 1 from engajamento.bloqueio_pontos where usuario_id = p_usuario) then
    return 0;
  end if;
  if exists (select 1 from engajamento.ledger_xp where usuario_id = p_usuario and evento = p_evento
               and referencia = p_referencia and estorna_id is null) then
    return 0;
  end if;
  if r.limite_diario is not null and (
       select count(*) from engajamento.ledger_xp
        where usuario_id = p_usuario and evento = p_evento and estorna_id is null
          and (criado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
     ) >= r.limite_diario then
    return 0;
  end if;
  select * into c from engajamento.config_gamificacao where id = 1;
  v_coins := coalesce(p_coins, r.coins);
  v_xp := coalesce(p_xp, r.xp);
  if r.conta_no_teto then
    v_coins := greatest(0, least(v_coins, c.teto_mensal_coins - engajamento.coins_no_teto_mes(p_usuario)));
  end if;

  v_nivel_antes := engajamento.nivel(engajamento.xp_total(p_usuario));
  if v_xp > 0 then
    insert into engajamento.ledger_xp (usuario_id, evento, referencia, valor) values (p_usuario, p_evento, p_referencia, v_xp);
  end if;
  if v_coins > 0 then
    insert into engajamento.ledger_coins (usuario_id, origem, evento, referencia, valor, expira_em)
    values (p_usuario, 'evento', p_evento, p_referencia, v_coins, now() + make_interval(months => c.validade_meses));
  end if;
  v_nivel_depois := engajamento.nivel(engajamento.xp_total(p_usuario));
  if v_nivel_depois is distinct from v_nivel_antes then
    perform engajamento.notificar(p_usuario, 'treino', 'Novo nível: ' || v_nivel_depois, null, '/app/conquistas',
      'nivel:' || p_usuario || ':' || v_nivel_depois);
  end if;
  return v_coins;
end;
$$;
revoke execute on function engajamento.pontuar(uuid, text, text, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Desafios
-- ---------------------------------------------------------------------------

create table engajamento.desafio (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null check (length(trim(titulo)) between 3 and 80),
  descricao   text check (length(descricao) <= 500),
  -- Só constância: N treinos concluídos no período. Nunca resultado corporal.
  meta_treinos integer not null check (meta_treinos between 1 and 100),
  coins       integer not null check (coins between 0 and 1000),
  xp          integer not null check (xp between 0 and 1000),
  inicio      date not null,
  fim         date not null,
  ativo       boolean not null default true,
  criado_por  uuid not null references core.usuario (id),
  criado_em   timestamptz not null default now(),
  check (fim >= inicio)
);
create table engajamento.participacao_desafio (
  desafio_id   uuid not null references engajamento.desafio (id) on delete cascade,
  usuario_id   uuid not null references core.usuario (id) on delete cascade,
  inscrito_em  timestamptz not null default now(),
  concluido_em timestamptz,
  primary key (desafio_id, usuario_id)
);
alter table engajamento.desafio enable row level security;
alter table engajamento.participacao_desafio enable row level security;
grant select, insert, update on engajamento.desafio to authenticated;
grant select on engajamento.participacao_desafio to authenticated;
grant all on engajamento.desafio, engajamento.participacao_desafio to service_role;
create policy desafio_ler on engajamento.desafio for select to authenticated using (ativo or core.eh_admin());
create policy desafio_admin_inserir on engajamento.desafio for insert to authenticated with check (core.eh_admin() and criado_por = auth.uid());
create policy desafio_admin_alterar on engajamento.desafio for update to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy participacao_ler on engajamento.participacao_desafio for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());

create or replace function engajamento.treinos_no_periodo(p_usuario uuid, p_inicio date, p_fim date)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(distinct (x.concluida_em at time zone 'America/Sao_Paulo')::date)::int
    from saude.execucao_treino x
   where x.aluno_id = p_usuario and x.concluida_em is not null
     and (x.concluida_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
     and coalesce(x.duracao_s, 0) >= (select duracao_minima_min * 60 from engajamento.config_gamificacao where id = 1)
$$;
revoke execute on function engajamento.treinos_no_periodo(uuid, date, date) from public, anon, authenticated;

create or replace function engajamento.participar_desafio(p_desafio uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if core.papel_atual() is distinct from 'cliente' then
    raise exception 'Desafios são para clientes' using errcode = '42501';
  end if;
  if not exists (select 1 from engajamento.desafio where id = p_desafio and ativo
                  and current_date <= fim) then
    raise exception 'Desafio encerrado' using errcode = 'P0001';
  end if;
  insert into engajamento.participacao_desafio (desafio_id, usuario_id) values (p_desafio, auth.uid())
  on conflict do nothing;
  perform engajamento.verificar_desafios(auth.uid());
end;
$$;

create or replace function engajamento.verificar_desafios(p_usuario uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d record;
begin
  for d in select ds.* from engajamento.participacao_desafio p join engajamento.desafio ds on ds.id = p.desafio_id
            where p.usuario_id = p_usuario and p.concluido_em is null and ds.ativo loop
    if engajamento.treinos_no_periodo(p_usuario, d.inicio, d.fim) >= d.meta_treinos then
      update engajamento.participacao_desafio set concluido_em = now() where desafio_id = d.id and usuario_id = p_usuario;
      perform engajamento.pontuar(p_usuario, 'desafio', d.id::text, d.coins, d.xp);
      perform engajamento.notificar(p_usuario, 'treino', 'Desafio concluído: ' || d.titulo, null, '/app/conquistas',
        'desafio:' || d.id || ':' || p_usuario);
    end if;
  end loop;
end;
$$;
revoke execute on function engajamento.verificar_desafios(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Indicação
-- ---------------------------------------------------------------------------

create table engajamento.codigo_indicacao (
  usuario_id uuid primary key references core.usuario (id) on delete cascade,
  codigo     text not null unique check (codigo ~ '^[A-Z2-9]{6}$')
);
create table engajamento.indicacao (
  indicado_id     uuid primary key references core.usuario (id) on delete cascade,
  indicador_id    uuid not null references core.usuario (id) on delete cascade,
  criada_em       timestamptz not null default now(),
  recompensada_em timestamptz,
  check (indicado_id <> indicador_id)
);
alter table engajamento.codigo_indicacao enable row level security;
alter table engajamento.indicacao enable row level security;
grant select on engajamento.codigo_indicacao, engajamento.indicacao to authenticated;
grant all on engajamento.codigo_indicacao, engajamento.indicacao to service_role;
create policy codigo_ler on engajamento.codigo_indicacao for select to authenticated using (usuario_id = auth.uid() or core.eh_admin());
create policy indicacao_ler on engajamento.indicacao for select to authenticated
  using (indicador_id = auth.uid() or indicado_id = auth.uid() or core.eh_admin());

-- Código curto sem caracteres ambíguos (0/O, 1/I).
create or replace function engajamento.codigo_aleatorio(p_tamanho integer)
returns text
language sql volatile
as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
    from generate_series(1, p_tamanho)
$$;

create or replace function engajamento.meu_codigo_indicacao()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v text;
begin
  select codigo into v from engajamento.codigo_indicacao where usuario_id = auth.uid();
  if v is not null then
    return v;
  end if;
  if core.papel_atual() is distinct from 'cliente' then
    raise exception 'Indicação é para clientes' using errcode = '42501';
  end if;
  loop
    v := engajamento.codigo_aleatorio(6);
    begin
      insert into engajamento.codigo_indicacao (usuario_id, codigo) values (auth.uid(), v);
      return v;
    exception when unique_violation then
      -- tenta outro
    end;
  end loop;
end;
$$;

-- O novo cliente informa quem o indicou (até 30 dias depois do cadastro e antes de assinar).
create or replace function engajamento.informar_indicacao(p_codigo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_indicador uuid;
begin
  select usuario_id into v_indicador from engajamento.codigo_indicacao where codigo = upper(trim(p_codigo));
  if v_indicador is null or v_indicador = auth.uid() then
    raise exception 'Código de indicação inválido' using errcode = 'P0002';
  end if;
  if (select criado_em from core.usuario where id = auth.uid()) < now() - interval '30 days' then
    raise exception 'O código de indicação vale até 30 dias depois do cadastro' using errcode = 'P0001';
  end if;
  if exists (select 1 from core.assinatura where usuario_id = auth.uid() and periodicidade <> 'avulsa'
              and status in ('ativa', 'expirada', 'cancelada') and inicio < now() - interval '1 minute') then
    raise exception 'A indicação precisa ser informada antes da primeira assinatura' using errcode = 'P0001';
  end if;
  insert into engajamento.indicacao (indicado_id, indicador_id) values (auth.uid(), v_indicador);
exception when unique_violation then
  raise exception 'Você já informou uma indicação' using errcode = '23505';
end;
$$;

-- ---------------------------------------------------------------------------
-- Gatilhos de pontuação
-- ---------------------------------------------------------------------------

-- Treino concluído (1 por dia, com duração mínima), semana com meta e desafios.
create or replace function engajamento.pontuar_treino()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c engajamento.config_gamificacao;
  v_dia date := (new.concluida_em at time zone 'America/Sao_Paulo')::date;
  v_semana_inicio date := date_trunc('week', v_dia)::date;
begin
  select * into c from engajamento.config_gamificacao where id = 1;
  -- Duração mínima; e treinos lançados com data antiga (mais de 3 dias) não
  -- pontuam, para não haver "preenchimento" retroativo.
  if coalesce(new.duracao_s, 0) < c.duracao_minima_min * 60 or new.concluida_em < now() - interval '3 days' then
    return new;
  end if;
  -- Um por dia de treino (chave = dia); o limite diário de lançamentos (2)
  -- cobre a sincronização de um dia anterior feito offline.
  perform engajamento.pontuar(new.aluno_id, 'treino_concluido', v_dia::text);
  if engajamento.treinos_no_periodo(new.aluno_id, v_semana_inicio, v_semana_inicio + 6) >= c.meta_semanal then
    perform engajamento.pontuar(new.aluno_id, 'semana_meta', to_char(v_dia, 'IYYY-"S"IW'));
  end if;
  perform engajamento.verificar_desafios(new.aluno_id);
  return new;
end;
$$;
create trigger pontuar_ao_concluir after update of concluida_em on saude.execucao_treino
  for each row when (old.concluida_em is null and new.concluida_em is not null)
  execute function engajamento.pontuar_treino();

-- Avaliação assinada: a primeira vale "avaliação inicial"; as seguintes, se
-- feitas até 7 dias depois da data prevista, valem "reavaliação no prazo".
-- Correções (nova versão) não pontuam. Nenhum valor medido é olhado.
create or replace function engajamento.pontuar_avaliacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ant record;
begin
  if new.versao_anterior_id is not null then
    return new;
  end if;
  select a.assinada_em, a.intervalo_reavaliacao_dias into ant
    from saude.avaliacao a
   where a.aluno_id = new.aluno_id and a.id <> new.id and a.status in ('assinada', 'substituida')
     and a.assinada_em < new.assinada_em
   order by a.assinada_em desc limit 1;
  if ant.assinada_em is null then
    perform engajamento.pontuar(new.aluno_id, 'avaliacao_inicial', 'inicial');
  elsif (new.assinada_em at time zone 'America/Sao_Paulo')::date
        <= (ant.assinada_em at time zone 'America/Sao_Paulo')::date + ant.intervalo_reavaliacao_dias + 7 then
    perform engajamento.pontuar(new.aluno_id, 'reavaliacao_no_prazo', new.id::text);
  end if;
  return new;
end;
$$;
create trigger pontuar_ao_assinar after update of status on saude.avaliacao
  for each row when (old.status = 'rascunho' and new.status = 'assinada')
  execute function engajamento.pontuar_avaliacao();

-- Indicado virou assinante (plano mensal ou anual ativo, pelo gateway ou na loja).
create or replace function engajamento.pontuar_indicacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  i engajamento.indicacao;
begin
  if new.periodicidade = 'avulsa' then
    return new;
  end if;
  select * into i from engajamento.indicacao where indicado_id = new.usuario_id and recompensada_em is null;
  if found then
    update engajamento.indicacao set recompensada_em = now() where indicado_id = new.usuario_id;
    perform engajamento.pontuar(i.indicador_id, 'indicacao', new.usuario_id::text);
    perform engajamento.notificar(i.indicador_id, 'treino', 'Sua indicação virou assinante', null, '/app/conquistas',
      'indicacao:' || new.usuario_id);
  end if;
  return new;
end;
$$;
create trigger pontuar_indicacao after insert or update of status on core.assinatura
  for each row when (new.status = 'ativa')
  execute function engajamento.pontuar_indicacao();

-- ---------------------------------------------------------------------------
-- Expiração (tarefa diária)
-- ---------------------------------------------------------------------------

create or replace function engajamento.expirar_coins()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid;
  v integer;
  n integer := 0;
begin
  for u in select distinct usuario_id from engajamento.ledger_coins where valor > 0 and expira_em <= now() loop
    v := engajamento.coins_a_expirar(u);
    if v > 0 then
      insert into engajamento.ledger_coins (usuario_id, origem, valor, observacao)
      values (u, 'expiracao', -v, 'Coins com mais de 12 meses');
      n := n + 1;
    end if;
  end loop;
  -- Aviso de coins que vencem nos próximos 30 dias (uma vez por mês).
  for u in select distinct usuario_id from engajamento.ledger_coins
            where valor > 0 and expira_em > now() and expira_em <= now() + interval '30 days' loop
    v := engajamento.coins_a_expirar(u, now() + interval '30 days') - engajamento.coins_a_expirar(u);
    if v > 0 then
      perform engajamento.notificar(u, 'treino', v || ' Shape Coins vencem nos próximos 30 dias', null, '/app/loja',
        'coins_a_vencer:' || u || ':' || to_char(now(), 'YYYY-MM'));
    end if;
  end loop;
  update loja.cupom set status = 'expirado' where status = 'ativo' and valido_ate < now();
  return n;
end;
$$;
revoke execute on function engajamento.expirar_coins() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Antifraude e revisão pelo admin
-- ---------------------------------------------------------------------------

create or replace function engajamento.estornar_lancamento(p_id bigint, p_motivo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l engajamento.ledger_coins;
  x engajamento.ledger_xp;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Explique o motivo do estorno' using errcode = '22023';
  end if;
  select * into l from engajamento.ledger_coins where id = p_id and valor > 0 and origem = 'evento';
  if not found then
    raise exception 'Só lançamentos de pontos podem ser estornados aqui' using errcode = 'P0002';
  end if;
  insert into engajamento.ledger_coins (usuario_id, origem, evento, valor, estorna_id, observacao, criado_por)
  values (l.usuario_id, 'estorno', l.evento, -l.valor, l.id, trim(p_motivo), auth.uid());
  select * into x from engajamento.ledger_xp where usuario_id = l.usuario_id and evento = l.evento and referencia = l.referencia and estorna_id is null;
  if found then
    insert into engajamento.ledger_xp (usuario_id, evento, referencia, valor, estorna_id)
    values (x.usuario_id, x.evento, x.referencia || ':estorno', -x.valor, x.id);
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'estornar_pontos', 'usuario', l.usuario_id, jsonb_build_object('lancamento', p_id, 'motivo', p_motivo));
exception when unique_violation then
  raise exception 'Lançamento já estornado' using errcode = '23505';
end;
$$;

create or replace function engajamento.bloquear_pontos(p_usuario uuid, p_motivo text, p_bloquear boolean default true)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if p_bloquear then
    insert into engajamento.bloqueio_pontos (usuario_id, motivo, bloqueado_por) values (p_usuario, trim(p_motivo), auth.uid())
    on conflict (usuario_id) do update set motivo = excluded.motivo, bloqueado_por = excluded.bloqueado_por, bloqueado_em = now();
  else
    delete from engajamento.bloqueio_pontos where usuario_id = p_usuario;
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), case when p_bloquear then 'bloquear_pontos' else 'desbloquear_pontos' end, 'usuario', p_usuario,
          jsonb_build_object('motivo', p_motivo));
end;
$$;

-- Sinais para revisão: muitos pontos no mês, treinos curtos repetidos,
-- treinos registrados em sequência muito rápida. Só contagens; nada de saúde.
create or replace function engajamento.revisao_antifraude()
returns table (usuario_id uuid, nome text, coins_mes integer, treinos_curtos_30d integer, treinos_30d integer,
               resgates_30d integer, bloqueado boolean)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  return query
  with base as (
    select u.id, u.nome,
           engajamento.coins_no_teto_mes(u.id) as coins_mes,
           (select count(*)::int from saude.execucao_treino x
             where x.aluno_id = u.id and x.concluida_em > now() - interval '30 days'
               and coalesce(x.duracao_s, 0) < (select duracao_minima_min * 60 from engajamento.config_gamificacao)) as curtos,
           (select count(*)::int from saude.execucao_treino x where x.aluno_id = u.id and x.concluida_em > now() - interval '30 days') as treinos,
           (select count(*)::int from engajamento.ledger_coins l where l.usuario_id = u.id and l.origem = 'resgate'
             and l.criado_em > now() - interval '30 days') as resgates,
           exists (select 1 from engajamento.bloqueio_pontos b where b.usuario_id = u.id) as bloqueado
      from core.usuario u where u.papel = 'cliente'
  )
  select b.id, b.nome, b.coins_mes, b.curtos, b.treinos, b.resgates, b.bloqueado from base b
   where b.curtos >= 5 or b.coins_mes >= (select teto_mensal_coins from engajamento.config_gamificacao) or b.resgates >= 5 or b.bloqueado
   order by b.curtos desc, b.coins_mes desc;
end;
$$;

-- Resumo para a tela do aluno.
create or replace function engajamento.minhas_conquistas()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c engajamento.config_gamificacao;
  v_xp integer := engajamento.xp_total(auth.uid());
begin
  select * into c from engajamento.config_gamificacao where id = 1;
  return jsonb_build_object(
    'xp', v_xp,
    'nivel', engajamento.nivel(v_xp),
    'niveis', c.niveis,
    'saldo', engajamento.saldo_coins(auth.uid()),
    'a_vencer_30d', greatest(0, engajamento.coins_a_expirar(auth.uid(), now() + interval '30 days') - engajamento.coins_a_expirar(auth.uid())),
    'teto_mensal', c.teto_mensal_coins,
    'coins_mes', engajamento.coins_no_teto_mes(auth.uid()),
    'validade_meses', c.validade_meses,
    'bloqueado', exists (select 1 from engajamento.bloqueio_pontos where usuario_id = auth.uid())
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Loja: recompensas, resgates e cupons
-- ---------------------------------------------------------------------------

create table loja.recompensa (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null check (length(trim(nome)) between 3 and 80),
  descricao           text check (length(descricao) <= 500),
  tipo                text not null check (tipo in ('desconto_pct', 'valor_fixo', 'brinde', 'acesso_antecipado', 'evento')),
  -- desconto_pct: percentual; valor_fixo: centavos; demais: nulo.
  valor               numeric(10, 2) check (valor > 0),
  custo_coins         integer not null check (custo_coins > 0),
  estoque             integer check (estoque >= 0),
  validade_cupom_dias integer not null default 30 check (validade_cupom_dias between 1 and 180),
  loja_id             uuid references core.loja (id),
  ativa               boolean not null default true,
  criada_em           timestamptz not null default now(),
  check ((tipo in ('desconto_pct', 'valor_fixo')) = (valor is not null)),
  check (tipo <> 'desconto_pct' or valor <= 100)
);

create table loja.cupom (
  id           uuid primary key default gen_random_uuid(),
  codigo       text not null unique check (codigo ~ '^[A-Z2-9]{8}$'),
  usuario_id   uuid not null references core.usuario (id) on delete cascade,
  recompensa_id uuid not null references loja.recompensa (id),
  coins        integer not null check (coins > 0),
  lancamento_id bigint not null references engajamento.ledger_coins (id),
  status       text not null default 'ativo' check (status in ('ativo', 'usado', 'expirado', 'cancelado')),
  criado_em    timestamptz not null default now(),
  valido_ate   timestamptz not null,
  usado_em     timestamptz,
  validado_por uuid references core.usuario (id),
  loja_id      uuid references core.loja (id),
  check ((status = 'usado') = (usado_em is not null))
);
create index cupom_usuario on loja.cupom (usuario_id, criado_em desc);

-- Cartão de membro: código que o atendente lê para ver plano e desconto.
create table loja.cartao_membro (
  usuario_id uuid primary key references core.usuario (id) on delete cascade,
  codigo     text not null unique check (codigo ~ '^M[A-Z2-9]{9}$'),
  criado_em  timestamptz not null default now()
);

alter table loja.recompensa enable row level security;
alter table loja.cupom enable row level security;
alter table loja.cartao_membro enable row level security;
grant select, insert, update on loja.recompensa to authenticated;
grant select on loja.cupom, loja.cartao_membro to authenticated;
grant all on all tables in schema loja to service_role;
create policy recompensa_ler on loja.recompensa for select to authenticated using (ativa or core.eh_admin());
create policy recompensa_admin_inserir on loja.recompensa for insert to authenticated with check (core.eh_admin());
create policy recompensa_admin_alterar on loja.recompensa for update to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy cupom_ler on loja.cupom for select to authenticated using (usuario_id = auth.uid() or core.eh_admin());
create policy cartao_ler on loja.cartao_membro for select to authenticated using (usuario_id = auth.uid());

create or replace function loja.resgatar(p_recompensa uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  r loja.recompensa;
  v_lanc bigint;
  v_codigo text;
begin
  if core.papel_atual() is distinct from 'cliente' then
    raise exception 'Resgate é para clientes' using errcode = '42501';
  end if;
  if not exists (select 1 from core.assinatura where usuario_id = auth.uid() and status = 'ativa' and (fim is null or fim > now())) then
    raise exception 'Resgates exigem um plano ativo' using errcode = 'P0001', hint = 'SEM_PLANO';
  end if;
  select * into r from loja.recompensa where id = p_recompensa and ativa for update;
  if not found then
    raise exception 'Recompensa indisponível' using errcode = 'P0002';
  end if;
  if r.estoque is not null and r.estoque <= 0 then
    raise exception 'Recompensa esgotada' using errcode = 'P0001';
  end if;
  -- Trava o extrato do usuário para não gastar o mesmo saldo duas vezes.
  perform pg_advisory_xact_lock(hashtext('coins:' || auth.uid()));
  if engajamento.saldo_coins(auth.uid()) < r.custo_coins then
    raise exception 'Saldo de Shape Coins insuficiente' using errcode = 'P0001', hint = 'SALDO';
  end if;
  insert into engajamento.ledger_coins (usuario_id, origem, referencia, valor, observacao)
  values (auth.uid(), 'resgate', r.id::text, -r.custo_coins, r.nome)
  returning id into v_lanc;
  if r.estoque is not null then
    update loja.recompensa set estoque = estoque - 1 where id = r.id;
  end if;
  loop
    v_codigo := engajamento.codigo_aleatorio(8);
    begin
      insert into loja.cupom (codigo, usuario_id, recompensa_id, coins, lancamento_id, valido_ate, loja_id)
      values (v_codigo, auth.uid(), r.id, r.custo_coins, v_lanc, now() + make_interval(days => r.validade_cupom_dias), r.loja_id);
      exit;
    exception when unique_violation then
      -- outro código
    end;
  end loop;
  return v_codigo;
end;
$$;

-- O cliente desiste de um cupom não usado: os coins voltam.
create or replace function loja.cancelar_cupom(p_cupom uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c loja.cupom;
  c_val integer;
begin
  select * into c from loja.cupom where id = p_cupom and usuario_id = auth.uid() and status = 'ativo' for update;
  if not found then
    raise exception 'Cupom não encontrado ou já usado' using errcode = 'P0002';
  end if;
  update loja.cupom set status = 'cancelado' where id = c.id;
  select validade_meses into c_val from engajamento.config_gamificacao where id = 1;
  insert into engajamento.ledger_coins (usuario_id, origem, referencia, valor, expira_em, estorna_id, observacao)
  values (c.usuario_id, 'estorno', c.recompensa_id::text, c.coins, now() + make_interval(months => c_val), c.lancamento_id,
          'Cupom cancelado');
  update loja.recompensa set estoque = estoque + 1 where id = c.recompensa_id and estoque is not null;
end;
$$;

create or replace function loja.meu_cartao_membro()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v text;
begin
  select codigo into v from loja.cartao_membro where usuario_id = auth.uid();
  if v is not null then
    return v;
  end if;
  loop
    v := 'M' || engajamento.codigo_aleatorio(9);
    begin
      insert into loja.cartao_membro (usuario_id, codigo) values (auth.uid(), v);
      return v;
    exception when unique_violation then
    end;
  end loop;
end;
$$;

create or replace function loja.exigir_atendente(p_loja uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (core.eh_admin() or (core.papel_atual() = 'atendente'
          and exists (select 1 from core.atendente_loja where usuario_id = auth.uid() and loja_id = p_loja))) then
    raise exception 'Apenas atendente desta loja' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function loja.exigir_atendente(uuid) from public, anon, authenticated;

create or replace function loja.minhas_lojas()
returns table (id uuid, nome text)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.nome from core.loja l
   where l.ativa and (core.eh_admin() or exists (select 1 from core.atendente_loja a where a.usuario_id = auth.uid() and a.loja_id = l.id))
   order by l.nome
$$;

-- Leitura do código no caixa: cupom (8 letras) ou cartão de membro (M + 9).
-- Devolve só o necessário: primeiro nome, plano, desconto, recompensa e situação.
create or replace function loja.consultar_codigo(p_codigo text, p_loja uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  c loja.cupom;
  r loja.recompensa;
  v_usuario uuid;
  pl record;
begin
  perform loja.exigir_atendente(p_loja);
  if v_cod ~ '^M[A-Z2-9]{9}$' then
    select usuario_id into v_usuario from loja.cartao_membro where codigo = v_cod;
  else
    select * into c from loja.cupom where codigo = v_cod;
    v_usuario := c.usuario_id;
  end if;
  if v_usuario is null then
    return jsonb_build_object('encontrado', false);
  end if;
  select p.nome as plano_nome, p.desconto_membro_pct into pl
    from core.assinatura a join core.plano p on p.id = a.plano_id
   where a.usuario_id = v_usuario and a.status = 'ativa' and (a.fim is null or a.fim > now()) limit 1;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'consultar_codigo_loja', 'usuario', v_usuario, jsonb_build_object('loja', p_loja));
  if c.id is null then
    return jsonb_build_object('encontrado', true, 'tipo', 'membro',
      'cliente', split_part((select nome from core.usuario where id = v_usuario), ' ', 1),
      'assinatura_ativa', pl.plano_nome is not null, 'plano', pl.plano_nome, 'desconto_pct', coalesce(pl.desconto_membro_pct, 0));
  end if;
  select * into r from loja.recompensa where id = c.recompensa_id;
  return jsonb_build_object('encontrado', true, 'tipo', 'cupom', 'codigo', c.codigo,
    'cliente', split_part((select nome from core.usuario where id = v_usuario), ' ', 1),
    'assinatura_ativa', pl.plano_nome is not null, 'plano', pl.plano_nome, 'desconto_pct', coalesce(pl.desconto_membro_pct, 0),
    'recompensa', r.nome, 'recompensa_tipo', r.tipo, 'recompensa_valor', r.valor,
    'status', case when c.status = 'ativo' and c.valido_ate < now() then 'expirado' else c.status end,
    'valido_ate', c.valido_ate, 'usado_em', c.usado_em,
    'loja_valida', c.loja_id is null or c.loja_id = p_loja);
end;
$$;

-- Baixa do cupom no caixa: uso único.
create or replace function loja.validar_cupom(p_codigo text, p_loja uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c loja.cupom;
begin
  perform loja.exigir_atendente(p_loja);
  select * into c from loja.cupom where codigo = upper(trim(p_codigo)) for update;
  if not found then
    raise exception 'Cupom não encontrado' using errcode = 'P0002';
  end if;
  if c.status <> 'ativo' then
    raise exception 'Cupom já %', c.status using errcode = 'P0001';
  end if;
  if c.valido_ate < now() then
    update loja.cupom set status = 'expirado' where id = c.id;
    raise exception 'Cupom vencido' using errcode = 'P0001';
  end if;
  if c.loja_id is not null and c.loja_id <> p_loja then
    raise exception 'Este cupom vale só em outra loja' using errcode = 'P0001';
  end if;
  update loja.cupom set status = 'usado', usado_em = now(), validado_por = auth.uid(), loja_id = p_loja where id = c.id;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'validar_cupom', 'cupom', c.id, jsonb_build_object('loja', p_loja));
end;
$$;

-- Indicadores para o admin: coins emitidos e resgatados, custo de referência.
create or replace function engajamento.resumo_coins(p_meses integer default 6)
returns table (mes text, emitidos integer, resgatados integer, expirados integer, custo_resgates_centavos numeric)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  return query
  select to_char(m, 'YYYY-MM'),
         coalesce(sum(l.valor) filter (where l.origem = 'evento'), 0)::int,
         coalesce(-sum(l.valor) filter (where l.origem = 'resgate'), 0)::int
           - coalesce(sum(l.valor) filter (where l.origem = 'estorno' and l.valor > 0), 0)::int,
         coalesce(-sum(l.valor) filter (where l.origem = 'expiracao'), 0)::int,
         (coalesce(-sum(l.valor) filter (where l.origem = 'resgate'), 0)
           - coalesce(sum(l.valor) filter (where l.origem = 'estorno' and l.valor > 0), 0))
           * (select custo_coin_centavos from engajamento.config_gamificacao)
    from generate_series(date_trunc('month', now()) - make_interval(months => p_meses - 1), date_trunc('month', now()), interval '1 month') m
    left join engajamento.ledger_coins l on date_trunc('month', l.criado_em) = m
   group by m order by m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tarefas agendadas e permissões
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('shape-coins', '30 3 * * *', 'select engajamento.expirar_coins()');
  end if;
end;
$$;

revoke execute on all functions in schema loja from public, anon;
revoke execute on function
  engajamento.saldo_coins(uuid), engajamento.xp_total(uuid), engajamento.nivel(integer),
  engajamento.participar_desafio(uuid), engajamento.meu_codigo_indicacao(), engajamento.informar_indicacao(text),
  engajamento.estornar_lancamento(bigint, text), engajamento.bloquear_pontos(uuid, text, boolean),
  engajamento.revisao_antifraude(), engajamento.minhas_conquistas(), engajamento.resumo_coins(integer),
  engajamento.codigo_aleatorio(integer), engajamento.expirar_coins(),
  engajamento.pontuar_treino(), engajamento.pontuar_avaliacao(), engajamento.pontuar_indicacao(), engajamento.ledger_imutavel()
from public, anon;
grant execute on function
  engajamento.saldo_coins(uuid), engajamento.xp_total(uuid), engajamento.nivel(integer),
  engajamento.participar_desafio(uuid), engajamento.meu_codigo_indicacao(), engajamento.informar_indicacao(text),
  engajamento.estornar_lancamento(bigint, text), engajamento.bloquear_pontos(uuid, text, boolean),
  engajamento.revisao_antifraude(), engajamento.minhas_conquistas(), engajamento.resumo_coins(integer)
to authenticated;
grant execute on function
  loja.resgatar(uuid), loja.cancelar_cupom(uuid), loja.meu_cartao_membro(), loja.minhas_lojas(),
  loja.consultar_codigo(text, uuid), loja.validar_cupom(text, uuid)
to authenticated;
grant execute on function engajamento.expirar_coins() to service_role;
