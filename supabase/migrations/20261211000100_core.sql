-- SHAPE PRO — Etapa 0: núcleo (usuários, perfis, profissionais, lojas, planos,
-- assinaturas, documentos legais, consentimentos e auditoria).
--
-- Convenções:
--   * Cada área de dados tem o próprio schema. Dados de saúde ficam em `saude`
--     (criado aqui, preenchido a partir da etapa 2) e nunca são lidos por
--     atendente ou marketing.
--   * Toda tabela tem Row Level Security ligada. O app nunca usa service_role
--     no navegador.
--   * Valores em dinheiro são guardados em centavos (integer).

create extension if not exists pgcrypto;

create schema if not exists core;
create schema if not exists saude;

grant usage on schema core to anon, authenticated, service_role;
grant usage on schema saude to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type core.papel as enum (
  'cliente', 'profissional', 'nutricionista', 'medico', 'atendente', 'admin'
);

create type core.sexo as enum ('masculino', 'feminino');

create type core.status_cref as enum ('pendente', 'ativo', 'suspenso');

create type core.periodicidade as enum ('avulsa', 'mensal', 'anual');

create type core.status_assinatura as enum (
  'pendente', 'ativa', 'inadimplente', 'cancelada', 'expirada'
);

create type core.origem_assinatura as enum ('manual', 'gateway');

create type core.tipo_documento as enum (
  'termos_uso',
  'politica_privacidade',
  'consentimento_saude',
  'consentimento_fotos',
  'marketing',
  'autorizacao_imagem'
);

-- ---------------------------------------------------------------------------
-- Usuários
-- ---------------------------------------------------------------------------

create table core.usuario (
  id               uuid primary key references auth.users (id) on delete cascade,
  nome             text not null check (length(trim(nome)) >= 2),
  email            text,
  telefone         text,
  data_nascimento  date not null,
  sexo             core.sexo not null,
  papel            core.papel not null default 'cliente',
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);

comment on column core.usuario.sexo is
  'Sexo biológico, usado apenas pelas equações de avaliação física.';

create table core.profissional (
  usuario_id     uuid primary key references core.usuario (id) on delete cascade,
  cref           text not null check (cref ~ '^[0-9]{1,6}-[GP]$'),
  cref_uf        char(2) not null check (cref_uf ~ '^[A-Z]{2}$'),
  cref_status    core.status_cref not null default 'pendente',
  verificado_por uuid references core.usuario (id),
  verificado_em  timestamptz,
  limite_alunos  integer not null default 60 check (limite_alunos > 0),
  criado_em      timestamptz not null default now(),
  unique (cref, cref_uf)
);

comment on column core.profissional.cref is
  'Número do CREF no formato 000000-G (graduado) ou 000000-P (provisionado).';

create table core.vinculo_aluno_profissional (
  id              uuid primary key default gen_random_uuid(),
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  profissional_id uuid not null references core.profissional (usuario_id),
  inicio          timestamptz not null default now(),
  fim             timestamptz,
  criado_por      uuid references core.usuario (id)
);

-- Um aluno tem no máximo um profissional responsável ativo.
create unique index vinculo_um_ativo_por_aluno
  on core.vinculo_aluno_profissional (aluno_id) where fim is null;

create table core.loja (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  cidade     text,
  uf         char(2),
  ativa      boolean not null default true,
  criado_em  timestamptz not null default now()
);

create table core.atendente_loja (
  usuario_id uuid not null references core.usuario (id) on delete cascade,
  loja_id    uuid not null references core.loja (id) on delete cascade,
  primary key (usuario_id, loja_id)
);

-- ---------------------------------------------------------------------------
-- Planos e assinaturas
-- ---------------------------------------------------------------------------

create table core.plano (
  id                          uuid primary key default gen_random_uuid(),
  codigo                      text not null unique check (codigo ~ '^[a-z_]+$'),
  nome                        text not null,
  descricao                   text not null default '',
  preco_avulso_centavos       integer check (preco_avulso_centavos >= 0),
  preco_mensal_centavos       integer check (preco_mensal_centavos >= 0),
  preco_anual_mensal_centavos integer check (preco_anual_mensal_centavos >= 0),
  dias_acesso_avulso          integer check (dias_acesso_avulso > 0),
  inclui_chat                 boolean not null default false,
  inclui_teleconsulta         boolean not null default false,
  desconto_membro_pct         numeric(5, 2) not null default 0
                                check (desconto_membro_pct between 0 and 100),
  ordem                       integer not null default 0,
  ativo                       boolean not null default true,
  atualizado_em               timestamptz not null default now(),
  check (
    preco_avulso_centavos is not null
    or preco_mensal_centavos is not null
    or preco_anual_mensal_centavos is not null
  )
);

