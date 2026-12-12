-- =============================================================================
-- Etapa 7: pagamentos
--   * Cliente no gateway, cobranças com fatura, eventos de webhook idempotentes.
--   * O banco não conhece o Asaas: recebe eventos já normalizados pelo app
--     (interface GatewayPagamento), então trocar de gateway não muda o banco.
--   * Acesso pago: a assinatura fica ativa até `fim`, que avança a cada
--     pagamento (mais 5 dias de tolerância). Cancelar a renovação mantém o
--     acesso até o fim do período pago.
--   * Crédito da avaliação avulsa: o valor pago vira crédito por 30 dias e é
--     descontado das primeiras cobranças do plano.
-- Nenhum dado de cartão passa pelo nosso servidor: o pagamento é feito na
-- página de fatura do gateway.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Ajustes nas tabelas da etapa 0
-- ---------------------------------------------------------------------------

alter table core.assinatura
  add column gateway text,
  add column renovacao_cancelada_em timestamptz;

alter table core.pagamento drop constraint pagamento_status_check;
alter table core.pagamento add constraint pagamento_status_check
  check (status in ('pendente', 'pago', 'vencido', 'estornado', 'cancelado', 'falhou'));
alter table core.pagamento drop constraint pagamento_metodo_check;
alter table core.pagamento add constraint pagamento_metodo_check
  check (metodo in ('pix', 'cartao', 'boleto', 'indefinido', 'manual', 'credito_avaliacao'));
alter table core.pagamento
  add column gateway text,
  add column vencimento date,
  add column url_fatura text check (url_fatura ~ '^https://'),
  add column valor_original_centavos integer check (valor_original_centavos >= 0),
  add column credito_aplicado_centavos integer not null default 0 check (credito_aplicado_centavos >= 0),
  add column atualizado_em timestamptz not null default now();
create unique index pagamento_gateway_ref on core.pagamento (gateway, gateway_ref) where gateway_ref is not null;
create unique index assinatura_gateway_ref on core.assinatura (gateway, gateway_ref) where gateway_ref is not null;

alter table engajamento.notificacao drop constraint notificacao_tipo_check;
alter table engajamento.notificacao add constraint notificacao_tipo_check
  check (tipo in ('agenda', 'lembrete', 'retencao', 'feedback', 'chat', 'nutricionista', 'treino', 'avaliacao', 'pagamento'));

-- ---------------------------------------------------------------------------
-- Novas tabelas
-- ---------------------------------------------------------------------------

create table core.cliente_gateway (
  usuario_id  uuid not null references core.usuario (id) on delete cascade,
  gateway     text not null,
  cliente_ref text not null,
  criado_em   timestamptz not null default now(),
  primary key (usuario_id, gateway),
  unique (gateway, cliente_ref)
);

create table core.credito_avaliacao (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references core.usuario (id) on delete cascade,
  pagamento_id   uuid not null unique references core.pagamento (id) on delete cascade,
  valor_centavos integer not null check (valor_centavos > 0),
  saldo_centavos integer not null check (saldo_centavos >= 0),
  valido_ate     timestamptz not null,
  criado_em      timestamptz not null default now(),
  check (saldo_centavos <= valor_centavos)
);
create index credito_usuario on core.credito_avaliacao (usuario_id, valido_ate);

-- Eventos recebidos do gateway (idempotência e auditoria).
create table core.evento_gateway (
  id            text primary key,
  gateway       text not null,
  tipo          text not null,
  dados         jsonb not null,
  bruto         jsonb not null,
  recebido_em   timestamptz not null default now(),
  processado_em timestamptz,
  resultado     jsonb
);

alter table core.cliente_gateway enable row level security;
alter table core.credito_avaliacao enable row level security;
alter table core.evento_gateway enable row level security;
grant all on core.cliente_gateway, core.credito_avaliacao, core.evento_gateway to service_role;
grant select on core.credito_avaliacao to authenticated;
create policy credito_ler on core.credito_avaliacao for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());
-- cliente_gateway e evento_gateway: só service_role (e admin pela tela, via função).

-- ---------------------------------------------------------------------------
-- Regras
-- ---------------------------------------------------------------------------

-- Valor de cada modalidade. No anual a cobrança é única por ano (12 × o valor mensal equivalente).
create or replace function core.valor_plano(p_plano core.plano, p_periodicidade core.periodicidade)
returns integer
language sql immutable
as $$
  select case p_periodicidade
           when 'avulsa' then p_plano.preco_avulso_centavos
           when 'mensal' then p_plano.preco_mensal_centavos
           when 'anual'  then p_plano.preco_anual_mensal_centavos * 12
         end
