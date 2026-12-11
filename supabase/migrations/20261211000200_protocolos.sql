-- SHAPE PRO — Etapa 1: motor de protocolos como dados.
--
-- O catálogo (testes, protocolos de composição, fórmulas, tabelas normativas
-- e baterias) fica no schema `saude`. Não contém dados pessoais, mas segue as
-- regras da área de saúde: atendentes não leem, e só o responsável técnico
-- aprova e ativa protocolos e tabelas.

-- ---------------------------------------------------------------------------
-- Responsável técnico
-- ---------------------------------------------------------------------------

alter table core.profissional
  add column responsavel_tecnico boolean not null default false;

create or replace function core.eh_responsavel_tecnico()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from core.profissional p
    where p.usuario_id = auth.uid() and p.responsavel_tecnico and p.cref_status = 'ativo'
  )
$$;

create or replace function core.definir_responsavel_tecnico(p_profissional uuid, p_valor boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if p_valor and not core.eh_profissional_ativo(p_profissional) then
    raise exception 'O responsável técnico precisa ter CREF ativo' using errcode = 'P0001';
  end if;
  update core.profissional set responsavel_tecnico = p_valor where usuario_id = p_profissional;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'definir_responsavel_tecnico', 'profissional', p_profissional,
          jsonb_build_object('valor', p_valor));
end;
$$;

grant execute on function core.eh_responsavel_tecnico() to authenticated;
grant execute on function core.definir_responsavel_tecnico(uuid, boolean) to authenticated;

-- Quem pode ler o catálogo da área de saúde: todos os usuários logados, exceto atendentes.
create or replace function saude.pode_ler_catalogo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select papel <> 'atendente' from core.usuario where id = auth.uid()), false)
$$;

create or replace function saude.pode_editar_catalogo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select core.eh_admin() or core.eh_responsavel_tecnico()
$$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create type saude.status_validacao as enum ('conferido_com_documento', 'aguardando_validacao_tecnica');

create table saude.protocolo_teste (
  id                uuid primary key default gen_random_uuid(),
  codigo            text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  nome              text not null,
  bloco             smallint not null check (bloco between 1 and 9),
  objetivo          text not null default '',
  materiais         text not null default '',
  instrucoes        text not null default '',
  video_url         text,
  -- [{codigo, rotulo, unidade, faixa:{min,max}, lados, tentativas, regra, opcional, casasDecimais}]
  campos            jsonb not null check (jsonb_typeof(campos) = 'array'),
  -- [{codigo, rotulo, unidade, expressao, referencia}]
  derivadas         jsonb not null default '[]'::jsonb check (jsonb_typeof(derivadas) = 'array'),
  maximo            boolean not null default false,
  exige_experiencia boolean not null default false,
  borg_ao_final     boolean not null default false,
  referencia        text,
  versao            integer not null default 1,
  ativo             boolean not null default false,
  aprovado_por      uuid references core.usuario (id),
  aprovado_em       timestamptz,
  criado_por        uuid references core.usuario (id),
  criado_em         timestamptz not null default now(),
  check (not ativo or aprovado_por is not null)
);

create table saude.protocolo_composicao (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  nome          text not null,
  metodo        text not null check (metodo in ('dobras', 'perimetros')),
  saida         text not null check (saida in ('densidade', 'percentual_gordura')),
  -- [{sexo, idadeMin, idadeMax, dobrasSomadas[], outrasMedidas[], expressao}]
  variantes     jsonb not null check (jsonb_typeof(variantes) = 'array'),
  populacao     text not null,
  referencia    text not null,
  status        saude.status_validacao not null,
  observacao    text,
  versao        integer not null default 1,
  ativo         boolean not null default false,
  aprovado_por  uuid references core.usuario (id),
  aprovado_em   timestamptz,
  atualizado_em timestamptz not null default now(),
  check (not ativo or aprovado_por is not null)
);

-- Histórico imutável de versões de fórmulas: cada resultado de avaliação grava
-- a versão usada, e esta tabela permite reconstruir a equação daquela versão.
create table saude.protocolo_composicao_versao (
  protocolo_codigo text not null,
  versao           integer not null,
  variantes        jsonb not null,
  referencia       text not null,
  aprovado_por     uuid,
  aprovado_em      timestamptz,
  registrado_em    timestamptz not null default now(),
  primary key (protocolo_codigo, versao)
);

create table saude.tabela_normativa (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  indicador     text not null,
  fonte         text not null check (length(trim(fonte)) >= 5),
  -- [{sexo: masculino|feminino|ambos, idadeMin, idadeMax, de, ate, rotulo, ...}]
  faixas        jsonb not null check (jsonb_typeof(faixas) = 'array'),
  observacao    text,
  aprovado_por  uuid references core.usuario (id),
  aprovado_em   timestamptz,
  criado_por    uuid references core.usuario (id),
  criado_em     timestamptz not null default now()
);

