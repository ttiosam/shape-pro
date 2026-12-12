-- Etapa 5: treino.
-- Catálogo (schema treino): exercícios com mídia própria, métodos de série e
-- modelos de programa. Dados do aluno (schema saude): programas, treinos,
-- exercícios prescritos, planilha aeróbica e execuções, só por funções.

create schema if not exists treino;
grant usage on schema treino to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------

create table treino.metodo_serie (
  codigo    text primary key check (codigo ~ '^[a-z0-9_]+$'),
  nome      text not null,
  descricao text not null,
  -- Quantos exercícios o método agrupa (1 = isolado; 2 = bi-set; 0 = livre, ex.: circuito)
  agrupa    smallint not null default 1,
  ordem     smallint not null default 0
);

create table treino.exercicio (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (length(trim(nome)) between 2 and 80),
  grupo         text not null check (grupo in ('peito', 'costas', 'ombros', 'biceps', 'triceps', 'antebraco',
                  'abdomen', 'lombar', 'quadriceps', 'posteriores', 'gluteos', 'panturrilha', 'corpo_inteiro',
                  'cardio', 'mobilidade')),
  equipamento   text not null default 'livre',
  instrucoes    text,
  -- Mídia própria no bucket público "exercicios" (imagem ou vídeo curto)
  midia_path    text,
  criado_por    uuid references core.usuario (id),
  -- Exercícios da SHAPE (criado_por nulo ou admin) são sempre compartilhados.
  compartilhado boolean not null default false,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);
create index exercicio_nome on treino.exercicio (lower(nome));

create table treino.modelo_treino (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (length(trim(nome)) between 3 and 80),
  objetivo      text,
  nivel         text check (nivel in ('iniciante', 'intermediario', 'avancado')),
  -- Mesma estrutura que salvar_programa recebe: {treinos: [...], aerobicos: [...]}
  estrutura     jsonb not null,
  criado_por    uuid not null references core.usuario (id),
  compartilhado boolean not null default false,
  criado_em     timestamptz not null default now()
);

alter table treino.metodo_serie enable row level security;
alter table treino.exercicio enable row level security;
alter table treino.modelo_treino enable row level security;
grant all on all tables in schema treino to service_role;
grant select on treino.metodo_serie, treino.exercicio, treino.modelo_treino to authenticated;
grant insert (nome, grupo, equipamento, instrucoes, midia_path, compartilhado, criado_por) on treino.exercicio to authenticated;
grant update (nome, grupo, equipamento, instrucoes, midia_path, compartilhado, ativo) on treino.exercicio to authenticated;

create or replace function treino.eh_equipe()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select core.eh_profissional_ativo() or core.eh_admin()
$$;

create policy metodo_ler on treino.metodo_serie for select to authenticated using (true);
create policy exercicio_ler on treino.exercicio for select to authenticated
  using (treino.eh_equipe() and (criado_por is null or compartilhado or criado_por = auth.uid() or core.eh_admin()));
create policy exercicio_criar on treino.exercicio for insert to authenticated
  with check (treino.eh_equipe() and criado_por = auth.uid());
create policy exercicio_editar on treino.exercicio for update to authenticated
  using (criado_por = auth.uid() or (core.eh_admin() and (criado_por is null or compartilhado)))
  with check (criado_por = auth.uid() or core.eh_admin());
create policy modelo_treino_ler on treino.modelo_treino for select to authenticated
  using (treino.eh_equipe() and (compartilhado or criado_por = auth.uid()));

-- ---------------------------------------------------------------------------
-- Programa do aluno
-- ---------------------------------------------------------------------------

create table saude.programa_treino (
  id               uuid primary key default gen_random_uuid(),
  aluno_id         uuid not null references core.usuario (id) on delete cascade,
  profissional_id  uuid not null references core.usuario (id),
  nome             text not null check (length(trim(nome)) between 2 and 80),
  objetivo         text,
  inicio           date not null default current_date,
  fim              date,
  observacoes      text,
  status           text not null default 'rascunho' check (status in ('rascunho', 'publicado', 'arquivado')),
  publicado_em     timestamptz,
  assinatura_nome  text,
  assinatura_cref  text,
  origem_id        uuid references saude.programa_treino (id),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  check (fim is null or fim >= inicio),
  check (status = 'rascunho' or assinatura_cref is not null)
);
create index programa_aluno on saude.programa_treino (aluno_id, status);

