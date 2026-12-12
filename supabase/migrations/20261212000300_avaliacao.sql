-- SHAPE PRO — Etapa 2: anamnese e sessão guiada (blocos 1 a 4).
--
-- Dados pessoais de saúde. Regras:
--   * Nenhuma destas tabelas tem SELECT/INSERT/UPDATE direto para usuários.
--     Todo acesso passa por funções `saude.*` que conferem o papel, o vínculo
--     aluno–profissional e o consentimento de saúde, e gravam o log de acesso.
--   * Só profissional com CREF ativo e vinculado ao aluno abre, preenche e
--     assina uma avaliação. O aluno lê as próprias avaliações assinadas.
--   * Avaliação assinada fica travada; correção cria nova versão.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type saude.tipo_anamnese as enum ('parq', 'padrao', 'personalizada');
create type saude.status_envio as enum ('enviada', 'respondida', 'revisada', 'cancelada');
create type saude.origem_avaliacao as enum ('presencial', 'personalizada', 'online');
create type saude.status_avaliacao as enum ('rascunho', 'assinada', 'substituida');

-- ---------------------------------------------------------------------------
-- Anamnese
-- ---------------------------------------------------------------------------

create table saude.anamnese_modelo (
  id            uuid primary key default gen_random_uuid(),
  codigo        text unique check (codigo ~ '^[a-z0-9_]+$'),
  nome          text not null,
  tipo          saude.tipo_anamnese not null,
  -- [{codigo, texto, tipo: sim_nao|texto_curto|texto_longo|numero|escala|escolha|multipla,
  --   opcoes?, obrigatoria?, parq?: true (resposta "sim" marca liberação médica pendente),
  --   secao?, ajuda?}]
  perguntas     jsonb not null check (jsonb_typeof(perguntas) = 'array'),
  compartilhado boolean not null default true,
  arquivado     boolean not null default false,
  criado_por    uuid references core.usuario (id),
  criado_em     timestamptz not null default now()
);

create table saude.anamnese_envio (
  id              uuid primary key default gen_random_uuid(),
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  profissional_id uuid not null references core.usuario (id),
  modelo_id       uuid not null references saude.anamnese_modelo (id),
  status          saude.status_envio not null default 'enviada',
  respostas       jsonb not null default '{}'::jsonb,
  parq_algum_sim  boolean,
  preparo_confirmado boolean not null default false,
  enviada_em      timestamptz not null default now(),
  respondida_em   timestamptz,
  revisada_em     timestamptz,
  revisada_por    uuid references core.usuario (id)
);

create index anamnese_envio_aluno on saude.anamnese_envio (aluno_id, enviada_em desc);
create index anamnese_envio_prof on saude.anamnese_envio (profissional_id, status);

-- ---------------------------------------------------------------------------
-- Avaliação
-- ---------------------------------------------------------------------------

create table saude.avaliacao (
  id                 uuid primary key default gen_random_uuid(),
  aluno_id           uuid not null references core.usuario (id) on delete cascade,
  profissional_id    uuid not null references core.usuario (id),
  origem             saude.origem_avaliacao not null default 'presencial',
  status             saude.status_avaliacao not null default 'rascunho',
  bateria_codigo     text,
  protocolos_composicao text[] not null default '{}',
  conversao_densidade text not null default 'siri' check (conversao_densidade in ('siri', 'brozek')),
  anamnese_envio_id  uuid references saude.anamnese_envio (id),
  -- Bloco 1 (anamnese revisada na sessão): doenças, cirurgias, medicamentos,
  -- alergias, lesões, dores [{local, intensidade}], histórico familiar,
  -- hábitos, campos femininos opcionais, experiência de treino, observações.
  anamnese           jsonb not null default '{}'::jsonb,
  -- Snapshot do avaliado no momento (para as equações).
  sexo               core.sexo not null,
  idade              integer not null check (idade between 18 and 120),
  meta_percentual_gordura numeric(4, 1) check (meta_percentual_gordura > 0 and meta_percentual_gordura < 60),
  observacoes        text,
  versao             integer not null default 1,
  versao_anterior_id uuid references saude.avaliacao (id),
  motivo_correcao    text,
  motor_versao       text,
  criada_em          timestamptz not null default now(),
  atualizada_em      timestamptz not null default now(),
  assinada_em        timestamptz,
  assinada_por       uuid references core.usuario (id),
  assinatura_nome    text,
  assinatura_cref    text,
  check (status = 'rascunho' or (assinada_em is not null and assinatura_cref is not null))
);

create index avaliacao_aluno on saude.avaliacao (aluno_id, criada_em desc);
create index avaliacao_prof on saude.avaliacao (profissional_id, status);