create table saude.bateria (
  id                    uuid primary key default gen_random_uuid(),
  codigo                text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  nome                  text not null,
  blocos                smallint[] not null,
  protocolos_composicao text[] not null default '{}',
  observacao            text,
  ativa                 boolean not null default true,
  padrao                boolean not null default false,
  criado_por            uuid references core.usuario (id),
  criado_em             timestamptz not null default now()
);

create table saude.bateria_item (
  bateria_id   uuid not null references saude.bateria (id) on delete cascade,
  teste_codigo text not null references saude.protocolo_teste (codigo) on update cascade,
  ordem        smallint not null,
  primary key (bateria_id, teste_codigo)
);

-- ---------------------------------------------------------------------------
-- Versão: qualquer mudança de equação cria nova versão e exige nova aprovação.
-- ---------------------------------------------------------------------------

create or replace function saude.versionar_composicao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into saude.protocolo_composicao_versao (protocolo_codigo, versao, variantes, referencia)
    values (new.codigo, new.versao, new.variantes, new.referencia);
    return new;
  end if;
  if new.variantes is distinct from old.variantes or new.saida is distinct from old.saida then
    new.versao := old.versao + 1;
    new.ativo := false;
    new.aprovado_por := null;
    new.aprovado_em := null;
    insert into saude.protocolo_composicao_versao (protocolo_codigo, versao, variantes, referencia)
    values (new.codigo, new.versao, new.variantes, new.referencia);
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger versionar_composicao_ins after insert on saude.protocolo_composicao
  for each row execute function saude.versionar_composicao();
create trigger versionar_composicao_upd before update on saude.protocolo_composicao
  for each row execute function saude.versionar_composicao();

create or replace function saude.versionar_teste()
returns trigger
language plpgsql
as $$
begin
  if new.campos is distinct from old.campos or new.derivadas is distinct from old.derivadas then
    new.versao := old.versao + 1;
    new.ativo := false;
    new.aprovado_por := null;
    new.aprovado_em := null;
  end if;
  return new;
end;
$$;

create trigger versionar_teste before update on saude.protocolo_teste
  for each row execute function saude.versionar_teste();

-- Tabela normativa alterada perde a aprovação.
create or replace function saude.reabrir_tabela()
returns trigger
language plpgsql
as $$
begin
  if new.faixas is distinct from old.faixas or new.fonte is distinct from old.fonte then
    new.aprovado_por := null;
    new.aprovado_em := null;
  end if;
  return new;
end;
$$;

create trigger reabrir_tabela before update on saude.tabela_normativa
  for each row execute function saude.reabrir_tabela();

-- ---------------------------------------------------------------------------
-- Aprovação (somente responsável técnico)
-- ---------------------------------------------------------------------------

create or replace function saude.aprovar(p_tipo text, p_codigo text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_responsavel_tecnico() then
    raise exception 'Apenas o responsável técnico aprova protocolos e tabelas' using errcode = '42501';
  end if;
  case p_tipo
    when 'composicao' then
      if exists (
        select 1 from saude.protocolo_composicao p, jsonb_array_elements(p.variantes) v
        where p.codigo = p_codigo and (v ->> 'expressao') is null
      ) then
        raise exception 'Protocolo sem equação cadastrada não pode ser ativado' using errcode = 'P0001';
      end if;
      update saude.protocolo_composicao
         set aprovado_por = auth.uid(), aprovado_em = now(), ativo = true
       where codigo = p_codigo;
      update saude.protocolo_composicao_versao v
         set aprovado_por = auth.uid(), aprovado_em = now()
        from saude.protocolo_composicao p
       where p.codigo = p_codigo and v.protocolo_codigo = p.codigo and v.versao = p.versao;
    when 'teste' then
      update saude.protocolo_teste
         set aprovado_por = auth.uid(), aprovado_em = now(), ativo = true
       where codigo = p_codigo;
    when 'tabela' then
      update saude.tabela_normativa
         set aprovado_por = auth.uid(), aprovado_em = now()
       where codigo = p_codigo;
    else
      raise exception 'Tipo inválido: %', p_tipo using errcode = '22023';
  end case;
  if not found then
    raise exception 'Não encontrado: %', p_codigo using errcode = 'P0002';
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, detalhes)
  values (auth.uid(), 'aprovar_' || p_tipo, p_tipo, jsonb_build_object('codigo', p_codigo));
end;
$$;