create table saude.treino (
  id           uuid primary key default gen_random_uuid(),
  programa_id  uuid not null references saude.programa_treino (id) on delete cascade,
  ordem        smallint not null,
  nome         text not null check (length(trim(nome)) between 1 and 60),
  dias_semana  smallint[] not null default '{}',
  observacoes  text
);

create table saude.treino_exercicio (
  id              uuid primary key default gen_random_uuid(),
  treino_id       uuid not null references saude.treino (id) on delete cascade,
  ordem           smallint not null,
  exercicio_id    uuid not null references treino.exercicio (id),
  alternativo_id  uuid references treino.exercicio (id),
  metodo          text not null default 'tradicional' references treino.metodo_serie (codigo),
  -- Exercícios com o mesmo grupo (>0) são feitos em sequência (bi-set, tri-set, circuito)
  grupo           smallint not null default 0,
  series          smallint not null check (series between 1 and 20),
  repeticoes      text not null check (repeticoes ~ '^([0-9]{1,3}(-[0-9]{1,3})?|[0-9]{1,4}s|falha)$'),
  carga_kg        numeric(6, 2) check (carga_kg >= 0),
  descanso_s      smallint not null default 60 check (descanso_s between 0 and 600),
  cadencia        text,
  observacoes     text
);

create table saude.planilha_aerobica (
  id           uuid primary key default gen_random_uuid(),
  programa_id  uuid not null references saude.programa_treino (id) on delete cascade,
  ordem        smallint not null,
  nome         text not null,
  modalidade   text not null check (modalidade in ('corrida', 'caminhada', 'bicicleta', 'natacao', 'eliptico', 'remo', 'outro')),
  dias_semana  smallint[] not null default '{}',
  -- [{tipo: continuo|intervalado, distancia_km, tempo_min, pace_min_km, zona, repeticoes, recuperacao_min}]
  blocos       jsonb not null default '[]'::jsonb check (jsonb_typeof(blocos) = 'array'),
  observacoes  text
);

-- Execução pelo aluno (id gerado no aparelho, para funcionar offline).
create table saude.execucao_treino (
  id            uuid primary key,
  aluno_id      uuid not null references core.usuario (id) on delete cascade,
  treino_id     uuid not null references saude.treino (id) on delete cascade,
  iniciada_em   timestamptz not null default now(),
  concluida_em  timestamptz,
  duracao_s     integer check (duracao_s >= 0)
);
create index execucao_aluno on saude.execucao_treino (aluno_id, iniciada_em desc);

create table saude.execucao_serie (
  execucao_id         uuid not null references saude.execucao_treino (id) on delete cascade,
  treino_exercicio_id uuid not null references saude.treino_exercicio (id) on delete cascade,
  serie               smallint not null check (serie between 1 and 20),
  -- Exercício feito (o prescrito ou o alternativo, se o aluno trocou)
  exercicio_id        uuid not null references treino.exercicio (id),
  repeticoes          smallint check (repeticoes between 0 and 999),
  carga_kg            numeric(6, 2) check (carga_kg >= 0),
  registrada_em       timestamptz not null default now(),
  primary key (execucao_id, treino_exercicio_id, serie)
);

alter table saude.programa_treino enable row level security;
alter table saude.treino enable row level security;
alter table saude.treino_exercicio enable row level security;
alter table saude.planilha_aerobica enable row level security;
alter table saude.execucao_treino enable row level security;
alter table saude.execucao_serie enable row level security;
grant all on saude.programa_treino, saude.treino, saude.treino_exercicio, saude.planilha_aerobica,
             saude.execucao_treino, saude.execucao_serie to service_role;

-- Programa publicado não muda (nem os filhos). Única mudança: arquivar.
create or replace function saude.travar_programa()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_prog uuid;
begin
  if tg_table_name = 'programa_treino' then
    if old.status <> 'rascunho' and not (new.status = 'arquivado' and new.nome = old.nome
        and new.publicado_em is not distinct from old.publicado_em) then
      raise exception 'Treino publicado não pode ser alterado; crie uma cópia' using errcode = 'P0001', hint = 'TREINO_PUBLICADO';
    end if;
    new.atualizado_em := now();
    return new;
  end if;
  if tg_table_name = 'treino_exercicio' then
    select t.programa_id into v_prog from saude.treino t where t.id = coalesce(new.treino_id, old.treino_id);
  else
    v_prog := coalesce(new.programa_id, old.programa_id);
  end if;
  select status into v_status from saude.programa_treino where id = v_prog;
  if v_status is not null and v_status <> 'rascunho' then
    raise exception 'Treino publicado não pode ser alterado; crie uma cópia' using errcode = 'P0001', hint = 'TREINO_PUBLICADO';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger travar_programa before update on saude.programa_treino for each row execute function saude.travar_programa();