create table saude.avaliacao_resposta (
  avaliacao_id   uuid not null references saude.avaliacao (id) on delete cascade,
  teste_codigo   text not null,
  campo_codigo   text not null,
  lado           text not null default '' check (lado in ('', 'D', 'E')),
  tentativa      smallint not null default 1 check (tentativa between 1 and 10),
  valor          numeric not null,
  unidade        text not null default '',
  fora_da_faixa_confirmado boolean not null default false,
  registrado_em  timestamptz not null default now(),
  primary key (avaliacao_id, teste_codigo, campo_codigo, lado, tentativa)
);

create table saude.avaliacao_resultado (
  avaliacao_id     uuid not null references saude.avaliacao (id) on delete cascade,
  codigo           text not null,
  valor            numeric not null,
  unidade          text not null default '',
  protocolo_codigo text not null default '',
  protocolo_versao integer,
  formula          text,
  motor_versao     text not null,
  detalhes         jsonb not null default '{}'::jsonb,
  calculado_em     timestamptz not null default now(),
  primary key (avaliacao_id, codigo, protocolo_codigo)
);

create table saude.liberacao_medica (
  id             uuid primary key default gen_random_uuid(),
  aluno_id       uuid not null references core.usuario (id) on delete cascade,
  avaliacao_id   uuid references saude.avaliacao (id) on delete set null,
  data_liberacao date not null,
  medico_nome    text not null check (length(trim(medico_nome)) >= 3),
  crm            text not null check (crm ~ '^[0-9]{1,7}/?[A-Z]{2}$'),
  documento_path text not null check (length(documento_path) > 0),
  registrado_por uuid not null references core.usuario (id),
  registrado_em  timestamptz not null default now()
);

create table saude.alerta_seguranca (
  id           uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references saude.avaliacao (id) on delete cascade,
  motivo       text not null check (motivo in ('parq_positivo', 'dor_no_peito', 'pressao_hipertensao')),
  mensagem     text not null,
  criado_em    timestamptz not null default now(),
  liberacao_id uuid references saude.liberacao_medica (id),
  unique (avaliacao_id, motivo)
);

create table saude.interrupcao_teste (
  id           uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references saude.avaliacao (id) on delete cascade,
  teste_codigo text not null,
  motivo       text not null,
  observacao   text,
  registrado_em timestamptz not null default now()
);

-- Trava: avaliação assinada não muda (nem respostas, resultados ou alertas).
create or replace function saude.travar_assinada()
returns trigger
language plpgsql
as $$
declare
  v_status saude.status_avaliacao;
begin
  if tg_table_name = 'avaliacao' then
    if old.status <> 'rascunho' then
      -- Única mudança aceita: marcar como substituída por uma correção.
      if not (old.status = 'assinada' and new.status = 'substituida'
              and new.anamnese = old.anamnese and new.assinada_em = old.assinada_em) then
        raise exception 'Avaliação assinada não pode ser alterada; crie uma correção'
          using errcode = 'P0001', hint = 'AVALIACAO_ASSINADA';
      end if;
    end if;
    new.atualizada_em := now();
    return new;
  end if;
  select status into v_status from saude.avaliacao
   where id = coalesce(new.avaliacao_id, old.avaliacao_id);
  if v_status is distinct from 'rascunho' then
    raise exception 'Avaliação assinada não pode ser alterada; crie uma correção'
      using errcode = 'P0001', hint = 'AVALIACAO_ASSINADA';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger travar_avaliacao before update on saude.avaliacao
  for each row execute function saude.travar_assinada();
create trigger travar_resposta before insert or update or delete on saude.avaliacao_resposta
  for each row execute function saude.travar_assinada();
create trigger travar_resultado before insert or update or delete on saude.avaliacao_resultado
  for each row execute function saude.travar_assinada();

-- ---------------------------------------------------------------------------
-- RLS: ligada e sem políticas para usuários = nenhum acesso direto.
-- ---------------------------------------------------------------------------

alter table saude.anamnese_modelo     enable row level security;
alter table saude.anamnese_envio      enable row level security;
alter table saude.avaliacao           enable row level security;
alter table saude.avaliacao_resposta  enable row level security;
alter table saude.avaliacao_resultado enable row level security;
alter table saude.liberacao_medica    enable row level security;
alter table saude.alerta_seguranca    enable row level security;
alter table saude.interrupcao_teste   enable row level security;

grant all on saude.anamnese_modelo, saude.anamnese_envio, saude.avaliacao, saude.avaliacao_resposta,
             saude.avaliacao_resultado, saude.liberacao_medica, saude.alerta_seguranca,
             saude.interrupcao_teste to service_role;