-- Desativar não exige RT: admin também pode tirar um protocolo de uso.
create or replace function saude.desativar(p_tipo text, p_codigo text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not saude.pode_editar_catalogo() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  case p_tipo
    when 'composicao' then update saude.protocolo_composicao set ativo = false where codigo = p_codigo;
    when 'teste' then update saude.protocolo_teste set ativo = false where codigo = p_codigo;
    when 'tabela' then update saude.tabela_normativa set aprovado_por = null, aprovado_em = null where codigo = p_codigo;
    else raise exception 'Tipo inválido: %', p_tipo using errcode = '22023';
  end case;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, detalhes)
  values (auth.uid(), 'desativar_' || p_tipo, p_tipo, jsonb_build_object('codigo', p_codigo));
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table saude.protocolo_teste              enable row level security;
alter table saude.protocolo_composicao         enable row level security;
alter table saude.protocolo_composicao_versao  enable row level security;
alter table saude.tabela_normativa             enable row level security;
alter table saude.bateria                      enable row level security;
alter table saude.bateria_item                 enable row level security;

grant select on saude.protocolo_teste, saude.protocolo_composicao, saude.protocolo_composicao_versao,
                saude.tabela_normativa, saude.bateria, saude.bateria_item to authenticated;
-- Edição de conteúdo; aprovação e ativação só pelas funções acima.
-- (privilégio por coluna: ativo e aprovado_* ficam de fora).
grant insert on saude.protocolo_teste, saude.protocolo_composicao,
                saude.tabela_normativa, saude.bateria to authenticated;
grant update (nome, bloco, objetivo, materiais, instrucoes, video_url, campos, derivadas,
              maximo, exige_experiencia, borg_ao_final, referencia)
  on saude.protocolo_teste to authenticated;
grant update (nome, metodo, saida, variantes, populacao, referencia, status, observacao)
  on saude.protocolo_composicao to authenticated;
grant update (indicador, fonte, faixas, observacao) on saude.tabela_normativa to authenticated;
grant update (nome, blocos, protocolos_composicao, observacao, ativa) on saude.bateria to authenticated;
grant insert, delete on saude.bateria_item to authenticated;
grant all on all tables in schema saude to service_role;
grant execute on function saude.aprovar(text, text), saude.desativar(text, text),
                          saude.pode_ler_catalogo(), saude.pode_editar_catalogo() to authenticated;

create policy teste_ler on saude.protocolo_teste for select to authenticated
  using (saude.pode_ler_catalogo());
create policy teste_editar on saude.protocolo_teste for insert to authenticated
  with check (saude.pode_editar_catalogo() and not ativo and aprovado_por is null);
create policy teste_alterar on saude.protocolo_teste for update to authenticated
  using (saude.pode_editar_catalogo()) with check (saude.pode_editar_catalogo());

create policy composicao_ler on saude.protocolo_composicao for select to authenticated
  using (saude.pode_ler_catalogo());
create policy composicao_criar on saude.protocolo_composicao for insert to authenticated
  with check (saude.pode_editar_catalogo() and not ativo and aprovado_por is null);
create policy composicao_alterar on saude.protocolo_composicao for update to authenticated
  using (saude.pode_editar_catalogo()) with check (saude.pode_editar_catalogo());

create policy composicao_versao_ler on saude.protocolo_composicao_versao for select to authenticated
  using (saude.pode_ler_catalogo());

create policy tabela_ler on saude.tabela_normativa for select to authenticated
  using (saude.pode_ler_catalogo());
create policy tabela_criar on saude.tabela_normativa for insert to authenticated
  with check (saude.pode_editar_catalogo() and aprovado_por is null);
create policy tabela_alterar on saude.tabela_normativa for update to authenticated
  using (saude.pode_editar_catalogo()) with check (saude.pode_editar_catalogo());

create policy bateria_ler on saude.bateria for select to authenticated
  using (saude.pode_ler_catalogo());
create policy bateria_criar on saude.bateria for insert to authenticated
  with check (saude.pode_editar_catalogo() or core.eh_profissional_ativo());
create policy bateria_alterar on saude.bateria for update to authenticated
  using (saude.pode_editar_catalogo() or (criado_por = auth.uid() and not padrao))
  with check (saude.pode_editar_catalogo() or (criado_por = auth.uid() and not padrao));

create policy bateria_item_ler on saude.bateria_item for select to authenticated
  using (saude.pode_ler_catalogo());
create policy bateria_item_editar on saude.bateria_item for all to authenticated
  using (exists (select 1 from saude.bateria b where b.id = bateria_id
                 and (saude.pode_editar_catalogo() or (b.criado_por = auth.uid() and not b.padrao))))
  with check (exists (select 1 from saude.bateria b where b.id = bateria_id
                 and (saude.pode_editar_catalogo() or (b.criado_por = auth.uid() and not b.padrao))));