$$;

create or replace function core.credito_disponivel(p_usuario uuid default auth.uid())
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(saldo_centavos), 0)::int
    from core.credito_avaliacao
   where usuario_id = p_usuario and valido_ate > now()
     -- Sem usuário (servidor com service_role): permitido; anon não executa a função.
     and (auth.uid() is null or p_usuario = auth.uid() or core.eh_admin())
$$;

-- Valida a escolha do usuário antes de falar com o gateway.
create or replace function core.preparar_checkout(p_plano text, p_periodicidade core.periodicidade)
returns table (plano_id uuid, plano_nome text, valor_centavos integer, credito_centavos integer)
language plpgsql security definer set search_path = ''
as $$
declare
  pl core.plano;
  v_valor integer;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  select * into pl from core.plano where codigo = p_plano and ativo;
  if not found then
    raise exception 'Plano indisponível' using errcode = 'P0002';
  end if;
  v_valor := core.valor_plano(pl, p_periodicidade);
  if v_valor is null or v_valor <= 0 then
    raise exception 'Este plano não tem a modalidade escolhida' using errcode = '22023';
  end if;
  if exists (select 1 from core.assinatura a join core.plano x on x.id = a.plano_id
              where a.usuario_id = auth.uid() and a.status = 'ativa' and a.periodicidade <> 'avulsa'
                and a.renovacao_cancelada_em is null and (a.fim is null or a.fim > now())) then
    raise exception 'Você já tem um plano ativo. Cancele a renovação para trocar.' using errcode = 'P0001', hint = 'JA_ASSINANTE';
  end if;
  return query select pl.id, pl.nome, v_valor,
    case when p_periodicidade = 'avulsa' then 0 else core.credito_disponivel(auth.uid()) end;
end;
$$;

-- Fim do acesso pago por uma cobrança.
create or replace function core.fim_do_periodo(p_periodicidade core.periodicidade, p_vencimento date, p_dias_avulso integer)
returns timestamptz
language sql stable
as $$
  select case p_periodicidade
           when 'avulsa' then now() + make_interval(days => coalesce(p_dias_avulso, 30))
           when 'mensal' then ((greatest(p_vencimento, current_date) + interval '1 month' + interval '5 days')::date + time '23:59:59') at time zone 'America/Sao_Paulo'
           when 'anual'  then ((greatest(p_vencimento, current_date) + interval '1 year' + interval '5 days')::date + time '23:59:59') at time zone 'America/Sao_Paulo'
         end
$$;

-- Registra o checkout já criado no gateway (chamada pelo servidor do app).
create or replace function core.registrar_checkout(
  p_usuario uuid, p_plano uuid, p_periodicidade core.periodicidade, p_gateway text, p_cliente_ref text,
  p_assinatura_ref text, p_cobranca jsonb, p_credito_aplicado integer default 0)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := coalesce((p_cobranca ->> 'referencia_externa')::uuid, gen_random_uuid());
  v_pag uuid;
  v_resto integer := coalesce(p_credito_aplicado, 0);
  c record;
begin
  if v_resto > core.credito_disponivel(p_usuario) then
    raise exception 'Crédito insuficiente' using errcode = 'P0001';
  end if;
  insert into core.cliente_gateway (usuario_id, gateway, cliente_ref) values (p_usuario, p_gateway, p_cliente_ref)
  on conflict (usuario_id, gateway) do update set cliente_ref = excluded.cliente_ref;

  -- Um checkout pendente anterior deixa de valer.
  update core.assinatura set status = 'cancelada', atualizado_em = now(), observacao = 'Substituída por novo checkout'
   where usuario_id = p_usuario and status = 'pendente';

  insert into core.assinatura (id, usuario_id, plano_id, periodicidade, status, origem, gateway, gateway_ref)
  values (v_id, p_usuario, p_plano, p_periodicidade, 'pendente', 'gateway', p_gateway,
          coalesce(p_assinatura_ref, p_cobranca ->> 'ref'));

  insert into core.pagamento (assinatura_id, valor_centavos, valor_original_centavos, credito_aplicado_centavos,
                              metodo, status, gateway, gateway_ref, vencimento, url_fatura)
  values (v_id, (p_cobranca ->> 'valor_centavos')::int, (p_cobranca ->> 'valor_centavos')::int + v_resto, v_resto,
          coalesce(p_cobranca ->> 'metodo', 'indefinido'), 'pendente', p_gateway, p_cobranca ->> 'ref',
          (p_cobranca ->> 'vencimento')::date, p_cobranca ->> 'url_fatura')
  on conflict (gateway, gateway_ref) where gateway_ref is not null do update
    set assinatura_id = excluded.assinatura_id, url_fatura = coalesce(excluded.url_fatura, core.pagamento.url_fatura),
        valor_original_centavos = excluded.valor_original_centavos,
        credito_aplicado_centavos = excluded.credito_aplicado_centavos
  returning id into v_pag;

  -- Consome o crédito, do que vence primeiro.
  for c in select * from core.credito_avaliacao
            where usuario_id = p_usuario and valido_ate > now() and saldo_centavos > 0 order by valido_ate loop
    exit when v_resto <= 0;
    update core.credito_avaliacao set saldo_centavos = saldo_centavos - least(saldo_centavos, v_resto) where id = c.id;
    v_resto := v_resto - least(c.saldo_centavos, v_resto);
  end loop;

  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (p_usuario, 'checkout', 'assinatura', v_id,
          jsonb_build_object('gateway', p_gateway, 'periodicidade', p_periodicidade, 'credito', p_credito_aplicado));
  return v_id;