create trigger travar_treino before insert or update or delete on saude.treino for each row execute function saude.travar_programa();
create trigger travar_treino_ex before insert or update or delete on saude.treino_exercicio for each row execute function saude.travar_programa();
create trigger travar_aerobica before insert or update or delete on saude.planilha_aerobica for each row execute function saude.travar_programa();

-- ---------------------------------------------------------------------------
-- Funções do profissional
-- ---------------------------------------------------------------------------

create or replace function saude.exigir_programa_rascunho(p_programa uuid)
returns saude.programa_treino
language plpgsql stable security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
begin
  select * into p from saude.programa_treino where id = p_programa;
  if not found then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  if p.profissional_id <> auth.uid() then
    raise exception 'Só o profissional que criou o treino pode alterá-lo' using errcode = '42501';
  end if;
  perform saude.exigir_profissional_do_aluno(p.aluno_id);
  if p.status <> 'rascunho' then
    raise exception 'Treino publicado não pode ser alterado; crie uma cópia' using errcode = 'P0001', hint = 'TREINO_PUBLICADO';
  end if;
  return p;
end;
$$;
revoke execute on function saude.exigir_programa_rascunho(uuid) from public, anon, authenticated;

-- Grava a estrutura completa do rascunho (substitui treinos e aeróbicos).
-- p_estrutura: {nome, objetivo, inicio, fim, observacoes,
--   treinos: [{nome, dias_semana, observacoes, exercicios: [{exercicio_id, alternativo_id, metodo, grupo,
--             series, repeticoes, carga_kg, descanso_s, cadencia, observacoes}]}],
--   aerobicos: [{nome, modalidade, dias_semana, blocos, observacoes}]}
create or replace function saude.gravar_estrutura(p_programa uuid, p_estrutura jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t jsonb;
  e jsonb;
  a jsonb;
  v_treino uuid;
  i int := 0;
  j int;
begin
  delete from saude.treino where programa_id = p_programa;
  delete from saude.planilha_aerobica where programa_id = p_programa;
  for t in select * from jsonb_array_elements(coalesce(p_estrutura -> 'treinos', '[]'::jsonb)) loop
    i := i + 1;
    insert into saude.treino (programa_id, ordem, nome, dias_semana, observacoes)
    values (p_programa, i, t ->> 'nome',
            coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(t -> 'dias_semana') x), '{}'),
            t ->> 'observacoes')
    returning id into v_treino;
    j := 0;
    for e in select * from jsonb_array_elements(coalesce(t -> 'exercicios', '[]'::jsonb)) loop
      j := j + 1;
      if not exists (select 1 from treino.exercicio x where x.id = (e ->> 'exercicio_id')::uuid and x.ativo) then
        raise exception 'Exercício inexistente ou inativo' using errcode = '22023';
      end if;
      insert into saude.treino_exercicio
        (treino_id, ordem, exercicio_id, alternativo_id, metodo, grupo, series, repeticoes, carga_kg,
         descanso_s, cadencia, observacoes)
      values
        (v_treino, j, (e ->> 'exercicio_id')::uuid, nullif(e ->> 'alternativo_id', '')::uuid,
         coalesce(e ->> 'metodo', 'tradicional'), coalesce((e ->> 'grupo')::smallint, 0),
         (e ->> 'series')::smallint, e ->> 'repeticoes', nullif(e ->> 'carga_kg', '')::numeric,
         coalesce((e ->> 'descanso_s')::smallint, 60), e ->> 'cadencia', e ->> 'observacoes');
    end loop;
  end loop;
  i := 0;
  for a in select * from jsonb_array_elements(coalesce(p_estrutura -> 'aerobicos', '[]'::jsonb)) loop
    i := i + 1;
    insert into saude.planilha_aerobica (programa_id, ordem, nome, modalidade, dias_semana, blocos, observacoes)
    values (p_programa, i, a ->> 'nome', a ->> 'modalidade',
            coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(a -> 'dias_semana') x), '{}'),
            coalesce(a -> 'blocos', '[]'::jsonb), a ->> 'observacoes');
  end loop;