-- Modelos de anamnese não são dados pessoais: leitura direta para quem lê o catálogo.
grant select on saude.anamnese_modelo to authenticated;
create policy modelo_ler on saude.anamnese_modelo for select to authenticated
  using (saude.pode_ler_catalogo() and (compartilhado or criado_por = auth.uid() or core.eh_admin()));

-- ---------------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------------

-- Consentimento de outra pessoa só é visível para o admin e para o profissional
-- responsável (antes, qualquer usuário logado podia consultar).
create or replace function core.tem_consentimento(p_tipo core.tipo_documento, p_usuario uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (p_usuario = auth.uid() or core.eh_admin() or core.eh_profissional_do_aluno(p_usuario))
     and exists (
       select 1 from core.consentimento c
       join core.documento_legal d on d.id = c.documento_id
       where c.usuario_id = p_usuario and c.tipo = p_tipo
         and c.revogado_em is null and d.vigente
     )
$$;

create or replace function saude.registrar_acesso(
  p_titular uuid, p_recurso text, p_recurso_id uuid, p_acao text)
returns void
language sql security definer set search_path = ''
as $$
  insert into saude.log_acesso_saude (ator_id, titular_id, recurso, recurso_id, acao)
  values (auth.uid(), p_titular, p_recurso, p_recurso_id, p_acao)
$$;
revoke execute on function saude.registrar_acesso(uuid, text, uuid, text) from public, anon, authenticated;

-- Profissional ativo e responsável pelo aluno.
create or replace function saude.exigir_profissional_do_aluno(p_aluno uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501', hint = 'CREF_INATIVO';
  end if;
  if not core.eh_profissional_do_aluno(p_aluno) then
    raise exception 'Aluno não vinculado a este profissional' using errcode = '42501', hint = 'SEM_VINCULO';
  end if;
  if not core.tem_consentimento('consentimento_saude', p_aluno) then
    raise exception 'O aluno não autorizou o tratamento de dados de saúde'
      using errcode = 'P0001', hint = 'SEM_CONSENTIMENTO_SAUDE';
  end if;
end;
$$;
revoke execute on function saude.exigir_profissional_do_aluno(uuid) from public, anon, authenticated;

-- Rascunho do próprio profissional (para escrever).
create or replace function saude.exigir_rascunho_proprio(p_avaliacao uuid)
returns saude.avaliacao
language plpgsql stable security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  select * into v from saude.avaliacao where id = p_avaliacao;
  if not found then
    raise exception 'Avaliação não encontrada' using errcode = 'P0002';
  end if;
  if v.profissional_id <> auth.uid() then
    raise exception 'Só o profissional que abriu a avaliação pode alterá-la' using errcode = '42501';
  end if;
  perform saude.exigir_profissional_do_aluno(v.aluno_id);
  if v.status <> 'rascunho' then
    raise exception 'Avaliação assinada não pode ser alterada; crie uma correção'
      using errcode = 'P0001', hint = 'AVALIACAO_ASSINADA';
  end if;
  return v;
end;
$$;
revoke execute on function saude.exigir_rascunho_proprio(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Anamnese: envio, resposta, revisão, leitura
-- ---------------------------------------------------------------------------

create or replace function saude.enviar_anamnese(p_aluno uuid, p_modelo uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform saude.exigir_profissional_do_aluno(p_aluno);
  if not exists (select 1 from saude.anamnese_modelo m where m.id = p_modelo and not m.arquivado
                 and (m.compartilhado or m.criado_por = auth.uid())) then
    raise exception 'Modelo de anamnese indisponível' using errcode = 'P0002';
  end if;
  insert into saude.anamnese_envio (aluno_id, profissional_id, modelo_id)
  values (p_aluno, auth.uid(), p_modelo)
  returning id into v_id;
  perform saude.registrar_acesso(p_aluno, 'anamnese_envio', v_id, 'criar');
  return v_id;
end;
$$;

-- "sim" em qualquer pergunta marcada como PAR-Q.
create or replace function saude.parq_algum_sim(p_modelo uuid, p_respostas jsonb)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(bool_or((p_respostas ->> (q ->> 'codigo')) = 'sim'), false)
  from saude.anamnese_modelo m, jsonb_array_elements(m.perguntas) q
  where m.id = p_modelo and coalesce((q ->> 'parq')::boolean, false)
$$;
revoke execute on function saude.parq_algum_sim(uuid, jsonb) from public, anon, authenticated;

create or replace function saude.validar_respostas(p_modelo uuid, p_respostas jsonb)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_faltando text;
begin
  if jsonb_typeof(p_respostas) <> 'object' then
    raise exception 'Respostas inválidas' using errcode = '22023';
  end if;
  select string_agg(q ->> 'texto', '; ')
    into v_faltando
    from saude.anamnese_modelo m, jsonb_array_elements(m.perguntas) q
   where m.id = p_modelo
     and coalesce((q ->> 'obrigatoria')::boolean, false)
     and coalesce(nullif(trim(p_respostas ->> (q ->> 'codigo')), ''), null) is null;
  if v_faltando is not null then
    raise exception 'Responda: %', v_faltando using errcode = 'P0001', hint = 'RESPOSTA_OBRIGATORIA';
  end if;
end;
$$;
revoke execute on function saude.validar_respostas(uuid, jsonb) from public, anon, authenticated;

-- O aluno responde a anamnese enviada a ele.
create or replace function saude.responder_anamnese(
  p_envio uuid, p_respostas jsonb, p_preparo_confirmado boolean default false)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.anamnese_envio;
  v_sim boolean;
begin
  select * into v from saude.anamnese_envio where id = p_envio;
  if not found or v.aluno_id <> auth.uid() then
    raise exception 'Anamnese não encontrada' using errcode = 'P0002';
  end if;
  if v.status not in ('enviada', 'respondida') then
    raise exception 'Esta anamnese já foi revisada pelo profissional' using errcode = 'P0001';
  end if;
  perform saude.validar_respostas(v.modelo_id, p_respostas);
  v_sim := saude.parq_algum_sim(v.modelo_id, p_respostas);
  update saude.anamnese_envio
     set respostas = p_respostas, parq_algum_sim = v_sim, status = 'respondida',
         respondida_em = now(), preparo_confirmado = p_preparo_confirmado
   where id = p_envio;
  perform saude.registrar_acesso(v.aluno_id, 'anamnese_envio', p_envio, 'alterar');
  return v_sim;
end;
$$;

-- O profissional revisa e completa as respostas.
create or replace function saude.revisar_anamnese(p_envio uuid, p_respostas jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.anamnese_envio;
  v_sim boolean;
begin
  select * into v from saude.anamnese_envio where id = p_envio;
  if not found then
    raise exception 'Anamnese não encontrada' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(v.aluno_id);
  perform saude.validar_respostas(v.modelo_id, p_respostas);
  v_sim := saude.parq_algum_sim(v.modelo_id, p_respostas);
  update saude.anamnese_envio
     set respostas = p_respostas, parq_algum_sim = v_sim, status = 'revisada',
         revisada_em = now(), revisada_por = auth.uid(),
         respondida_em = coalesce(respondida_em, now())
   where id = p_envio;
  perform saude.registrar_acesso(v.aluno_id, 'anamnese_envio', p_envio, 'alterar');
  return v_sim;
end;
$$;

-- Lista de anamneses: o aluno vê as suas; o profissional vê as dos alunos dele.
create or replace function saude.listar_anamneses(p_aluno uuid default null)
returns table (id uuid, aluno_id uuid, aluno_nome text, modelo_nome text, tipo saude.tipo_anamnese,
               status saude.status_envio, parq_algum_sim boolean, enviada_em timestamptz,
               respondida_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if p_aluno is not null and p_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(p_aluno);
    perform saude.registrar_acesso(p_aluno, 'anamnese_envio', null, 'ler');
  end if;
  return query
  select e.id, e.aluno_id, u.nome, m.nome, m.tipo, e.status, e.parq_algum_sim, e.enviada_em, e.respondida_em
    from saude.anamnese_envio e
    join saude.anamnese_modelo m on m.id = e.modelo_id
    join core.usuario u on u.id = e.aluno_id
   where e.status <> 'cancelada'
     and case
       when p_aluno is null then e.aluno_id = auth.uid()
         or (e.profissional_id = auth.uid() and core.eh_profissional_do_aluno(e.aluno_id))
       else e.aluno_id = p_aluno
     end
   order by e.enviada_em desc;
end;
$$;

create or replace function saude.ler_anamnese(p_envio uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.anamnese_envio;
  r jsonb;
begin
  select * into v from saude.anamnese_envio where id = p_envio;
  if not found then
    raise exception 'Anamnese não encontrada' using errcode = 'P0002';
  end if;
  if v.aluno_id <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v.aluno_id);
  end if;
  select jsonb_build_object(
           'id', v.id, 'aluno_id', v.aluno_id, 'status', v.status, 'respostas', v.respostas,
           'parq_algum_sim', v.parq_algum_sim, 'preparo_confirmado', v.preparo_confirmado,
           'enviada_em', v.enviada_em, 'respondida_em', v.respondida_em, 'revisada_em', v.revisada_em,
           'modelo', jsonb_build_object('id', m.id, 'nome', m.nome, 'tipo', m.tipo, 'perguntas', m.perguntas))
    into r
    from saude.anamnese_modelo m where m.id = v.modelo_id;
  perform saude.registrar_acesso(v.aluno_id, 'anamnese_envio', p_envio, 'ler');
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Avaliação
-- ---------------------------------------------------------------------------

create or replace function saude.criar_avaliacao(
  p_aluno uuid,
  p_bateria text default null,
  p_origem saude.origem_avaliacao default 'presencial',
  p_anamnese_envio uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno core.usuario;
  v_id uuid;
  v_protocolos text[] := '{}';
  v_anamnese jsonb := '{}'::jsonb;
begin
  perform saude.exigir_profissional_do_aluno(p_aluno);
  select * into v_aluno from core.usuario where id = p_aluno;
  if p_bateria is not null then
    select b.protocolos_composicao into v_protocolos from saude.bateria b
     where b.codigo = p_bateria and b.ativa;
    if not found then
      raise exception 'Bateria inexistente ou inativa' using errcode = 'P0002';
    end if;
  end if;
  -- Reaproveita a anamnese da última avaliação (o profissional só confirma).
  select a.anamnese into v_anamnese from saude.avaliacao a
   where a.aluno_id = p_aluno and a.status = 'assinada'
   order by a.assinada_em desc limit 1;
  insert into saude.avaliacao
    (aluno_id, profissional_id, origem, bateria_codigo, protocolos_composicao,
     anamnese_envio_id, anamnese, sexo, idade)
  values
    (p_aluno, auth.uid(), p_origem, p_bateria, coalesce(v_protocolos, '{}'),
     p_anamnese_envio, coalesce(v_anamnese, '{}'::jsonb), v_aluno.sexo,
     core.idade(v_aluno.data_nascimento))
  returning id into v_id;
  perform saude.registrar_acesso(p_aluno, 'avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

-- Atualiza configuração e bloco 1 do rascunho.
create or replace function saude.atualizar_avaliacao(
  p_avaliacao uuid,
  p_anamnese jsonb default null,
  p_protocolos text[] default null,
  p_conversao text default null,
  p_meta_percentual_gordura numeric default null,
  p_observacoes text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if p_protocolos is not null and exists (
    select 1 from unnest(p_protocolos) c
    where not exists (select 1 from saude.protocolo_composicao p where p.codigo = c and p.ativo)
  ) then
    raise exception 'Use apenas protocolos aprovados pelo responsável técnico' using errcode = 'P0001';
  end if;
  update saude.avaliacao
     set anamnese = coalesce(p_anamnese, anamnese),
         protocolos_composicao = coalesce(p_protocolos, protocolos_composicao),
         conversao_densidade = coalesce(p_conversao, conversao_densidade),
         meta_percentual_gordura = coalesce(p_meta_percentual_gordura, meta_percentual_gordura),
         observacoes = coalesce(p_observacoes, observacoes)
   where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Grava as respostas de um teste (substitui as do teste) e os resultados
-- calculados pelo motor. respostas: [{campo, lado, tentativa, valor, unidade, confirmado}]
-- resultados: [{codigo, valor, unidade, protocolo, protocolo_versao, formula, detalhes}]
create or replace function saude.salvar_teste(
  p_avaliacao uuid,
  p_teste text,
  p_respostas jsonb,
  p_resultados jsonb default '[]'::jsonb,
  p_motor_versao text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_teste saude.protocolo_teste;
  r jsonb;
  v_campo jsonb;
  v_valor numeric;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  select * into v_teste from saude.protocolo_teste where codigo = p_teste;
  if not found then
    raise exception 'Teste desconhecido: %', p_teste using errcode = 'P0002';
  end if;
  if not v_teste.ativo then
    raise exception 'Teste ainda não aprovado pelo responsável técnico: %', v_teste.nome
      using errcode = 'P0001', hint = 'TESTE_INATIVO';
  end if;
  if v_teste.maximo and exists (
    select 1 from saude.alerta_seguranca a where a.avaliacao_id = p_avaliacao and a.liberacao_id is null
  ) then
    raise exception 'Encaminhar para avaliação médica antes de testes de esforço'
      using errcode = 'P0001', hint = 'BLOQUEIO_SEGURANCA';
  end if;

  delete from saude.avaliacao_resposta where avaliacao_id = p_avaliacao and teste_codigo = p_teste;
  for r in select * from jsonb_array_elements(coalesce(p_respostas, '[]'::jsonb)) loop
    select c into v_campo from jsonb_array_elements(v_teste.campos) c where c ->> 'codigo' = r ->> 'campo';
    if v_campo is null then
      raise exception 'Campo % não pertence ao teste %', r ->> 'campo', p_teste using errcode = '22023';
    end if;
    v_valor := (r ->> 'valor')::numeric;
    if (v_valor < (v_campo -> 'faixa' ->> 'min')::numeric or v_valor > (v_campo -> 'faixa' ->> 'max')::numeric)
       and not coalesce((r ->> 'confirmado')::boolean, false) then
      raise exception '% fora da faixa esperada; confirme o valor', v_campo ->> 'rotulo'
        using errcode = 'P0001', hint = 'FORA_DA_FAIXA';
    end if;
    insert into saude.avaliacao_resposta
      (avaliacao_id, teste_codigo, campo_codigo, lado, tentativa, valor, unidade, fora_da_faixa_confirmado)
    values
      (p_avaliacao, p_teste, r ->> 'campo', coalesce(r ->> 'lado', ''),
       coalesce((r ->> 'tentativa')::smallint, 1), v_valor, coalesce(v_campo ->> 'unidade', ''),
       coalesce((r ->> 'confirmado')::boolean, false));
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_resultados, '[]'::jsonb)) loop
    insert into saude.avaliacao_resultado
      (avaliacao_id, codigo, valor, unidade, protocolo_codigo, protocolo_versao, formula, motor_versao, detalhes)
    values
      (p_avaliacao, r ->> 'codigo', (r ->> 'valor')::numeric, coalesce(r ->> 'unidade', ''),
       coalesce(r ->> 'protocolo', ''), (r ->> 'protocolo_versao')::integer, r ->> 'formula',
       coalesce(p_motor_versao, 'desconhecida'), coalesce(r -> 'detalhes', '{}'::jsonb))
    on conflict (avaliacao_id, codigo, protocolo_codigo) do update
      set valor = excluded.valor, unidade = excluded.unidade, protocolo_versao = excluded.protocolo_versao,
          formula = excluded.formula, motor_versao = excluded.motor_versao,
          detalhes = excluded.detalhes, calculado_em = now();
  end loop;

  update saude.avaliacao set motor_versao = coalesce(p_motor_versao, motor_versao) where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Recalcula os alertas de segurança a partir dos dados da avaliação:
-- PAR-Q com "sim", dor no peito e pressão (média) na faixa de hipertensão
-- da tabela normativa de pressão.
create or replace function saude.atualizar_alertas(p_avaliacao uuid)
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_parq boolean := false;
  v_pas numeric;
  v_pad numeric;
  v_hipertensao boolean := false;
  v_dor boolean := false;
  v_liberacao uuid;
  v_motivos text[] := '{}';
  m text;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if v.anamnese_envio_id is not null then
    select coalesce(e.parq_algum_sim, false), (e.respostas ->> 'parq_dor_peito') = 'sim'
      into v_parq, v_dor
      from saude.anamnese_envio e where e.id = v.anamnese_envio_id;
  end if;
  v_parq := v_parq or coalesce((v.anamnese ->> 'parq_algum_sim')::boolean, false);
  select avg(valor) into v_pas from saude.avaliacao_resposta
   where avaliacao_id = p_avaliacao and campo_codigo = 'pas';
  select avg(valor) into v_pad from saude.avaliacao_resposta
   where avaliacao_id = p_avaliacao and campo_codigo = 'pad';
  if v_pas is not null or v_pad is not null then
    select coalesce(bool_or((f ->> 'hipertensao')::boolean
             and (round(coalesce(v_pas, 0)) >= (f ->> 'pasMin')::numeric
                  or round(coalesce(v_pad, 0)) >= (f ->> 'padMin')::numeric)), false)
      into v_hipertensao
      from saude.tabela_normativa t, jsonb_array_elements(t.faixas) f
     where t.codigo = 'pressao_arterial';
  end if;

  if v_parq then v_motivos := array_append(v_motivos, 'parq_positivo'); end if;
  if coalesce(v_dor, false) or coalesce((v.anamnese ->> 'dor_no_peito')::boolean, false) then v_motivos := array_append(v_motivos, 'dor_no_peito'); end if;
  if v_hipertensao then v_motivos := array_append(v_motivos, 'pressao_hipertensao'); end if;

  -- Liberação médica mais recente do aluno (vale para os alertas abertos).
  select id into v_liberacao from saude.liberacao_medica
   where aluno_id = v.aluno_id order by data_liberacao desc, registrado_em desc limit 1;

  delete from saude.alerta_seguranca where avaliacao_id = p_avaliacao and not (motivo = any (v_motivos));
  foreach m in array v_motivos loop
    insert into saude.alerta_seguranca (avaliacao_id, motivo, mensagem, liberacao_id)
    values (p_avaliacao, m, 'Encaminhar para avaliação médica antes de testes de esforço', v_liberacao)
    on conflict (avaliacao_id, motivo) do update set liberacao_id = coalesce(saude.alerta_seguranca.liberacao_id, excluded.liberacao_id);
  end loop;
  return v_motivos;
end;
$$;

create or replace function saude.registrar_liberacao_medica(
  p_avaliacao uuid, p_data date, p_medico text, p_crm text, p_documento_path text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_id uuid;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  insert into saude.liberacao_medica
    (aluno_id, avaliacao_id, data_liberacao, medico_nome, crm, documento_path, registrado_por)
  values
    (v.aluno_id, p_avaliacao, p_data, trim(p_medico),
     upper(regexp_replace(p_crm, '[\s.\-]', '', 'g')), p_documento_path, auth.uid())
  returning id into v_id;
  update saude.alerta_seguranca set liberacao_id = v_id where avaliacao_id = p_avaliacao and liberacao_id is null;
  perform saude.registrar_acesso(v.aluno_id, 'liberacao_medica', v_id, 'criar');
  return v_id;
end;
$$;

create or replace function saude.registrar_interrupcao(
  p_avaliacao uuid, p_teste text, p_motivo text, p_observacao text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  insert into saude.interrupcao_teste (avaliacao_id, teste_codigo, motivo, observacao)
  values (p_avaliacao, p_teste, p_motivo, p_observacao);
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Assinatura: grava nome, CREF e data; depois disso a avaliação trava.
create or replace function saude.assinar_avaliacao(p_avaliacao uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_nome text;
  v_cref text;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if not exists (select 1 from saude.avaliacao_resposta where avaliacao_id = p_avaliacao)
     and v.anamnese = '{}'::jsonb then
    raise exception 'Avaliação vazia não pode ser assinada' using errcode = 'P0001';
  end if;
  select u.nome, p.cref || '/' || p.cref_uf into v_nome, v_cref
    from core.usuario u join core.profissional p on p.usuario_id = u.id
   where u.id = auth.uid();
  update saude.avaliacao
     set status = 'assinada', assinada_em = now(), assinada_por = auth.uid(),
         assinatura_nome = v_nome, assinatura_cref = v_cref
   where id = p_avaliacao;
  if v.versao_anterior_id is not null then
    update saude.avaliacao set status = 'substituida' where id = v.versao_anterior_id and status = 'assinada';
  end if;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Correção de uma avaliação assinada: nova versão em rascunho com os mesmos dados.
create or replace function saude.corrigir_avaliacao(p_avaliacao uuid, p_motivo text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_id uuid;
begin
  select * into v from saude.avaliacao where id = p_avaliacao;
  if not found then
    raise exception 'Avaliação não encontrada' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(v.aluno_id);
  if v.status <> 'assinada' then
    raise exception 'Só uma avaliação assinada pode ser corrigida' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Informe o motivo da correção' using errcode = 'P0001';
  end if;
  insert into saude.avaliacao
    (aluno_id, profissional_id, origem, bateria_codigo, protocolos_composicao, conversao_densidade,
     anamnese_envio_id, anamnese, sexo, idade, meta_percentual_gordura, observacoes,
     versao, versao_anterior_id, motivo_correcao, motor_versao, criada_em)
  values
    (v.aluno_id, auth.uid(), v.origem, v.bateria_codigo, v.protocolos_composicao, v.conversao_densidade,
     v.anamnese_envio_id, v.anamnese, v.sexo, v.idade, v.meta_percentual_gordura, v.observacoes,
     v.versao + 1, v.id, trim(p_motivo), v.motor_versao, v.criada_em)
  returning id into v_id;
  insert into saude.avaliacao_resposta
    (avaliacao_id, teste_codigo, campo_codigo, lado, tentativa, valor, unidade, fora_da_faixa_confirmado)
  select v_id, teste_codigo, campo_codigo, lado, tentativa, valor, unidade, fora_da_faixa_confirmado
    from saude.avaliacao_resposta where avaliacao_id = p_avaliacao;
  insert into saude.avaliacao_resultado
    (avaliacao_id, codigo, valor, unidade, protocolo_codigo, protocolo_versao, formula, motor_versao, detalhes)
  select v_id, codigo, valor, unidade, protocolo_codigo, protocolo_versao, formula, motor_versao, detalhes
    from saude.avaliacao_resultado where avaliacao_id = p_avaliacao;
  insert into saude.alerta_seguranca (avaliacao_id, motivo, mensagem, liberacao_id)
  select v_id, motivo, mensagem, liberacao_id from saude.alerta_seguranca where avaliacao_id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

-- Leitura completa de uma avaliação (com log). O aluno só lê avaliações assinadas.
create or replace function saude.ler_avaliacao(p_avaliacao uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  r jsonb;
begin
  select * into v from saude.avaliacao where id = p_avaliacao;
  if not found then
    raise exception 'Avaliação não encontrada' using errcode = 'P0002';
  end if;
  if v.aluno_id = auth.uid() then
    if v.status = 'rascunho' then
      raise exception 'Avaliação ainda não assinada' using errcode = 'P0002';
    end if;
  else
    perform saude.exigir_profissional_do_aluno(v.aluno_id);
  end if;
  select to_jsonb(v) || jsonb_build_object(
    'aluno_nome', (select nome from core.usuario where id = v.aluno_id),
    'respostas', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id' order by x.teste_codigo, x.campo_codigo, x.lado, x.tentativa)
                             from saude.avaliacao_resposta x where x.avaliacao_id = v.id), '[]'::jsonb),
    'resultados', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id' order by x.codigo, x.protocolo_codigo)
                              from saude.avaliacao_resultado x where x.avaliacao_id = v.id), '[]'::jsonb),
    'alertas', coalesce((select jsonb_agg(jsonb_build_object('motivo', a.motivo, 'mensagem', a.mensagem,
                                   'liberado', a.liberacao_id is not null))
                           from saude.alerta_seguranca a where a.avaliacao_id = v.id), '[]'::jsonb),
    'interrupcoes', coalesce((select jsonb_agg(to_jsonb(i) - 'avaliacao_id')
                                from saude.interrupcao_teste i where i.avaliacao_id = v.id), '[]'::jsonb)
  ) into r;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'ler');
  return r;
end;
$$;

create or replace function saude.listar_avaliacoes(p_aluno uuid default null)
returns table (id uuid, aluno_id uuid, aluno_nome text, status saude.status_avaliacao, origem saude.origem_avaliacao,
               bateria_codigo text, versao integer, criada_em timestamptz, assinada_em timestamptz,
               assinatura_nome text, assinatura_cref text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'avaliacao', null, 'ler');
  return query
  select a.id, a.aluno_id, u.nome, a.status, a.origem, a.bateria_codigo, a.versao, a.criada_em,
         a.assinada_em, a.assinatura_nome, a.assinatura_cref
    from saude.avaliacao a join core.usuario u on u.id = a.aluno_id
   where a.aluno_id = v_aluno
     and (v_aluno <> auth.uid() or a.status = 'assinada')
   order by a.criada_em desc, a.versao desc;
end;
$$;

-- Alunos do profissional logado (dados mínimos para a lista).
create or replace function saude.meus_alunos()
returns table (aluno_id uuid, nome text, sexo core.sexo, idade integer, consentimento_saude boolean,
               ultima_avaliacao timestamptz, anamneses_pendentes integer)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501';
  end if;
  return query
  select u.id, u.nome, u.sexo, core.idade(u.data_nascimento),
         core.tem_consentimento('consentimento_saude', u.id),
         (select max(a.assinada_em) from saude.avaliacao a where a.aluno_id = u.id and a.status = 'assinada'),
         (select count(*)::int from saude.anamnese_envio e where e.aluno_id = u.id and e.status = 'respondida')
    from core.vinculo_aluno_profissional vp
    join core.usuario u on u.id = vp.aluno_id
   where vp.profissional_id = auth.uid() and vp.fim is null
   order by u.nome;
end;
$$;

grant execute on function
  saude.enviar_anamnese(uuid, uuid),
  saude.responder_anamnese(uuid, jsonb, boolean),
  saude.revisar_anamnese(uuid, jsonb),
  saude.listar_anamneses(uuid),
  saude.ler_anamnese(uuid),
  saude.criar_avaliacao(uuid, text, saude.origem_avaliacao, uuid),
  saude.atualizar_avaliacao(uuid, jsonb, text[], text, numeric, text),
  saude.salvar_teste(uuid, text, jsonb, jsonb, text),
  saude.atualizar_alertas(uuid),
  saude.registrar_liberacao_medica(uuid, date, text, text, text),
  saude.registrar_interrupcao(uuid, text, text, text),
  saude.assinar_avaliacao(uuid),
  saude.corrigir_avaliacao(uuid, text),
  saude.ler_avaliacao(uuid),
  saude.listar_avaliacoes(uuid),
  saude.meus_alunos()
to authenticated;

-- Funções de leitura/escrita de saúde ficam fora do alcance de visitantes.
revoke execute on all functions in schema saude from anon;