comment on column core.plano.preco_anual_mensal_centavos is
  'Valor mensal equivalente no compromisso anual (ex.: 9900 = R$ 99/mês).';

create table core.assinatura (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references core.usuario (id) on delete cascade,
  plano_id       uuid not null references core.plano (id),
  periodicidade  core.periodicidade not null,
  status         core.status_assinatura not null default 'pendente',
  origem         core.origem_assinatura not null,
  inicio         timestamptz not null default now(),
  fim            timestamptz,
  gateway_ref    text,
  ativado_por    uuid references core.usuario (id),
  observacao     text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  check (fim is null or fim >= inicio),
  check (origem <> 'manual' or ativado_por is not null)
);

-- No máximo uma assinatura ativa por usuário.
create unique index assinatura_uma_ativa_por_usuario
  on core.assinatura (usuario_id) where status = 'ativa';

create table core.pagamento (
  id             uuid primary key default gen_random_uuid(),
  assinatura_id  uuid not null references core.assinatura (id) on delete cascade,
  valor_centavos integer not null check (valor_centavos >= 0),
  metodo         text not null check (metodo in ('pix', 'cartao', 'boleto', 'manual', 'credito_avaliacao')),
  status         text not null check (status in ('pendente', 'pago', 'estornado', 'falhou')),
  gateway_ref    text,
  pago_em        timestamptz,
  criado_em      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Documentos legais e consentimentos (LGPD)
-- ---------------------------------------------------------------------------

create table core.documento_legal (
  id            uuid primary key default gen_random_uuid(),
  tipo          core.tipo_documento not null,
  versao        text not null,
  titulo        text not null,
  conteudo      text not null,
  obrigatorio   boolean not null default false,
  vigente       boolean not null default false,
  publicado_em  timestamptz not null default now(),
  unique (tipo, versao)
);

-- Só uma versão vigente por tipo.
create unique index documento_um_vigente_por_tipo
  on core.documento_legal (tipo) where vigente;

create table core.consentimento (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references core.usuario (id) on delete cascade,
  documento_id  uuid not null references core.documento_legal (id),
  tipo          core.tipo_documento not null,
  versao        text not null,
  registrado_em timestamptz not null default now(),
  ip            inet,
  user_agent    text,
  revogado_em   timestamptz
);

comment on table core.consentimento is
  'Registro imutável de aceite. Revogação só pela função core.revogar_consentimento.';

create index consentimento_usuario on core.consentimento (usuario_id, tipo);

-- ---------------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------------

create table core.log_auditoria (
  id         bigint generated always as identity primary key,
  ator_id    uuid,
  acao       text not null,
  alvo_tipo  text not null,
  alvo_id    uuid,
  detalhes   jsonb not null default '{}'::jsonb,
  criado_em  timestamptz not null default now()
);

-- Log de quem acessou dados de saúde. As leituras do schema `saude` passam por
-- funções que gravam aqui (a partir da etapa 2).
create table saude.log_acesso_saude (
  id          bigint generated always as identity primary key,
  ator_id     uuid not null,
  titular_id  uuid not null,
  recurso     text not null,
  recurso_id  uuid,
  acao        text not null check (acao in ('ler', 'criar', 'alterar', 'exportar', 'excluir')),
  criado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Funções auxiliares (security definer: leem papel sem depender de RLS)
-- ---------------------------------------------------------------------------

create or replace function core.papel_atual()
returns core.papel
language sql stable security definer set search_path = ''
as $$
  select papel from core.usuario where id = auth.uid()
$$;

create or replace function core.eh_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select papel = 'admin' from core.usuario where id = auth.uid()), false)
$$;

create or replace function core.eh_profissional_ativo(p_usuario uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from core.profissional p
    join core.usuario u on u.id = p.usuario_id
    where p.usuario_id = p_usuario
      and p.cref_status = 'ativo'
      and u.papel = 'profissional'
  )
$$;

create or replace function core.eh_profissional_do_aluno(p_aluno uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from core.vinculo_aluno_profissional v
    where v.aluno_id = p_aluno
      and v.profissional_id = auth.uid()
      and v.fim is null
  )
$$;