end;
$$;
revoke execute on function saude.gravar_estrutura(uuid, jsonb) from public, anon, authenticated;

create or replace function saude.criar_programa(p_aluno uuid, p_nome text, p_modelo uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  m treino.modelo_treino;
begin
  perform saude.exigir_profissional_do_aluno(p_aluno);
  insert into saude.programa_treino (aluno_id, profissional_id, nome)
  values (p_aluno, auth.uid(), trim(p_nome))
  returning id into v_id;
  if p_modelo is not null then
    select * into m from treino.modelo_treino where id = p_modelo and (compartilhado or criado_por = auth.uid());
    if not found then
      raise exception 'Modelo não encontrado' using errcode = 'P0002';
    end if;
    update saude.programa_treino set objetivo = m.objetivo where id = v_id;
    perform saude.gravar_estrutura(v_id, m.estrutura);
  end if;
  perform saude.registrar_acesso(p_aluno, 'programa_treino', v_id, 'criar');
  return v_id;
end;
$$;

create or replace function saude.salvar_programa(p_programa uuid, p_estrutura jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
begin
  p := saude.exigir_programa_rascunho(p_programa);
  update saude.programa_treino
     set nome = coalesce(nullif(trim(p_estrutura ->> 'nome'), ''), nome),
         objetivo = p_estrutura ->> 'objetivo',
         inicio = coalesce((p_estrutura ->> 'inicio')::date, inicio),
         fim = nullif(p_estrutura ->> 'fim', '')::date,
         observacoes = p_estrutura ->> 'observacoes'
   where id = p_programa;
  perform saude.gravar_estrutura(p_programa, p_estrutura);
  perform saude.registrar_acesso(p.aluno_id, 'programa_treino', p_programa, 'alterar');
end;
$$;

-- Publica com nome e CREF do profissional; o publicado anterior do aluno é arquivado.
create or replace function saude.publicar_programa(p_programa uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
  v_nome text;
  v_cref text;
begin
  p := saude.exigir_programa_rascunho(p_programa);
  if not exists (select 1 from saude.treino t join saude.treino_exercicio e on e.treino_id = t.id where t.programa_id = p_programa)
     and not exists (select 1 from saude.planilha_aerobica where programa_id = p_programa) then
    raise exception 'Inclua ao menos um exercício ou uma planilha aeróbica' using errcode = 'P0001';
  end if;
  select u.nome, pr.cref || '/' || pr.cref_uf into v_nome, v_cref
    from core.usuario u join core.profissional pr on pr.usuario_id = u.id where u.id = auth.uid();
  update saude.programa_treino set status = 'arquivado'
   where aluno_id = p.aluno_id and status = 'publicado' and id <> p_programa;
  update saude.programa_treino
     set status = 'publicado', publicado_em = now(), assinatura_nome = v_nome, assinatura_cref = v_cref
   where id = p_programa;
  perform saude.registrar_acesso(p.aluno_id, 'programa_treino', p_programa, 'alterar');
end;
$$;

-- Estrutura de um programa no formato de salvar_programa.
create or replace function saude.estrutura_programa(p_programa uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'treinos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nome', t.nome, 'dias_semana', to_jsonb(t.dias_semana), 'observacoes', t.observacoes,
        'exercicios', coalesce((
          select jsonb_agg(jsonb_build_object(
            'exercicio_id', e.exercicio_id, 'alternativo_id', e.alternativo_id, 'metodo', e.metodo, 'grupo', e.grupo,
            'series', e.series, 'repeticoes', e.repeticoes, 'carga_kg', e.carga_kg, 'descanso_s', e.descanso_s,
            'cadencia', e.cadencia, 'observacoes', e.observacoes) order by e.ordem)
          from saude.treino_exercicio e where e.treino_id = t.id), '[]'::jsonb)) order by t.ordem)
      from saude.treino t where t.programa_id = p_programa), '[]'::jsonb),
    'aerobicos', coalesce((
      select jsonb_agg(jsonb_build_object('nome', a.nome, 'modalidade', a.modalidade, 'dias_semana', to_jsonb(a.dias_semana),
                                          'blocos', a.blocos, 'observacoes', a.observacoes) order by a.ordem)
      from saude.planilha_aerobica a where a.programa_id = p_programa), '[]'::jsonb)
  )
$$;
revoke execute on function saude.estrutura_programa(uuid) from public, anon, authenticated;