end;
$$;

-- Aplica o crédito restante a uma cobrança nova do plano (renovações).
-- Devolve quanto aplicar; o app ajusta o valor no gateway.
create or replace function core.aplicar_credito(p_pagamento uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  p core.pagamento;
  a core.assinatura;
  v_disp integer;
  v_aplicar integer;
  v_resto integer;
  c record;
begin
  select * into p from core.pagamento where id = p_pagamento;
  select * into a from core.assinatura where id = p.assinatura_id;
  if p.status <> 'pendente' or p.credito_aplicado_centavos > 0 or a.periodicidade = 'avulsa' then
    return 0;
  end if;
  v_disp := core.credito_disponivel(a.usuario_id);
  -- O gateway exige um valor mínimo por cobrança (R$ 5,00).
  v_aplicar := greatest(0, least(v_disp, p.valor_centavos - 500));
  if v_aplicar = 0 then
    return 0;
  end if;
  v_resto := v_aplicar;
  for c in select * from core.credito_avaliacao
            where usuario_id = a.usuario_id and valido_ate > now() and saldo_centavos > 0 order by valido_ate loop
    exit when v_resto <= 0;
    update core.credito_avaliacao set saldo_centavos = saldo_centavos - least(saldo_centavos, v_resto) where id = c.id;
    v_resto := v_resto - least(c.saldo_centavos, v_resto);
  end loop;
  update core.pagamento
     set valor_original_centavos = coalesce(valor_original_centavos, valor_centavos),
         valor_centavos = valor_centavos - v_aplicar, credito_aplicado_centavos = v_aplicar, atualizado_em = now()
   where id = p_pagamento;
  return v_aplicar;
end;
$$;

-- Se o gateway recusou o ajuste, devolve o crédito.
create or replace function core.devolver_credito(p_pagamento uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p core.pagamento;
  a core.assinatura;
  c core.credito_avaliacao;
begin
  select * into p from core.pagamento where id = p_pagamento;
  if p.credito_aplicado_centavos = 0 then
    return;
  end if;
  select * into a from core.assinatura where id = p.assinatura_id;
  select * into c from core.credito_avaliacao where usuario_id = a.usuario_id order by valido_ate desc limit 1;
  update core.credito_avaliacao set saldo_centavos = least(valor_centavos, saldo_centavos + p.credito_aplicado_centavos) where id = c.id;
  update core.pagamento
     set valor_centavos = valor_centavos + credito_aplicado_centavos, credito_aplicado_centavos = 0, atualizado_em = now()
   where id = p_pagamento;
end;
$$;

-- Processa um evento normalizado. Idempotente pelo id do evento.
-- dados: { cobranca: { ref, assinatura_ref, referencia_externa, valor_centavos, vencimento, metodo, url_fatura, pago_em },
--          assinatura_ref }
-- tipos: cobranca_criada, cobranca_paga, cobranca_vencida, cobranca_estornada, cobranca_removida,
--        assinatura_cancelada, ignorado
create or replace function core.processar_evento_gateway(
  p_id text, p_gateway text, p_tipo text, p_dados jsonb, p_bruto jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  cb jsonb := p_dados -> 'cobranca';
  a core.assinatura;
  pl core.plano;
  p core.pagamento;
  v_ref_ass text := coalesce(cb ->> 'assinatura_ref', p_dados ->> 'assinatura_ref');
  v_resultado jsonb := '{}'::jsonb;
  v_aplicar integer;
begin
  insert into core.evento_gateway (id, gateway, tipo, dados, bruto) values (p_id, p_gateway, p_tipo, p_dados, p_bruto)
  on conflict (id) do nothing;
  if not found then
    return jsonb_build_object('duplicado', true);
  end if;
  if p_tipo = 'ignorado' then
    update core.evento_gateway set processado_em = now() where id = p_id;
    return v_resultado;
  end if;

  -- Assinatura: pela referência externa (nosso id), pela referência da assinatura ou da cobrança avulsa.
  select * into a from core.assinatura
   where (cb ->> 'referencia_externa' is not null and id::text = cb ->> 'referencia_externa')
      or (gateway = p_gateway and gateway_ref in (v_ref_ass, cb ->> 'ref'))
   order by criado_em desc limit 1;
  if a.id is null then
    update core.evento_gateway set processado_em = now(), resultado = jsonb_build_object('aviso', 'assinatura não encontrada') where id = p_id;
    return jsonb_build_object('aviso', 'assinatura não encontrada');
  end if;
  select * into pl from core.plano where id = a.plano_id;

  if p_tipo = 'assinatura_cancelada' then
    update core.assinatura
       set renovacao_cancelada_em = coalesce(renovacao_cancelada_em, now()),
           status = case when status = 'pendente' then 'cancelada' else status end,
           atualizado_em = now()
     where id = a.id;
    update core.evento_gateway set processado_em = now() where id = p_id;
    return v_resultado;
  end if;

  -- Cobrança: cria ou atualiza.
  insert into core.pagamento (assinatura_id, valor_centavos, metodo, status, gateway, gateway_ref, vencimento, url_fatura)
  values (a.id, coalesce((cb ->> 'valor_centavos')::int, 0), coalesce(cb ->> 'metodo', 'indefinido'), 'pendente', p_gateway, cb ->> 'ref',
          (cb ->> 'vencimento')::date, cb ->> 'url_fatura')
  on conflict (gateway, gateway_ref) where gateway_ref is not null do update
    set vencimento = coalesce(excluded.vencimento, core.pagamento.vencimento),
        url_fatura = coalesce(excluded.url_fatura, core.pagamento.url_fatura),
        metodo = case when excluded.metodo <> 'indefinido' then excluded.metodo else core.pagamento.metodo end,
        atualizado_em = now()
  returning * into p;

  if p_tipo = 'cobranca_criada' then
    v_aplicar := core.aplicar_credito(p.id);
    if v_aplicar > 0 then
      v_resultado := jsonb_build_object('ajustar_valor', jsonb_build_object(
        'pagamento_id', p.id, 'ref', p.gateway_ref, 'valor_centavos', p.valor_centavos - v_aplicar));
    end if;

  elsif p_tipo = 'cobranca_paga' then
    if p.status <> 'pago' then
      update core.pagamento set status = 'pago', pago_em = coalesce((cb ->> 'pago_em')::timestamptz, now()),
                                valor_centavos = coalesce((cb ->> 'valor_centavos')::int, valor_centavos), atualizado_em = now()
       where id = p.id;
      -- Outra assinatura ativa (ex.: a avulsa) dá lugar a esta.
      update core.assinatura set status = 'expirada', fim = least(coalesce(fim, now()), now()), atualizado_em = now(),
                                 observacao = coalesce(observacao || ' | ', '') || 'Substituída por assinatura paga'
       where usuario_id = a.usuario_id and status = 'ativa' and id <> a.id;
      update core.assinatura
         set status = 'ativa',
             inicio = case when a.status = 'pendente' then now() else inicio end,
             fim = greatest(coalesce(fim, now()), core.fim_do_periodo(a.periodicidade, (cb ->> 'vencimento')::date, pl.dias_acesso_avulso)),
             atualizado_em = now()
       where id = a.id;
      if a.periodicidade = 'avulsa' then
        insert into core.credito_avaliacao (usuario_id, pagamento_id, valor_centavos, saldo_centavos, valido_ate)
        values (a.usuario_id, p.id, (cb ->> 'valor_centavos')::int, (cb ->> 'valor_centavos')::int, now() + interval '30 days')
        on conflict (pagamento_id) do nothing;
      end if;
      perform engajamento.notificar(a.usuario_id, 'pagamento', 'Pagamento confirmado: ' || pl.nome, null, '/app/pagamentos',
        'pago:' || p.id);
    end if;

  elsif p_tipo = 'cobranca_vencida' then
    update core.pagamento set status = 'vencido', atualizado_em = now() where id = p.id and status = 'pendente';
    if found then
      perform engajamento.notificar(a.usuario_id, 'pagamento', 'Pagamento do plano em aberto',
        'Seu acesso continua por alguns dias. Pague pela fatura para não perder o acompanhamento.', '/app/pagamentos',
        'vencido:' || p.id);
    end if;

  elsif p_tipo = 'cobranca_estornada' then
    update core.pagamento set status = 'estornado', atualizado_em = now() where id = p.id;
    update core.credito_avaliacao set saldo_centavos = 0 where pagamento_id = p.id;
    update core.assinatura set status = 'cancelada', fim = least(coalesce(fim, now()), now()), atualizado_em = now(),
                               observacao = coalesce(observacao || ' | ', '') || 'Pagamento estornado'
     where id = a.id and status in ('ativa', 'pendente', 'inadimplente');

  elsif p_tipo = 'cobranca_removida' then
    update core.pagamento set status = 'cancelado', atualizado_em = now() where id = p.id and status in ('pendente', 'vencido');
    perform core.devolver_credito(p.id);
  end if;

  update core.evento_gateway set processado_em = now(), resultado = v_resultado where id = p_id;
  return v_resultado;
end;
$$;

-- Assinatura recorrente do usuário que pode ter a renovação cancelada.
create or replace function core.assinatura_recorrente()
returns table (id uuid, gateway text, gateway_ref text, plano_nome text, periodicidade core.periodicidade, fim timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.gateway, a.gateway_ref, pl.nome, a.periodicidade, a.fim
    from core.assinatura a join core.plano pl on pl.id = a.plano_id
   where a.usuario_id = auth.uid() and a.status = 'ativa' and a.origem = 'gateway'
     and a.periodicidade <> 'avulsa' and a.renovacao_cancelada_em is null
   limit 1
$$;

create or replace function core.registrar_cancelamento_renovacao(p_assinatura uuid, p_usuario uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update core.assinatura set renovacao_cancelada_em = now(), atualizado_em = now()
   where id = p_assinatura and usuario_id = p_usuario and renovacao_cancelada_em is null;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (p_usuario, 'cancelar_renovacao', 'assinatura', p_assinatura, '{}'::jsonb);
end;
$$;

create or replace function core.cliente_no_gateway(p_usuario uuid, p_gateway text)
returns text
language sql stable security definer set search_path = ''
as $$
  select cliente_ref from core.cliente_gateway where usuario_id = p_usuario and gateway = p_gateway
$$;

-- O plano ativo passa a informar se a renovação foi cancelada.
drop function core.plano_ativo(uuid);
create function core.plano_ativo(p_usuario uuid default auth.uid())
returns table (plano_codigo text, plano_nome text, fim timestamptz,
               inclui_chat boolean, inclui_teleconsulta boolean,
               desconto_membro_pct numeric, periodicidade core.periodicidade,
               origem core.origem_assinatura, renovacao_cancelada_em timestamptz)
language sql stable security definer set search_path = ''
as $$
  select pl.codigo, pl.nome, a.fim, pl.inclui_chat, pl.inclui_teleconsulta,
         pl.desconto_membro_pct, a.periodicidade, a.origem, a.renovacao_cancelada_em
  from core.assinatura a
  join core.plano pl on pl.id = a.plano_id
  where a.usuario_id = p_usuario
    and a.status = 'ativa'
    and (a.fim is null or a.fim > now())
    and (p_usuario = auth.uid() or core.eh_admin())
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on function
  core.registrar_checkout(uuid, uuid, core.periodicidade, text, text, text, jsonb, integer),
  core.aplicar_credito(uuid), core.devolver_credito(uuid),
  core.processar_evento_gateway(text, text, text, jsonb, jsonb),
  core.registrar_cancelamento_renovacao(uuid, uuid), core.cliente_no_gateway(uuid, text)
from public, anon, authenticated;
grant execute on function
  core.registrar_checkout(uuid, uuid, core.periodicidade, text, text, text, jsonb, integer),
  core.aplicar_credito(uuid), core.devolver_credito(uuid),
  core.processar_evento_gateway(text, text, text, jsonb, jsonb),
  core.registrar_cancelamento_renovacao(uuid, uuid), core.cliente_no_gateway(uuid, text),
  core.credito_disponivel(uuid)
to service_role;
revoke execute on function core.preparar_checkout(text, core.periodicidade), core.assinatura_recorrente(),
  core.credito_disponivel(uuid), core.plano_ativo(uuid), core.valor_plano(core.plano, core.periodicidade),
  core.fim_do_periodo(core.periodicidade, date, integer)
from public, anon;
grant execute on function core.preparar_checkout(text, core.periodicidade), core.assinatura_recorrente(),
  core.credito_disponivel(uuid), core.plano_ativo(uuid)
to authenticated;