create or replace function core.idade(p_nascimento date, p_em date default current_date)
returns integer
language sql immutable
as $$
  select extract(year from age(p_em, p_nascimento))::integer
$$;

-- Plano da assinatura ativa e vigente do usuário (ou null).
create or replace function core.plano_ativo(p_usuario uuid default auth.uid())
returns table (plano_codigo text, plano_nome text, fim timestamptz,
               inclui_chat boolean, inclui_teleconsulta boolean,
               desconto_membro_pct numeric)
language sql stable security definer set search_path = ''
as $$
  select pl.codigo, pl.nome, a.fim, pl.inclui_chat, pl.inclui_teleconsulta,
         pl.desconto_membro_pct
  from core.assinatura a
  join core.plano pl on pl.id = a.plano_id
  where a.usuario_id = p_usuario
    and a.status = 'ativa'
    and (a.fim is null or a.fim > now())
    and (p_usuario = auth.uid() or core.eh_admin())
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Cadastro: cria o perfil a partir do auth.users e registra os aceites.
-- Bloqueia menores de 18 anos e exige os documentos obrigatórios vigentes.
-- Metadados esperados em raw_user_meta_data:
--   nome, data_nascimento (AAAA-MM-DD), sexo, telefone (opcional),
--   aceites: lista de ids de core.documento_legal aceitos.
-- ---------------------------------------------------------------------------

create or replace function core.ao_criar_usuario_auth()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta        jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nascimento  date;
  v_aceites     uuid[];
  v_faltando    text;
begin
  begin
    v_nascimento := (v_meta ->> 'data_nascimento')::date;
  exception when others then
    raise exception 'data_nascimento inválida' using errcode = '22007';
  end;

  if v_nascimento is null then
    raise exception 'data_nascimento é obrigatória' using errcode = '23502';
  end if;

  if core.idade(v_nascimento) < 18 then
    raise exception 'Cadastro permitido apenas para maiores de 18 anos'
      using errcode = 'P0001', hint = 'MENOR_DE_IDADE';
  end if;

  select coalesce(array_agg(x::uuid), '{}')
    into v_aceites
    from jsonb_array_elements_text(coalesce(v_meta -> 'aceites', '[]'::jsonb)) as x;

  select string_agg(d.tipo::text, ', ')
    into v_faltando
    from core.documento_legal d
   where d.vigente and d.obrigatorio and not (d.id = any (v_aceites));

  if v_faltando is not null then
    raise exception 'Aceite obrigatório pendente: %', v_faltando
      using errcode = 'P0001', hint = 'ACEITE_PENDENTE';
  end if;

  insert into core.usuario (id, nome, email, telefone, data_nascimento, sexo)
  values (
    new.id,
    v_meta ->> 'nome',
    new.email,
    coalesce(v_meta ->> 'telefone', new.phone),
    v_nascimento,
    (v_meta ->> 'sexo')::core.sexo
  );

  insert into core.consentimento (usuario_id, documento_id, tipo, versao)
  select new.id, d.id, d.tipo, d.versao
    from core.documento_legal d
   where d.vigente and d.id = any (v_aceites);

  return new;
end;
$$;

create trigger ao_criar_usuario_auth
  after insert on auth.users
  for each row execute function core.ao_criar_usuario_auth();