-- Cópia para o mesmo aluno (nova versão) ou para outro aluno do profissional.
create or replace function saude.copiar_programa(p_programa uuid, p_aluno uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
  v_aluno uuid;
  v_id uuid;
begin
  select * into p from saude.programa_treino where id = p_programa;
  if not found then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(p.aluno_id);
  v_aluno := coalesce(p_aluno, p.aluno_id);
  perform saude.exigir_profissional_do_aluno(v_aluno);
  insert into saude.programa_treino (aluno_id, profissional_id, nome, objetivo, inicio, fim, observacoes, origem_id)
  values (v_aluno, auth.uid(), p.nome, p.objetivo, current_date,
          case when p.fim is null then null else current_date + (p.fim - p.inicio) end, p.observacoes, p.id)
  returning id into v_id;
  perform saude.gravar_estrutura(v_id, saude.estrutura_programa(p_programa));
  perform saude.registrar_acesso(v_aluno, 'programa_treino', v_id, 'criar');
  return v_id;
end;
$$;

create or replace function saude.salvar_como_modelo(p_programa uuid, p_nome text, p_compartilhado boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
  v_id uuid;
begin
  select * into p from saude.programa_treino where id = p_programa;
  if not found then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(p.aluno_id);
  -- O modelo leva só a estrutura (sem cargas individuais do aluno).
  insert into treino.modelo_treino (nome, objetivo, estrutura, criado_por, compartilhado)
  values (trim(p_nome), p.objetivo,
          jsonb_set(saude.estrutura_programa(p_programa), '{treinos}', coalesce((
            select jsonb_agg(jsonb_set(t, '{exercicios}', coalesce((
              select jsonb_agg(e - 'carga_kg') from jsonb_array_elements(t -> 'exercicios') e), '[]'::jsonb)))
            from jsonb_array_elements(saude.estrutura_programa(p_programa) -> 'treinos') t), '[]'::jsonb)),
          auth.uid(), coalesce(p_compartilhado, false))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function saude.arquivar_programa(p_programa uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
begin
  select * into p from saude.programa_treino where id = p_programa;
  if not found then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(p.aluno_id);
  if p.status = 'rascunho' then
    delete from saude.programa_treino where id = p_programa;
  else
    update saude.programa_treino set status = 'arquivado' where id = p_programa;
  end if;
  perform saude.registrar_acesso(p.aluno_id, 'programa_treino', p_programa, 'excluir');
end;
$$;

-- ---------------------------------------------------------------------------
-- Leitura (aluno: só publicado; profissional do aluno: tudo)
-- ---------------------------------------------------------------------------

create or replace function saude.listar_programas(p_aluno uuid default null)
returns table (id uuid, nome text, objetivo text, status text, inicio date, fim date, publicado_em timestamptz,
               assinatura_nome text, assinatura_cref text, criado_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'programa_treino', null, 'ler');
  return query
  select p.id, p.nome, p.objetivo, p.status, p.inicio, p.fim, p.publicado_em, p.assinatura_nome, p.assinatura_cref, p.criado_em
    from saude.programa_treino p
   where p.aluno_id = v_aluno and (v_aluno <> auth.uid() or p.status <> 'rascunho')
   order by (p.status = 'publicado') desc, p.criado_em desc;
end;
$$;

create or replace function saude.ler_programa(p_programa uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p saude.programa_treino;
  r jsonb;
begin
  select * into p from saude.programa_treino where id = p_programa;
  if not found then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  if p.aluno_id = auth.uid() then
    if p.status = 'rascunho' then
      raise exception 'Treino não encontrado' using errcode = 'P0002';
    end if;
  else
    perform saude.exigir_profissional_do_aluno(p.aluno_id);
  end if;
  select to_jsonb(p) || jsonb_build_object(
    'aluno_nome', (select nome from core.usuario where id = p.aluno_id),
    'treinos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nome', t.nome, 'dias_semana', to_jsonb(t.dias_semana), 'observacoes', t.observacoes,
        'exercicios', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id, 'exercicio_id', e.exercicio_id, 'alternativo_id', e.alternativo_id, 'metodo', e.metodo,
            'metodo_nome', m.nome, 'grupo', e.grupo, 'series', e.series, 'repeticoes', e.repeticoes,
            'carga_kg', e.carga_kg, 'descanso_s', e.descanso_s, 'cadencia', e.cadencia, 'observacoes', e.observacoes,
            'exercicio', jsonb_build_object('nome', x.nome, 'grupo', x.grupo, 'equipamento', x.equipamento,
                                            'instrucoes', x.instrucoes, 'midia_path', x.midia_path),
            'alternativo', case when a.id is null then null else
              jsonb_build_object('nome', a.nome, 'grupo', a.grupo, 'equipamento', a.equipamento,
                                 'instrucoes', a.instrucoes, 'midia_path', a.midia_path) end,
            -- Última carga registrada pelo aluno neste exercício prescrito
            'ultima_carga', (select s.carga_kg from saude.execucao_serie s
                              where s.treino_exercicio_id = e.id and s.carga_kg is not null
                              order by s.registrada_em desc limit 1)
          ) order by e.ordem)
          from saude.treino_exercicio e
          join treino.exercicio x on x.id = e.exercicio_id
          join treino.metodo_serie m on m.codigo = e.metodo
          left join treino.exercicio a on a.id = e.alternativo_id
          where e.treino_id = t.id), '[]'::jsonb)) order by t.ordem)
      from saude.treino t where t.programa_id = p.id), '[]'::jsonb),
    'aerobicos', coalesce((
      select jsonb_agg(to_jsonb(a) - 'programa_id' order by a.ordem)
      from saude.planilha_aerobica a where a.programa_id = p.id), '[]'::jsonb)
  ) into r;
  perform saude.registrar_acesso(p.aluno_id, 'programa_treino', p_programa, 'ler');
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execução pelo aluno
-- ---------------------------------------------------------------------------