-- Aceite posterior (ex.: nova versão dos termos ou opt-in de marketing).
create or replace function core.aceitar_documento(p_documento uuid, p_user_agent text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_doc core.documento_legal;
  v_id  uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  select * into v_doc from core.documento_legal where id = p_documento and vigente;
  if not found then
    raise exception 'Documento não vigente' using errcode = 'P0002';
  end if;
  insert into core.consentimento (usuario_id, documento_id, tipo, versao, user_agent)
  values (auth.uid(), v_doc.id, v_doc.tipo, v_doc.versao, p_user_agent)
  returning id into v_id;
  return v_id;
end;
$$;

-- Revogação: o titular revoga o próprio consentimento a qualquer momento.
-- Termos de uso e política de privacidade não são revogáveis (o caminho é
-- pedir exclusão da conta).
create or replace function core.revogar_consentimento(p_tipo core.tipo_documento)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_qtd integer;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  if p_tipo in ('termos_uso', 'politica_privacidade') then
    raise exception 'Este documento não é revogável; solicite a exclusão da conta'
      using errcode = 'P0001';
  end if;
  update core.consentimento
     set revogado_em = now()
   where usuario_id = auth.uid() and tipo = p_tipo and revogado_em is null;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

create or replace function core.tem_consentimento(p_tipo core.tipo_documento, p_usuario uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from core.consentimento c
    join core.documento_legal d on d.id = c.documento_id
    where c.usuario_id = p_usuario and c.tipo = p_tipo
      and c.revogado_em is null and d.vigente
  )
$$;

-- ---------------------------------------------------------------------------
-- Ações do admin
-- ---------------------------------------------------------------------------

create or replace function core.ativar_assinatura_manual(
  p_usuario       uuid,
  p_plano_codigo  text,
  p_periodicidade core.periodicidade,
  p_dias          integer default null,
  p_observacao    text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_plano core.plano;
  v_dias  integer;
  v_id    uuid;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;

  select * into v_plano from core.plano where codigo = p_plano_codigo and ativo;
  if not found then
    raise exception 'Plano inexistente ou inativo: %', p_plano_codigo using errcode = 'P0002';
  end if;

  v_dias := coalesce(
    p_dias,
    case p_periodicidade
      when 'avulsa' then v_plano.dias_acesso_avulso
      when 'mensal' then 30
      when 'anual'  then 365
    end
  );

  update core.assinatura
     set status = 'cancelada', fim = least(coalesce(fim, now()), now()),
         atualizado_em = now(),
         observacao = coalesce(observacao || ' | ', '') || 'Substituída por ativação manual'
   where usuario_id = p_usuario and status = 'ativa';

  insert into core.assinatura
    (usuario_id, plano_id, periodicidade, status, origem, inicio, fim, ativado_por, observacao)
  values
    (p_usuario, v_plano.id, p_periodicidade, 'ativa', 'manual', now(),
     now() + make_interval(days => v_dias), auth.uid(), p_observacao)
  returning id into v_id;

  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'ativar_assinatura_manual', 'assinatura', v_id,
          jsonb_build_object('usuario', p_usuario, 'plano', p_plano_codigo,
                             'periodicidade', p_periodicidade, 'dias', v_dias));
  return v_id;
end;
$$;

create or replace function core.cancelar_assinatura(p_assinatura uuid, p_motivo text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  update core.assinatura
     set status = 'cancelada', fim = least(coalesce(fim, now()), now()), atualizado_em = now()
   where id = p_assinatura and status in ('ativa', 'pendente', 'inadimplente');
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'cancelar_assinatura', 'assinatura', p_assinatura,
          jsonb_build_object('motivo', p_motivo));
end;
$$;

create or replace function core.definir_status_cref(
  p_profissional uuid, p_status core.status_cref)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  update core.profissional
     set cref_status = p_status,
         verificado_por = auth.uid(),
         verificado_em = now()
   where usuario_id = p_profissional;
  if not found then
    raise exception 'Profissional não encontrado' using errcode = 'P0002';
  end if;
  if p_status = 'ativo' then
    update core.usuario set papel = 'profissional', atualizado_em = now()
     where id = p_profissional and papel = 'cliente';
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'definir_status_cref', 'profissional', p_profissional,
          jsonb_build_object('status', p_status));
end;
$$;

create or replace function core.definir_papel(p_usuario uuid, p_papel core.papel)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if p_usuario = auth.uid() and p_papel <> 'admin' then
    raise exception 'O admin não pode remover o próprio papel de admin' using errcode = 'P0001';
  end if;
  update core.usuario set papel = p_papel, atualizado_em = now() where id = p_usuario;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'definir_papel', 'usuario', p_usuario,
          jsonb_build_object('papel', p_papel));
end;
$$;

-- Vincula aluno a profissional respeitando CREF ativo e limite de alunos.
create or replace function core.vincular_aluno(p_aluno uuid, p_profissional uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_limite integer;
  v_atuais integer;
  v_id     uuid;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if not core.eh_profissional_ativo(p_profissional) then
    raise exception 'Profissional sem CREF ativo' using errcode = 'P0001', hint = 'CREF_INATIVO';
  end if;
  select limite_alunos into v_limite from core.profissional where usuario_id = p_profissional;
  select count(*) into v_atuais from core.vinculo_aluno_profissional
   where profissional_id = p_profissional and fim is null;
  if v_atuais >= v_limite then
    raise exception 'Limite de % alunos atingido', v_limite using errcode = 'P0001', hint = 'LIMITE_ALUNOS';
  end if;
  update core.vinculo_aluno_profissional set fim = now()
   where aluno_id = p_aluno and fim is null;
  insert into core.vinculo_aluno_profissional (aluno_id, profissional_id, criado_por)
  values (p_aluno, p_profissional, auth.uid())
  returning id into v_id;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'vincular_aluno', 'vinculo', v_id,
          jsonb_build_object('aluno', p_aluno, 'profissional', p_profissional));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table core.usuario                     enable row level security;
alter table core.profissional                enable row level security;
alter table core.vinculo_aluno_profissional  enable row level security;
alter table core.loja                        enable row level security;
alter table core.atendente_loja              enable row level security;
alter table core.plano                       enable row level security;
alter table core.assinatura                  enable row level security;
alter table core.pagamento                   enable row level security;
alter table core.documento_legal             enable row level security;
alter table core.consentimento               enable row level security;
alter table core.log_auditoria               enable row level security;
alter table saude.log_acesso_saude           enable row level security;

-- Privilégios de tabela (RLS filtra linhas; grants limitam operações/colunas).
grant select on all tables in schema core to authenticated;
grant select on core.plano, core.documento_legal to anon;
grant update (nome, telefone) on core.usuario to authenticated;
grant insert (usuario_id, cref, cref_uf) on core.profissional to authenticated;
grant insert, update, delete on core.plano, core.loja, core.atendente_loja,
                                core.documento_legal to authenticated;
grant update (limite_alunos) on core.profissional to authenticated;
grant all on all tables in schema core to service_role;
grant all on all tables in schema saude to service_role;
grant select on saude.log_acesso_saude to authenticated;
grant execute on all functions in schema core to authenticated;
revoke execute on function core.ao_criar_usuario_auth() from public, anon, authenticated;

-- usuario
create policy usuario_ler on core.usuario for select to authenticated
  using (id = auth.uid() or core.eh_admin() or core.eh_profissional_do_aluno(id));
create policy usuario_editar_proprio on core.usuario for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- profissional: nome e CREF de profissionais ativos são públicos para usuários
-- logados (o CREF aparece em todo treino).
create policy profissional_ler on core.profissional for select to authenticated
  using (cref_status = 'ativo' or usuario_id = auth.uid() or core.eh_admin());
create policy profissional_solicitar on core.profissional for insert to authenticated
  with check (usuario_id = auth.uid() and cref_status = 'pendente');
create policy profissional_admin_editar on core.profissional for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

-- vínculo
create policy vinculo_ler on core.vinculo_aluno_profissional for select to authenticated
  using (aluno_id = auth.uid() or profissional_id = auth.uid() or core.eh_admin());

-- loja e atendentes
create policy loja_ler on core.loja for select to authenticated using (true);
create policy loja_admin on core.loja for all to authenticated
  using (core.eh_admin()) with check (core.eh_admin());
create policy atendente_ler on core.atendente_loja for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());
create policy atendente_admin on core.atendente_loja for all to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

-- planos: vitrine pública; edição só admin.
create policy plano_ler on core.plano for select to anon, authenticated
  using (ativo or core.eh_admin());
create policy plano_admin on core.plano for all to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

-- assinaturas e pagamentos: titular e admin leem; escrita só por funções
-- (ativação manual) ou service_role (webhook do gateway).
create policy assinatura_ler on core.assinatura for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());
create policy pagamento_ler on core.pagamento for select to authenticated
  using (core.eh_admin() or exists (
    select 1 from core.assinatura a where a.id = assinatura_id and a.usuario_id = auth.uid()));

-- documentos legais: públicos; edição só admin.
create policy documento_ler on core.documento_legal for select to anon, authenticated
  using (true);
create policy documento_admin on core.documento_legal for all to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

-- consentimentos: titular e admin leem; escrita só pelas funções.
create policy consentimento_ler on core.consentimento for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());

-- auditoria: só admin lê; ninguém escreve diretamente.
create policy auditoria_ler on core.log_auditoria for select to authenticated
  using (core.eh_admin());
create policy acesso_saude_ler on saude.log_acesso_saude for select to authenticated
  using (core.eh_admin() or titular_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Gatilhos de manutenção
-- ---------------------------------------------------------------------------

create or replace function core.tocar_atualizado_em()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger usuario_atualizado before update on core.usuario
  for each row execute function core.tocar_atualizado_em();
create trigger plano_atualizado before update on core.plano
  for each row execute function core.tocar_atualizado_em();
create trigger assinatura_atualizada before update on core.assinatura
  for each row execute function core.tocar_atualizado_em();