create or replace function saude.exigir_treino_do_aluno(p_treino uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_aluno uuid;
  v_status text;
begin
  select p.aluno_id, p.status into v_aluno, v_status
    from saude.treino t join saude.programa_treino p on p.id = t.programa_id where t.id = p_treino;
  if v_aluno is null or v_aluno <> auth.uid() or v_status <> 'publicado' then
    raise exception 'Treino não encontrado' using errcode = 'P0002';
  end if;
  return v_aluno;
end;
$$;
revoke execute on function saude.exigir_treino_do_aluno(uuid) from public, anon, authenticated;

-- Idempotente: o aparelho pode reenviar a mesma execução ao reconectar.
create or replace function saude.iniciar_execucao(p_id uuid, p_treino uuid, p_iniciada_em timestamptz default now())
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform saude.exigir_treino_do_aluno(p_treino);
  insert into saude.execucao_treino (id, aluno_id, treino_id, iniciada_em)
  values (p_id, auth.uid(), p_treino, least(coalesce(p_iniciada_em, now()), now()))
  on conflict (id) do nothing;
  if not exists (select 1 from saude.execucao_treino where id = p_id and aluno_id = auth.uid()) then
    raise exception 'Execução de outra pessoa' using errcode = '42501';
  end if;
end;
$$;

create or replace function saude.registrar_serie(
  p_execucao uuid, p_treino_exercicio uuid, p_serie integer, p_repeticoes integer, p_carga numeric,
  p_trocou boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  x saude.execucao_treino;
  e saude.treino_exercicio;
begin
  select * into x from saude.execucao_treino where id = p_execucao and aluno_id = auth.uid();
  if not found then
    raise exception 'Execução não encontrada' using errcode = 'P0002';
  end if;
  if x.concluida_em is not null and x.concluida_em < now() - interval '12 hours' then
    raise exception 'Execução já encerrada' using errcode = 'P0001';
  end if;
  select * into e from saude.treino_exercicio where id = p_treino_exercicio and treino_id = x.treino_id;
  if not found then
    raise exception 'Exercício não faz parte deste treino' using errcode = '22023';
  end if;
  if p_serie < 1 or p_serie > e.series + 5 then
    raise exception 'Série inválida' using errcode = '22023';
  end if;
  if p_trocou and e.alternativo_id is null then
    raise exception 'Este exercício não tem alternativo' using errcode = '22023';
  end if;
  insert into saude.execucao_serie (execucao_id, treino_exercicio_id, serie, exercicio_id, repeticoes, carga_kg)
  values (p_execucao, p_treino_exercicio, p_serie,
          case when p_trocou then e.alternativo_id else e.exercicio_id end, p_repeticoes, p_carga)
  on conflict (execucao_id, treino_exercicio_id, serie) do update
    set exercicio_id = excluded.exercicio_id, repeticoes = excluded.repeticoes,
        carga_kg = excluded.carga_kg, registrada_em = now();
end;
$$;

create or replace function saude.desfazer_serie(p_execucao uuid, p_treino_exercicio uuid, p_serie integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from saude.execucao_serie s
   using saude.execucao_treino x
   where s.execucao_id = x.id and x.id = p_execucao and x.aluno_id = auth.uid()
     and s.treino_exercicio_id = p_treino_exercicio and s.serie = p_serie;
end;
$$;

create or replace function saude.concluir_execucao(p_execucao uuid, p_concluida_em timestamptz default now())
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  x saude.execucao_treino;
  v_fim timestamptz := least(coalesce(p_concluida_em, now()), now());
begin
  select * into x from saude.execucao_treino where id = p_execucao and aluno_id = auth.uid();
  if not found then
    raise exception 'Execução não encontrada' using errcode = 'P0002';
  end if;
  if not exists (select 1 from saude.execucao_serie where execucao_id = p_execucao) then
    raise exception 'Registre ao menos uma série antes de concluir' using errcode = 'P0001';
  end if;
  update saude.execucao_treino
     set concluida_em = coalesce(concluida_em, v_fim),
         duracao_s = coalesce(duracao_s, greatest(0, extract(epoch from (v_fim - x.iniciada_em))::int))
   where id = p_execucao;
end;
$$;

create or replace function saude.historico_execucoes(p_aluno uuid default null, p_limite integer default 30)
returns table (id uuid, treino_id uuid, treino_nome text, programa_nome text, iniciada_em timestamptz,
               concluida_em timestamptz, duracao_s integer, series integer, volume_kg numeric)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'execucao_treino', null, 'ler');
  return query
  select x.id, x.treino_id, t.nome, p.nome, x.iniciada_em, x.concluida_em, x.duracao_s,
         (select count(*)::int from saude.execucao_serie s where s.execucao_id = x.id),
         (select coalesce(sum(coalesce(s.repeticoes, 0) * coalesce(s.carga_kg, 0)), 0) from saude.execucao_serie s where s.execucao_id = x.id)
    from saude.execucao_treino x
    join saude.treino t on t.id = x.treino_id
    join saude.programa_treino p on p.id = t.programa_id
   where x.aluno_id = v_aluno
   order by x.iniciada_em desc
   limit least(greatest(coalesce(p_limite, 30), 1), 200);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on function
  saude.criar_programa(uuid, text, uuid), saude.salvar_programa(uuid, jsonb), saude.publicar_programa(uuid),
  saude.copiar_programa(uuid, uuid), saude.salvar_como_modelo(uuid, text, boolean), saude.arquivar_programa(uuid),
  saude.listar_programas(uuid), saude.ler_programa(uuid), saude.iniciar_execucao(uuid, uuid, timestamptz),
  saude.registrar_serie(uuid, uuid, integer, integer, numeric, boolean), saude.desfazer_serie(uuid, uuid, integer),
  saude.concluir_execucao(uuid, timestamptz), saude.historico_execucoes(uuid, integer)
from public;
revoke execute on all functions in schema saude from anon;
revoke execute on all functions in schema treino from anon;
-- O link compartilhado continua funcionando sem login.
grant execute on function saude.ler_compartilhado(text) to anon;
grant execute on function
  saude.criar_programa(uuid, text, uuid), saude.salvar_programa(uuid, jsonb), saude.publicar_programa(uuid),
  saude.copiar_programa(uuid, uuid), saude.salvar_como_modelo(uuid, text, boolean), saude.arquivar_programa(uuid),
  saude.listar_programas(uuid), saude.ler_programa(uuid), saude.iniciar_execucao(uuid, uuid, timestamptz),
  saude.registrar_serie(uuid, uuid, integer, integer, numeric, boolean), saude.desfazer_serie(uuid, uuid, integer),
  saude.concluir_execucao(uuid, timestamptz), saude.historico_execucoes(uuid, integer)
to authenticated;

-- Storage: mídia própria dos exercícios (bucket público, sem dados pessoais).
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public) values ('exercicios', 'exercicios', true) on conflict (id) do nothing;
  execute 'drop policy if exists exercicios_enviar on storage.objects';
  execute $p$
    create policy exercicios_enviar on storage.objects for insert to authenticated
    with check (bucket_id = 'exercicios' and treino.eh_equipe() and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
end $$;
