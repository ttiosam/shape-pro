-- =============================================================================
-- Etapa 6: acompanhamento
--   * Feedback do aluno ao fim do treino (Borg, dor, exercícios não feitos) e
--     relatório do treino para o profissional.
--   * Painel de retenção: Engajado, Oscilando, Em risco, Abandono, Recuperado,
--     com critérios configuráveis e aviso ao profissional quando entra em risco.
--   * Agenda (avaliações, reavaliações, atendimentos e teleconsultas) com
--     lembretes; notificações no app e por push.
--   * Nutricionista parceiro: só leitura, só com consentimento do aluno.
--   * Chat aluno e profissional (planos com chat).
--   * Teleconsulta: só agendamento e link da clínica parceira.
-- =============================================================================

create schema if not exists engajamento;
grant usage on schema engajamento to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Notificações (no app e push). Sem dados de saúde no texto.
-- ---------------------------------------------------------------------------

create table engajamento.notificacao (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references core.usuario (id) on delete cascade,
  tipo            text not null check (tipo in ('agenda', 'lembrete', 'retencao', 'feedback', 'chat', 'nutricionista', 'treino', 'avaliacao')),
  titulo          text not null check (length(titulo) between 1 and 120),
  corpo           text check (length(corpo) <= 300),
  link            text check (link ~ '^/'),
  -- Evita repetir o mesmo lembrete/aviso.
  chave           text unique,
  criada_em       timestamptz not null default now(),
  lida_em         timestamptz,
  push_enviado_em timestamptz
);
create index notificacao_usuario on engajamento.notificacao (usuario_id, criada_em desc);
create index notificacao_push_pendente on engajamento.notificacao (criada_em) where push_enviado_em is null;
alter table engajamento.notificacao enable row level security;
grant select on engajamento.notificacao to authenticated;
grant all on engajamento.notificacao to service_role;
create policy notificacao_ler on engajamento.notificacao for select to authenticated
  using (usuario_id = auth.uid());

create table engajamento.inscricao_push (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references core.usuario (id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://'),
  p256dh     text not null,
  auth       text not null,
  criada_em  timestamptz not null default now()
);
alter table engajamento.inscricao_push enable row level security;
grant select, delete on engajamento.inscricao_push to authenticated;
grant all on engajamento.inscricao_push to service_role;
create policy inscricao_push_propria on engajamento.inscricao_push for select to authenticated
  using (usuario_id = auth.uid());
create policy inscricao_push_apagar on engajamento.inscricao_push for delete to authenticated
  using (usuario_id = auth.uid());

create or replace function engajamento.notificar(
  p_usuario uuid, p_tipo text, p_titulo text, p_corpo text default null, p_link text default null, p_chave text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into engajamento.notificacao (usuario_id, tipo, titulo, corpo, link, chave)
  values (p_usuario, p_tipo, left(p_titulo, 120), left(p_corpo, 300), p_link, p_chave)
  on conflict (chave) do nothing
$$;
revoke execute on function engajamento.notificar(uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function engajamento.marcar_notificacoes_lidas(p_ids uuid[] default null)
returns void
language sql security definer set search_path = ''
as $$
  update engajamento.notificacao set lida_em = now()
   where usuario_id = auth.uid() and lida_em is null and (p_ids is null or id = any (p_ids))
$$;

create or replace function engajamento.salvar_inscricao_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language sql security definer set search_path = ''
as $$
  insert into engajamento.inscricao_push (usuario_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set usuario_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth
$$;

-- Usado pelo despachante de push (service_role). Cada notificação é tentada uma vez.
create or replace function engajamento.push_pendentes(p_limite integer default 200)
returns table (notificacao_id uuid, titulo text, corpo text, link text, endpoint text, p256dh text, auth text)
language sql security definer set search_path = ''
as $$
  select n.id, n.titulo, n.corpo, n.link, i.endpoint, i.p256dh, i.auth
    from (select * from engajamento.notificacao
           where push_enviado_em is null and criada_em > now() - interval '1 day'
           order by criada_em limit p_limite) n
    -- Sem aparelho inscrito, a linha vem com endpoint nulo e só é marcada.
    left join engajamento.inscricao_push i on i.usuario_id = n.usuario_id
$$;

create or replace function engajamento.marcar_push_enviado(p_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$
  update engajamento.notificacao set push_enviado_em = now() where id = any (p_ids)
$$;

create or replace function engajamento.remover_inscricao_push(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$
  delete from engajamento.inscricao_push where endpoint = p_endpoint
$$;

-- ---------------------------------------------------------------------------
-- Feedback do treino (dado de saúde: fica em saude)
-- ---------------------------------------------------------------------------

create table saude.feedback_treino (
  execucao_id     uuid primary key references saude.execucao_treino (id) on delete cascade,
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  borg            smallint not null check (borg between 0 and 10),
  dor_local       text check (length(dor_local) <= 120),
  dor_intensidade smallint check (dor_intensidade between 0 and 10),
  -- Exercícios prescritos (treino_exercicio) que o aluno não conseguiu fazer.
  nao_fez         uuid[] not null default '{}',
  comentario      text check (length(comentario) <= 1000),
  criado_em       timestamptz not null default now(),
  lido_em         timestamptz,
  check ((dor_local is null) = (dor_intensidade is null))
);
create index feedback_aluno on saude.feedback_treino (aluno_id, criado_em desc);
alter table saude.feedback_treino enable row level security;
grant all on saude.feedback_treino to service_role;

-- ---------------------------------------------------------------------------
-- Nutricionista parceiro: leitura com consentimento do aluno
-- ---------------------------------------------------------------------------

create table saude.acesso_nutricionista (
  id               uuid primary key default gen_random_uuid(),
  aluno_id         uuid not null references core.usuario (id) on delete cascade,
  nutricionista_id uuid not null references core.usuario (id) on delete cascade,
  status           text not null check (status in ('pendente', 'ativo', 'recusado', 'revogado')),
  convidado_por    uuid not null references core.usuario (id),
  criado_em        timestamptz not null default now(),
  concedido_em     timestamptz,
  encerrado_em     timestamptz
);
create unique index acesso_nutri_um_aberto on saude.acesso_nutricionista (aluno_id, nutricionista_id)
  where status in ('pendente', 'ativo');
alter table saude.acesso_nutricionista enable row level security;
grant all on saude.acesso_nutricionista to service_role;

create or replace function saude.nutri_tem_acesso(p_aluno uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from saude.acesso_nutricionista a
      join core.usuario u on u.id = a.nutricionista_id
     where a.aluno_id = p_aluno and a.nutricionista_id = auth.uid()
       and a.status = 'ativo' and u.papel = 'nutricionista'
  ) and exists (
    select 1 from core.consentimento c join core.documento_legal d on d.id = c.documento_id
     where c.usuario_id = p_aluno and c.tipo = 'consentimento_saude' and c.revogado_em is null and d.vigente
  )
$$;
grant execute on function saude.nutri_tem_acesso(uuid) to authenticated;

-- Leitura de dados de um aluno por terceiros: profissional responsável ou
-- nutricionista com acesso ativo. Escrita continua só com o profissional.
create or replace function saude.exigir_leitura_aluno(p_aluno uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if core.papel_atual() = 'nutricionista' then
    if not saude.nutri_tem_acesso(p_aluno) then
      raise exception 'Sem acesso aos dados deste aluno' using errcode = '42501', hint = 'SEM_ACESSO';
    end if;
  else
    perform saude.exigir_profissional_do_aluno(p_aluno);
  end if;
end;
$$;
revoke execute on function saude.exigir_leitura_aluno(uuid) from public, anon, authenticated;

create or replace function saude.nutricionistas_parceiros()
returns table (id uuid, nome text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.nome from core.usuario u where u.papel = 'nutricionista' order by u.nome
$$;

create or replace function saude.convidar_nutricionista(p_aluno uuid, p_nutricionista uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_status text;
begin
  if not exists (select 1 from core.usuario where id = p_nutricionista and papel = 'nutricionista') then
    raise exception 'Nutricionista não encontrado' using errcode = 'P0002';
  end if;
  if p_aluno = auth.uid() then
    -- O próprio aluno concede: é o consentimento.
    if not core.tem_consentimento('consentimento_saude', p_aluno) then
      raise exception 'Autorize o tratamento de dados de saúde antes de compartilhar' using errcode = 'P0001';
    end if;
    v_status := 'ativo';
  else
    perform saude.exigir_profissional_do_aluno(p_aluno);
    v_status := 'pendente';
  end if;
  insert into saude.acesso_nutricionista (aluno_id, nutricionista_id, status, convidado_por, concedido_em)
  values (p_aluno, p_nutricionista, v_status, auth.uid(), case when v_status = 'ativo' then now() end)
  returning id into v_id;
  if v_status = 'pendente' then
    perform engajamento.notificar(p_aluno, 'nutricionista', 'Pedido de acesso de nutricionista',
      'Seu profissional sugeriu compartilhar seus dados com um nutricionista. Só vale se você aceitar.',
      '/app/privacidade/nutricionista', null);
  else
    perform engajamento.notificar(p_nutricionista, 'nutricionista', 'Novo paciente compartilhado',
      null, '/nutri', null);
  end if;
  perform saude.registrar_acesso(p_aluno, 'acesso_nutricionista', v_id, 'criar');
  return v_id;
exception when unique_violation then
  raise exception 'Este nutricionista já tem acesso ou convite aberto' using errcode = '23505';
end;
$$;

create or replace function saude.responder_convite_nutricionista(p_id uuid, p_aceitar boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a saude.acesso_nutricionista;
begin
  select * into a from saude.acesso_nutricionista where id = p_id and aluno_id = auth.uid() and status = 'pendente';
  if not found then
    raise exception 'Convite não encontrado' using errcode = 'P0002';
  end if;
  update saude.acesso_nutricionista
     set status = case when p_aceitar then 'ativo' else 'recusado' end,
         concedido_em = case when p_aceitar then now() end,
         encerrado_em = case when p_aceitar then null else now() end
   where id = p_id;
  if p_aceitar then
    perform engajamento.notificar(a.nutricionista_id, 'nutricionista', 'Novo paciente compartilhado', null, '/nutri', null);
  end if;
  perform saude.registrar_acesso(a.aluno_id, 'acesso_nutricionista', p_id, 'alterar');
end;
$$;

create or replace function saude.revogar_nutricionista(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update saude.acesso_nutricionista set status = 'revogado', encerrado_em = now()
   where id = p_id and aluno_id = auth.uid() and status in ('ativo', 'pendente');
  if not found then
    raise exception 'Acesso não encontrado' using errcode = 'P0002';
  end if;
  perform saude.registrar_acesso(auth.uid(), 'acesso_nutricionista', p_id, 'alterar');
end;
$$;

create or replace function saude.acessos_nutricionista(p_aluno uuid default null)
returns table (id uuid, nutricionista_id uuid, nutricionista_nome text, status text, convidado_por_nome text,
               criado_em timestamptz, concedido_em timestamptz, encerrado_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  return query
  select a.id, a.nutricionista_id, n.nome, a.status, c.nome, a.criado_em, a.concedido_em, a.encerrado_em
    from saude.acesso_nutricionista a
    join core.usuario n on n.id = a.nutricionista_id
    join core.usuario c on c.id = a.convidado_por
   where a.aluno_id = v_aluno
   order by a.criado_em desc;
end;
$$;

-- Pacientes do nutricionista logado.
create or replace function saude.meus_pacientes()
returns table (aluno_id uuid, nome text, sexo core.sexo, idade integer, concedido_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if core.papel_atual() is distinct from 'nutricionista' then
    raise exception 'Apenas nutricionista parceiro' using errcode = '42501';
  end if;
  return query
  select u.id, u.nome, u.sexo, core.idade(u.data_nascimento), a.concedido_em
    from saude.acesso_nutricionista a join core.usuario u on u.id = a.aluno_id
   where a.nutricionista_id = auth.uid() and a.status = 'ativo' and saude.nutri_tem_acesso(a.aluno_id)
   order by u.nome;
end;
$$;

-- As funções de leitura passam a aceitar o nutricionista com acesso.
-- Rascunhos continuam visíveis só para o profissional responsável.
do $$
declare
  f text;
  def text;
begin
  foreach f in array array[
    'saude.listar_avaliacoes(uuid)', 'saude.ler_avaliacao(uuid)', 'saude.serie_evolucao(uuid)',
    'saude.fotos_do_aluno(uuid)', 'saude.proxima_reavaliacao(uuid)', 'saude.listar_programas(uuid)',
    'saude.ler_programa(uuid)', 'saude.historico_execucoes(uuid, integer)'
  ] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('saude.exigir_profissional_do_aluno(' in def) = 0 then
      raise exception 'Função % não tem a checagem esperada', f;
    end if;
    def := replace(def, 'saude.exigir_profissional_do_aluno(', 'saude.exigir_leitura_aluno(');
    def := replace(def, '(v_aluno <> auth.uid() or a.status = ''assinada'')',
                        '((v_aluno <> auth.uid() and core.eh_profissional_do_aluno(v_aluno)) or a.status = ''assinada'')');
    def := replace(def, '(v_aluno <> auth.uid() or p.status <> ''rascunho'')',
                        '((v_aluno <> auth.uid() and core.eh_profissional_do_aluno(v_aluno)) or p.status <> ''rascunho'')');
    def := replace(def, 'perform saude.exigir_leitura_aluno(v.aluno_id);',
                        'perform saude.exigir_leitura_aluno(v.aluno_id);
    if v.status = ''rascunho'' and not core.eh_profissional_do_aluno(v.aluno_id) then
      raise exception ''Avaliação ainda não assinada'' using errcode = ''P0002'';
    end if;');
    def := replace(def, 'perform saude.exigir_leitura_aluno(p.aluno_id);',
                        'perform saude.exigir_leitura_aluno(p.aluno_id);
    if p.status = ''rascunho'' and not core.eh_profissional_do_aluno(p.aluno_id) then
      raise exception ''Treino não encontrado'' using errcode = ''P0002'';
    end if;');
    execute def;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback e relatório do treino
-- ---------------------------------------------------------------------------

create or replace function saude.registrar_feedback(
  p_execucao uuid, p_borg integer, p_dor_local text default null, p_dor_intensidade integer default null,
  p_nao_fez uuid[] default '{}', p_comentario text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  x saude.execucao_treino;
  v_prof uuid;
  v_nome text;
  v_local text := nullif(trim(coalesce(p_dor_local, '')), '');
begin
  select * into x from saude.execucao_treino where id = p_execucao and aluno_id = auth.uid();
  if not found then
    raise exception 'Execução não encontrada' using errcode = 'P0002';
  end if;
  if x.iniciada_em < now() - interval '48 hours' then
    raise exception 'O feedback vale até 48 horas depois do treino' using errcode = 'P0001';
  end if;
  if (v_local is null) <> (p_dor_intensidade is null or p_dor_intensidade = 0) then
    raise exception 'Informe o local e a intensidade da dor' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_nao_fez, '{}')) n
              where not exists (select 1 from saude.treino_exercicio e where e.id = n and e.treino_id = x.treino_id)) then
    raise exception 'Exercício não faz parte deste treino' using errcode = '22023';
  end if;
  insert into saude.feedback_treino (execucao_id, aluno_id, borg, dor_local, dor_intensidade, nao_fez, comentario)
  values (p_execucao, x.aluno_id, p_borg, v_local, case when v_local is null then null else p_dor_intensidade end,
          coalesce(p_nao_fez, '{}'), nullif(trim(coalesce(p_comentario, '')), ''))
  on conflict (execucao_id) do update
    set borg = excluded.borg, dor_local = excluded.dor_local, dor_intensidade = excluded.dor_intensidade,
        nao_fez = excluded.nao_fez, comentario = excluded.comentario, criado_em = now(), lido_em = null;

  select v.profissional_id into v_prof from core.vinculo_aluno_profissional v where v.aluno_id = x.aluno_id and v.fim is null;
  select nome into v_nome from core.usuario where id = x.aluno_id;
  if v_prof is not null then
    perform engajamento.notificar(v_prof, 'feedback', 'Feedback de treino de ' || split_part(v_nome, ' ', 1),
      null, '/pro/execucoes/' || p_execucao, 'feedback:' || p_execucao || ':' || extract(epoch from now())::bigint);
  end if;
  perform engajamento.atualizar_retencao_aluno(x.aluno_id);
end;
$$;

-- Relatório de uma execução: séries feitas, cargas e feedback.
create or replace function saude.relatorio_execucao(p_execucao uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  x saude.execucao_treino;
  r jsonb;
begin
  select * into x from saude.execucao_treino where id = p_execucao;
  if not found then
    raise exception 'Execução não encontrada' using errcode = 'P0002';
  end if;
  if x.aluno_id <> auth.uid() then
    perform saude.exigir_leitura_aluno(x.aluno_id);
  end if;
  select to_jsonb(x) || jsonb_build_object(
    'aluno_nome', (select nome from core.usuario where id = x.aluno_id),
    'treino_nome', t.nome,
    'programa_nome', p.nome,
    'exercicios', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'nome', ex.nome, 'series_prescritas', e.series, 'repeticoes', e.repeticoes,
        'carga_prescrita', e.carga_kg,
        'series', coalesce((select jsonb_agg(jsonb_build_object(
                    'serie', s.serie, 'repeticoes', s.repeticoes, 'carga_kg', s.carga_kg,
                    'trocou', s.exercicio_id <> e.exercicio_id,
                    'exercicio_nome', (select nome from treino.exercicio where id = s.exercicio_id)) order by s.serie)
                  from saude.execucao_serie s where s.execucao_id = x.id and s.treino_exercicio_id = e.id), '[]'::jsonb)
      ) order by e.ordem)
      from saude.treino_exercicio e join treino.exercicio ex on ex.id = e.exercicio_id
      where e.treino_id = x.treino_id), '[]'::jsonb),
    'feedback', (select to_jsonb(f) - 'execucao_id' - 'aluno_id' from saude.feedback_treino f where f.execucao_id = x.id)
  ) into r
    from saude.treino t join saude.programa_treino p on p.id = t.programa_id
   where t.id = x.treino_id;
  if core.eh_profissional_do_aluno(x.aluno_id) then
    update saude.feedback_treino set lido_em = now() where execucao_id = x.id and lido_em is null;
  end if;
  perform saude.registrar_acesso(x.aluno_id, 'execucao_treino', x.id, 'ler');
  return r;
end;
$$;

-- Feedbacks ainda não lidos pelo profissional.
create or replace function saude.feedbacks_nao_lidos()
returns table (execucao_id uuid, aluno_id uuid, aluno_nome text, treino_nome text, criado_em timestamptz,
               borg smallint, com_dor boolean, nao_fez integer)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501';
  end if;
  return query
  select f.execucao_id, f.aluno_id, u.nome, t.nome, f.criado_em, f.borg, f.dor_local is not null,
         cardinality(f.nao_fez)
    from saude.feedback_treino f
    join core.vinculo_aluno_profissional v on v.aluno_id = f.aluno_id and v.profissional_id = auth.uid() and v.fim is null
    join core.usuario u on u.id = f.aluno_id
    join saude.execucao_treino x on x.id = f.execucao_id
    join saude.treino t on t.id = x.treino_id
   where f.lido_em is null and core.tem_consentimento('consentimento_saude', f.aluno_id)
   order by f.criado_em desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Retenção
-- ---------------------------------------------------------------------------

create table engajamento.config_retencao (
  id               smallint primary key default 1 check (id = 1),
  janela_dias      integer not null default 14 check (janela_dias between 7 and 60),
  meta_semanal     integer not null default 3 check (meta_semanal between 1 and 7),
  fator_oscilando  numeric(3, 2) not null default 0.67 check (fator_oscilando > 0 and fator_oscilando <= 1),
  dias_risco       integer not null default 10 check (dias_risco between 3 and 60),
  dias_abandono    integer not null default 21 check (dias_abandono between 7 and 180),
  dores_risco      integer not null default 2 check (dores_risco between 1 and 10),
  dias_recuperado  integer not null default 14 check (dias_recuperado between 1 and 60),
  atualizado_em    timestamptz not null default now(),
  atualizado_por   uuid references core.usuario (id),
  check (dias_abandono > dias_risco)
);
insert into engajamento.config_retencao (id) values (1);
alter table engajamento.config_retencao enable row level security;
grant select, update on engajamento.config_retencao to authenticated;
grant all on engajamento.config_retencao to service_role;
create policy config_retencao_ler on engajamento.config_retencao for select to authenticated using (true);
create policy config_retencao_admin on engajamento.config_retencao for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

create table engajamento.status_retencao (
  aluno_id           uuid primary key references core.usuario (id) on delete cascade,
  status             text not null check (status in ('engajado', 'oscilando', 'em_risco', 'abandono', 'recuperado')),
  desde              timestamptz not null default now(),
  calculado_em       timestamptz not null default now(),
  dias_sem_atividade integer not null,
  treinos_janela     integer not null,
  motivo             text not null
);
alter table engajamento.status_retencao enable row level security;
grant select on engajamento.status_retencao to authenticated;
grant all on engajamento.status_retencao to service_role;
-- O aluno não vê o próprio status: é um instrumento do profissional.
create policy status_retencao_ler on engajamento.status_retencao for select to authenticated
  using (core.eh_profissional_do_aluno(aluno_id) or core.eh_admin());

create table engajamento.historico_retencao (
  id       bigint generated always as identity primary key,
  aluno_id uuid not null references core.usuario (id) on delete cascade,
  de       text,
  para     text not null,
  em       timestamptz not null default now()
);
create index historico_retencao_aluno on engajamento.historico_retencao (aluno_id, em desc);
alter table engajamento.historico_retencao enable row level security;
grant all on engajamento.historico_retencao to service_role;

-- Regra de classificação, separada para ser testada sozinha.
create or replace function engajamento.classificar_retencao(
  p_dias_sem integer, p_treinos integer, p_dores integer, p_anterior text, p_anterior_desde timestamptz,
  c engajamento.config_retencao, p_agora timestamptz default now())
returns table (status text, motivo text)
language plpgsql immutable
as $$
declare
  v_base text;
  v_motivo text;
  v_minimo numeric := c.meta_semanal * c.janela_dias / 7.0 * c.fator_oscilando;
begin
  if p_dias_sem >= c.dias_abandono then
    v_base := 'abandono';
    v_motivo := p_dias_sem || ' dias sem treinar';
  elsif p_dias_sem >= c.dias_risco then
    v_base := 'em_risco';
    v_motivo := p_dias_sem || ' dias sem treinar';
  elsif p_dores >= c.dores_risco then
    v_base := 'em_risco';
    v_motivo := 'dor relatada em ' || p_dores || ' feedbacks recentes';
  elsif p_treinos < v_minimo then
    v_base := 'oscilando';
    v_motivo := p_treinos || ' treinos em ' || c.janela_dias || ' dias (meta de ' || c.meta_semanal || ' por semana)';
  else
    v_base := 'engajado';
    v_motivo := p_treinos || ' treinos em ' || c.janela_dias || ' dias';
  end if;

  if v_base in ('engajado', 'oscilando') then
    if p_anterior in ('em_risco', 'abandono') then
      return query select 'recuperado'::text, 'voltou a treinar; ' || v_motivo;
      return;
    end if;
    if p_anterior = 'recuperado' and p_anterior_desde > p_agora - make_interval(days => c.dias_recuperado) then
      return query select 'recuperado'::text, 'voltou a treinar; ' || v_motivo;
      return;
    end if;
  end if;
  return query select v_base, v_motivo;
end;
$$;

create or replace function engajamento.atualizar_retencao_aluno(p_aluno uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  c engajamento.config_retencao;
  s engajamento.status_retencao;
  v_prof uuid;
  v_inicio timestamptz;
  v_ultima timestamptz;
  v_dias integer;
  v_treinos integer;
  v_dores integer;
  v_novo record;
  v_nome text;
begin
  select v.profissional_id, v.inicio into v_prof, v_inicio
    from core.vinculo_aluno_profissional v where v.aluno_id = p_aluno and v.fim is null;
  if v_prof is null then
    return null;
  end if;
  select * into c from engajamento.config_retencao where id = 1;
  select * into s from engajamento.status_retencao where aluno_id = p_aluno;

  select greatest(
           (select max(coalesce(x.concluida_em, x.iniciada_em)) from saude.execucao_treino x where x.aluno_id = p_aluno),
           (select max(f.criado_em) from saude.feedback_treino f where f.aluno_id = p_aluno),
           v_inicio)
    into v_ultima;
  v_dias := greatest(0, (now()::date - (v_ultima at time zone 'America/Sao_Paulo')::date));
  select count(distinct (x.concluida_em at time zone 'America/Sao_Paulo')::date) into v_treinos
    from saude.execucao_treino x
   where x.aluno_id = p_aluno and x.concluida_em > now() - make_interval(days => c.janela_dias);
  select count(*) into v_dores
    from saude.feedback_treino f
   where f.aluno_id = p_aluno and f.dor_local is not null and f.criado_em > now() - make_interval(days => c.janela_dias);

  select * into v_novo from engajamento.classificar_retencao(v_dias, v_treinos, v_dores, s.status, s.desde, c);

  insert into engajamento.status_retencao as t (aluno_id, status, desde, calculado_em, dias_sem_atividade, treinos_janela, motivo)
  values (p_aluno, v_novo.status, now(), now(), v_dias, v_treinos, v_novo.motivo)
  on conflict (aluno_id) do update
    set status = excluded.status,
        desde = case when t.status = excluded.status then t.desde else now() end,
        calculado_em = now(), dias_sem_atividade = excluded.dias_sem_atividade,
        treinos_janela = excluded.treinos_janela, motivo = excluded.motivo;

  if s.status is distinct from v_novo.status then
    insert into engajamento.historico_retencao (aluno_id, de, para) values (p_aluno, s.status, v_novo.status);
    if v_novo.status = 'em_risco' then
      select nome into v_nome from core.usuario where id = p_aluno;
      perform engajamento.notificar(v_prof, 'retencao', v_nome || ' entrou em risco de abandono',
        null, '/pro?status=em_risco', 'risco:' || p_aluno || ':' || to_char(now(), 'YYYY-MM-DD'));
    end if;
  end if;
  return v_novo.status;
end;
$$;
revoke execute on function engajamento.atualizar_retencao_aluno(uuid) from public, anon, authenticated;

-- Recalcula todos os alunos com profissional (tarefa agendada).
create or replace function engajamento.atualizar_retencao()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v uuid;
  n integer := 0;
begin
  for v in select aluno_id from core.vinculo_aluno_profissional where fim is null loop
    perform engajamento.atualizar_retencao_aluno(v);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function engajamento.atualizar_retencao() from public, anon, authenticated;

-- Concluir um treino atualiza o status do aluno na hora.
create or replace function engajamento.ao_concluir_execucao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform engajamento.atualizar_retencao_aluno(new.aluno_id);
  return new;
end;
$$;
create trigger retencao_ao_concluir after update of concluida_em on saude.execucao_treino
  for each row when (old.concluida_em is null and new.concluida_em is not null)
  execute function engajamento.ao_concluir_execucao();

-- Painel do profissional: recalcula os seus alunos e devolve a lista.
create or replace function engajamento.painel_retencao(p_status text default null)
returns table (aluno_id uuid, nome text, status text, desde timestamptz, dias_sem_atividade integer,
               treinos_janela integer, motivo text, ultimo_treino timestamptz, feedbacks_nao_lidos integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v uuid;
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501';
  end if;
  for v in select vp.aluno_id from core.vinculo_aluno_profissional vp where vp.profissional_id = auth.uid() and vp.fim is null loop
    perform engajamento.atualizar_retencao_aluno(v);
  end loop;
  return query
  select u.id, u.nome, s.status, s.desde, s.dias_sem_atividade, s.treinos_janela, s.motivo,
         (select max(x.concluida_em) from saude.execucao_treino x where x.aluno_id = u.id),
         (select count(*)::int from saude.feedback_treino f where f.aluno_id = u.id and f.lido_em is null)
    from core.vinculo_aluno_profissional vp
    join core.usuario u on u.id = vp.aluno_id
    join engajamento.status_retencao s on s.aluno_id = u.id
   where vp.profissional_id = auth.uid() and vp.fim is null
     and (p_status is null or s.status = p_status)
   order by array_position(array['abandono', 'em_risco', 'oscilando', 'recuperado', 'engajado'], s.status), u.nome;
end;
$$;

-- ---------------------------------------------------------------------------
-- Agenda e teleconsulta
-- ---------------------------------------------------------------------------

create table engajamento.clinica_parceira (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null check (length(trim(nome)) >= 3),
  url_agendamento text not null check (url_agendamento ~ '^https://'),
  instrucoes      text,
  ativa           boolean not null default true,
  criada_em       timestamptz not null default now()
);
alter table engajamento.clinica_parceira enable row level security;
grant select, insert, update on engajamento.clinica_parceira to authenticated;
grant all on engajamento.clinica_parceira to service_role;
create policy clinica_ler on engajamento.clinica_parceira for select to authenticated using (ativa or core.eh_admin());
create policy clinica_admin_inserir on engajamento.clinica_parceira for insert to authenticated with check (core.eh_admin());
create policy clinica_admin_alterar on engajamento.clinica_parceira for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

create table engajamento.agenda_evento (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null check (tipo in ('avaliacao', 'reavaliacao', 'atendimento', 'teleconsulta')),
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  -- Nulo na teleconsulta: o profissional de Educação Física não vê consultas médicas.
  profissional_id uuid references core.usuario (id),
  clinica_id      uuid references engajamento.clinica_parceira (id),
  titulo          text check (length(titulo) <= 120),
  inicio          timestamptz not null,
  fim             timestamptz,
  local           text check (length(local) <= 200),
  link            text check (link ~ '^https://'),
  status          text not null default 'agendado' check (status in ('agendado', 'realizado', 'cancelado', 'faltou')),
  observacoes     text check (length(observacoes) <= 1000),
  criado_por      uuid not null references core.usuario (id),
  criado_em       timestamptz not null default now(),
  check (fim is null or fim > inicio),
  check ((tipo = 'teleconsulta') = (profissional_id is null))
);
create index agenda_profissional on engajamento.agenda_evento (profissional_id, inicio);
create index agenda_aluno on engajamento.agenda_evento (aluno_id, inicio);
alter table engajamento.agenda_evento enable row level security;
grant all on engajamento.agenda_evento to service_role;

create or replace function engajamento.nome_tipo_evento(p_tipo text)
returns text
language sql immutable
as $$
  select case p_tipo when 'avaliacao' then 'Avaliação física' when 'reavaliacao' then 'Reavaliação'
                     when 'atendimento' then 'Atendimento' when 'teleconsulta' then 'Teleconsulta' else p_tipo end
$$;

create or replace function engajamento.quando(p_inicio timestamptz)
returns text
language sql stable
as $$
  select to_char(p_inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
$$;

create or replace function engajamento.criar_evento(
  p_tipo text, p_aluno uuid, p_inicio timestamptz, p_fim timestamptz default null, p_titulo text default null,
  p_local text default null, p_link text default null, p_observacoes text default null, p_clinica uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_prof uuid;
begin
  if p_tipo = 'teleconsulta' then
    if p_aluno <> auth.uid() and not core.eh_admin() then
      raise exception 'A teleconsulta é registrada pelo próprio aluno' using errcode = '42501';
    end if;
    if not exists (
      select 1 from core.assinatura a join core.plano pl on pl.id = a.plano_id
       where a.usuario_id = p_aluno and a.status = 'ativa' and (a.fim is null or a.fim > now()) and pl.inclui_teleconsulta) then
      raise exception 'Teleconsulta disponível só no plano com teleconsulta' using errcode = 'P0001', hint = 'SEM_PLANO';
    end if;
    v_prof := null;
  else
    if not (core.eh_profissional_ativo() and core.eh_profissional_do_aluno(p_aluno)) then
      raise exception 'Aluno não vinculado a este profissional' using errcode = '42501';
    end if;
    v_prof := auth.uid();
  end if;
  insert into engajamento.agenda_evento (tipo, aluno_id, profissional_id, clinica_id, titulo, inicio, fim, local, link, observacoes, criado_por)
  values (p_tipo, p_aluno, v_prof, p_clinica, nullif(trim(coalesce(p_titulo, '')), ''), p_inicio, p_fim,
          nullif(trim(coalesce(p_local, '')), ''), nullif(trim(coalesce(p_link, '')), ''),
          nullif(trim(coalesce(p_observacoes, '')), ''), auth.uid())
  returning id into v_id;
  if v_prof is not null then
    perform engajamento.notificar(p_aluno, 'agenda',
      'Novo agendamento: ' || engajamento.nome_tipo_evento(p_tipo) || ' em ' || engajamento.quando(p_inicio),
      null, '/app/agenda', null);
  end if;
  return v_id;
end;
$$;

create or replace function engajamento.alterar_evento(
  p_id uuid, p_status text, p_inicio timestamptz default null, p_fim timestamptz default null,
  p_local text default null, p_link text default null, p_observacoes text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  e engajamento.agenda_evento;
begin
  select * into e from engajamento.agenda_evento where id = p_id;
  if not found or not (
       (e.profissional_id = auth.uid() and core.eh_profissional_ativo())
    or (e.tipo = 'teleconsulta' and e.aluno_id = auth.uid())
    or core.eh_admin()) then
    raise exception 'Agendamento não encontrado' using errcode = 'P0002';
  end if;
  update engajamento.agenda_evento
     set status = coalesce(p_status, status),
         inicio = coalesce(p_inicio, inicio),
         fim = case when p_inicio is not null then p_fim else fim end,
         local = coalesce(nullif(trim(p_local), ''), local),
         link = coalesce(nullif(trim(p_link), ''), link),
         observacoes = coalesce(nullif(trim(p_observacoes), ''), observacoes)
   where id = p_id;
  if e.profissional_id is not null and (p_status = 'cancelado' or (p_inicio is not null and p_inicio <> e.inicio)) then
    perform engajamento.notificar(e.aluno_id, 'agenda',
      case when p_status = 'cancelado'
           then 'Cancelado: ' || engajamento.nome_tipo_evento(e.tipo) || ' de ' || engajamento.quando(e.inicio)
           else 'Remarcado: ' || engajamento.nome_tipo_evento(e.tipo) || ' para ' || engajamento.quando(p_inicio) end,
      null, '/app/agenda', null);
  end if;
end;
$$;

-- Reavaliações previstas (última avaliação assinada + intervalo), sem log:
-- só a data, nenhum valor de saúde.
create or replace function engajamento.reavaliacoes_previstas(p_profissional uuid default null, p_aluno uuid default null)
returns table (aluno_id uuid, profissional_id uuid, data date)
language sql stable security definer set search_path = ''
as $$
  select distinct on (a.aluno_id) a.aluno_id, vp.profissional_id,
         (a.assinada_em at time zone 'America/Sao_Paulo')::date + a.intervalo_reavaliacao_dias
    from saude.avaliacao a
    join core.vinculo_aluno_profissional vp on vp.aluno_id = a.aluno_id and vp.fim is null
   where a.status = 'assinada'
     and (p_profissional is null or vp.profissional_id = p_profissional)
     and (p_aluno is null or a.aluno_id = p_aluno)
   order by a.aluno_id, a.assinada_em desc
$$;
revoke execute on function engajamento.reavaliacoes_previstas(uuid, uuid) from public, anon, authenticated;

-- Agenda de quem está logado: eventos + reavaliações previstas ainda sem horário.
create or replace function engajamento.agenda(p_de timestamptz, p_ate timestamptz)
returns table (id uuid, tipo text, aluno_id uuid, aluno_nome text, profissional_nome text, titulo text,
               inicio timestamptz, fim timestamptz, local text, link text, status text, observacoes text,
               previsto boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_prof boolean := core.eh_profissional_ativo();
begin
  return query
  select e.id, e.tipo, e.aluno_id, ua.nome, up.nome, e.titulo, e.inicio, e.fim, e.local, e.link, e.status, e.observacoes, false
    from engajamento.agenda_evento e
    join core.usuario ua on ua.id = e.aluno_id
    left join core.usuario up on up.id = e.profissional_id
   where e.inicio >= p_de and e.inicio < p_ate
     and (e.aluno_id = auth.uid() or (v_prof and e.profissional_id = auth.uid()))
  union all
  select null::uuid, 'reavaliacao'::text, r.aluno_id, ua.nome, up.nome, null::text,
         (r.data::timestamp + time '09:00') at time zone 'America/Sao_Paulo', null::timestamptz,
         null::text, null::text, 'previsto'::text, null::text, true
    from engajamento.reavaliacoes_previstas(case when v_prof then auth.uid() end, case when v_prof then null else auth.uid() end) r
    join core.usuario ua on ua.id = r.aluno_id
    join core.usuario up on up.id = r.profissional_id
   where (r.data::timestamp + time '09:00') at time zone 'America/Sao_Paulo' >= p_de
     and (r.data::timestamp + time '09:00') at time zone 'America/Sao_Paulo' < p_ate
     and not exists (
       select 1 from engajamento.agenda_evento e
        where e.aluno_id = r.aluno_id and e.tipo in ('avaliacao', 'reavaliacao') and e.status <> 'cancelado'
          and e.inicio > (r.data - 30)::timestamp at time zone 'America/Sao_Paulo')
  order by 7;
end;
$$;

-- Lembretes (tarefa agendada): 24 h antes de cada evento e 7 dias antes da
-- reavaliação prevista. A chave impede repetição.
create or replace function engajamento.gerar_lembretes()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  e record;
  n integer := 0;
begin
  for e in select * from engajamento.agenda_evento
            where status = 'agendado' and inicio > now() and inicio <= now() + interval '24 hours' loop
    perform engajamento.notificar(e.aluno_id, 'lembrete',
      engajamento.nome_tipo_evento(e.tipo) || ' ' || engajamento.quando(e.inicio), e.local, '/app/agenda',
      'lembrete:' || e.id || ':' || e.aluno_id || ':' || e.inicio);
    if e.profissional_id is not null then
      perform engajamento.notificar(e.profissional_id, 'lembrete',
        engajamento.nome_tipo_evento(e.tipo) || ' com ' || (select nome from core.usuario where id = e.aluno_id)
          || ' ' || engajamento.quando(e.inicio), e.local, '/pro/agenda',
        'lembrete:' || e.id || ':' || e.profissional_id || ':' || e.inicio);
    end if;
    n := n + 1;
  end loop;
  for e in select * from engajamento.reavaliacoes_previstas()
            where data between current_date and current_date + 7 loop
    perform engajamento.notificar(e.aluno_id, 'lembrete', 'Sua reavaliação está prevista para '
      || to_char(e.data, 'DD/MM'), 'Combine o horário com o seu profissional.', '/app/agenda',
      'reavaliacao:' || e.aluno_id || ':' || e.data);
    perform engajamento.notificar(e.profissional_id, 'lembrete', 'Reavaliação de '
      || (select nome from core.usuario where id = e.aluno_id) || ' prevista para ' || to_char(e.data, 'DD/MM'),
      null, '/pro/agenda', 'reavaliacao:' || e.aluno_id || ':' || e.profissional_id || ':' || e.data);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function engajamento.gerar_lembretes() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Chat aluno e profissional
-- ---------------------------------------------------------------------------

create table engajamento.conversa (
  id              uuid primary key default gen_random_uuid(),
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  profissional_id uuid not null references core.usuario (id) on delete cascade,
  criada_em       timestamptz not null default now(),
  unique (aluno_id, profissional_id)
);
alter table engajamento.conversa enable row level security;
grant select on engajamento.conversa to authenticated;
grant all on engajamento.conversa to service_role;
create policy conversa_participantes on engajamento.conversa for select to authenticated
  using (auth.uid() in (aluno_id, profissional_id));

create table engajamento.mensagem (
  id          uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references engajamento.conversa (id) on delete cascade,
  autor_id    uuid not null references core.usuario (id) on delete cascade,
  texto       text not null check (length(trim(texto)) between 1 and 2000),
  criada_em   timestamptz not null default now(),
  lida_em     timestamptz
);
create index mensagem_conversa on engajamento.mensagem (conversa_id, criada_em);
alter table engajamento.mensagem enable row level security;
grant select on engajamento.mensagem to authenticated;
grant all on engajamento.mensagem to service_role;
-- Só os participantes; o admin não lê conversas.
create policy mensagem_participantes on engajamento.mensagem for select to authenticated
  using (exists (select 1 from engajamento.conversa c where c.id = conversa_id and auth.uid() in (c.aluno_id, c.profissional_id)));

create or replace function engajamento.chat_liberado(p_aluno uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from core.assinatura a join core.plano pl on pl.id = a.plano_id
     where a.usuario_id = p_aluno and a.status = 'ativa' and (a.fim is null or a.fim > now()) and pl.inclui_chat)
$$;
revoke execute on function engajamento.chat_liberado(uuid) from public, anon, authenticated;

-- Abre (ou devolve) a conversa do aluno com o profissional responsável atual.
create or replace function engajamento.abrir_conversa(p_aluno uuid default null)
returns table (conversa_id uuid, liberado boolean, outro_nome text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
  v_prof uuid;
  v_id uuid;
begin
  select vp.profissional_id into v_prof from core.vinculo_aluno_profissional vp where vp.aluno_id = v_aluno and vp.fim is null;
  if v_prof is null or (v_aluno <> auth.uid() and v_prof <> auth.uid()) then
    raise exception 'Sem profissional responsável' using errcode = 'P0002';
  end if;
  insert into engajamento.conversa (aluno_id, profissional_id) values (v_aluno, v_prof)
  on conflict (aluno_id, profissional_id) do nothing;
  select c.id into v_id from engajamento.conversa c where c.aluno_id = v_aluno and c.profissional_id = v_prof;
  return query select v_id, engajamento.chat_liberado(v_aluno),
    (select nome from core.usuario where id = case when auth.uid() = v_aluno then v_prof else v_aluno end);
end;
$$;

create or replace function engajamento.enviar_mensagem(p_conversa uuid, p_texto text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c engajamento.conversa;
  v_id uuid;
  v_dest uuid;
  v_nome text;
begin
  select * into c from engajamento.conversa where id = p_conversa and auth.uid() in (aluno_id, profissional_id);
  if not found then
    raise exception 'Conversa não encontrada' using errcode = 'P0002';
  end if;
  if not exists (select 1 from core.vinculo_aluno_profissional v
                  where v.aluno_id = c.aluno_id and v.profissional_id = c.profissional_id and v.fim is null) then
    raise exception 'O vínculo entre aluno e profissional terminou' using errcode = 'P0001';
  end if;
  if not engajamento.chat_liberado(c.aluno_id) then
    raise exception 'O chat faz parte do plano Performance' using errcode = 'P0001', hint = 'SEM_PLANO';
  end if;
  insert into engajamento.mensagem (conversa_id, autor_id, texto) values (p_conversa, auth.uid(), trim(p_texto))
  returning id into v_id;
  v_dest := case when auth.uid() = c.aluno_id then c.profissional_id else c.aluno_id end;
  select nome into v_nome from core.usuario where id = auth.uid();
  -- Um aviso por vez: só notifica se o destinatário não tem aviso de chat não lido desta conversa.
  if not exists (select 1 from engajamento.notificacao n
                  where n.usuario_id = v_dest and n.tipo = 'chat' and n.lida_em is null
                    and n.link = case when v_dest = c.aluno_id then '/app/chat' else '/pro/chat/' || c.aluno_id end) then
    perform engajamento.notificar(v_dest, 'chat', 'Nova mensagem de ' || split_part(v_nome, ' ', 1), null,
      case when v_dest = c.aluno_id then '/app/chat' else '/pro/chat/' || c.aluno_id end, null);
  end if;
  return v_id;
end;
$$;

create or replace function engajamento.ler_mensagens(p_conversa uuid, p_depois timestamptz default null)
returns table (id uuid, autor_id uuid, texto text, criada_em timestamptz, lida_em timestamptz, minha boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  c engajamento.conversa;
begin
  select * into c from engajamento.conversa x where x.id = p_conversa and auth.uid() in (x.aluno_id, x.profissional_id);
  if not found then
    raise exception 'Conversa não encontrada' using errcode = 'P0002';
  end if;
  update engajamento.mensagem m set lida_em = now()
   where m.conversa_id = p_conversa and m.autor_id <> auth.uid() and m.lida_em is null;
  update engajamento.notificacao n set lida_em = now()
   where n.usuario_id = auth.uid() and n.tipo = 'chat' and n.lida_em is null
     and n.link = case when auth.uid() = c.aluno_id then '/app/chat' else '/pro/chat/' || c.aluno_id end;
  return query
  select m.id, m.autor_id, m.texto, m.criada_em, m.lida_em, m.autor_id = auth.uid()
    from engajamento.mensagem m
   where m.conversa_id = p_conversa and (p_depois is null or m.criada_em > p_depois)
   order by m.criada_em
   limit 500;
end;
$$;

-- Conversas do profissional.
create or replace function engajamento.minhas_conversas()
returns table (aluno_id uuid, aluno_nome text, ultima_em timestamptz, nao_lidas integer, liberado boolean)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501';
  end if;
  return query
  select u.id, u.nome,
         (select max(m.criada_em) from engajamento.mensagem m join engajamento.conversa c on c.id = m.conversa_id
           where c.aluno_id = u.id and c.profissional_id = auth.uid()),
         (select count(*)::int from engajamento.mensagem m join engajamento.conversa c on c.id = m.conversa_id
           where c.aluno_id = u.id and c.profissional_id = auth.uid() and m.autor_id = u.id and m.lida_em is null),
         engajamento.chat_liberado(u.id)
    from core.vinculo_aluno_profissional vp join core.usuario u on u.id = vp.aluno_id
   where vp.profissional_id = auth.uid() and vp.fim is null
   order by 3 desc nulls last, u.nome;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tarefas agendadas (quando o pg_cron existe, como no Supabase)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('shape-lembretes', '*/10 * * * *', 'select engajamento.gerar_lembretes()');
    perform cron.schedule('shape-retencao', '15 * * * *', 'select engajamento.atualizar_retencao()');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: nutricionista com acesso lê fotos e anexos do aluno
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute 'drop policy if exists saude_ler on storage.objects';
    execute $p$
      create policy saude_ler on storage.objects for select to authenticated
      using (
        bucket_id = 'saude' and (
          (storage.foldername(name))[1] = auth.uid()::text
          or core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid)
          or saude.nutri_tem_acesso(((storage.foldername(name))[1])::uuid)
        )
      )
    $p$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema engajamento from public, anon;
revoke execute on function
  saude.nutricionistas_parceiros(), saude.convidar_nutricionista(uuid, uuid),
  saude.responder_convite_nutricionista(uuid, boolean), saude.revogar_nutricionista(uuid),
  saude.acessos_nutricionista(uuid), saude.meus_pacientes(),
  saude.registrar_feedback(uuid, integer, text, integer, uuid[], text), saude.relatorio_execucao(uuid),
  saude.feedbacks_nao_lidos()
from public;
revoke execute on all functions in schema saude from anon;
grant execute on function saude.ler_compartilhado(text) to anon;

grant execute on function
  saude.nutricionistas_parceiros(), saude.convidar_nutricionista(uuid, uuid),
  saude.responder_convite_nutricionista(uuid, boolean), saude.revogar_nutricionista(uuid),
  saude.acessos_nutricionista(uuid), saude.meus_pacientes(),
  saude.registrar_feedback(uuid, integer, text, integer, uuid[], text), saude.relatorio_execucao(uuid),
  saude.feedbacks_nao_lidos(),
  saude.listar_avaliacoes(uuid), saude.ler_avaliacao(uuid), saude.serie_evolucao(uuid),
  saude.fotos_do_aluno(uuid), saude.proxima_reavaliacao(uuid), saude.listar_programas(uuid),
  saude.ler_programa(uuid), saude.historico_execucoes(uuid, integer)
to authenticated;

grant execute on function
  engajamento.marcar_notificacoes_lidas(uuid[]), engajamento.salvar_inscricao_push(text, text, text),
  engajamento.painel_retencao(text), engajamento.classificar_retencao(integer, integer, integer, text, timestamptz, engajamento.config_retencao, timestamptz),
  engajamento.criar_evento(text, uuid, timestamptz, timestamptz, text, text, text, text, uuid),
  engajamento.alterar_evento(uuid, text, timestamptz, timestamptz, text, text, text),
  engajamento.agenda(timestamptz, timestamptz), engajamento.nome_tipo_evento(text), engajamento.quando(timestamptz),
  engajamento.abrir_conversa(uuid), engajamento.enviar_mensagem(uuid, text),
  engajamento.ler_mensagens(uuid, timestamptz), engajamento.minhas_conversas()
to authenticated;

grant execute on function
  engajamento.push_pendentes(integer), engajamento.marcar_push_enviado(uuid[]),
  engajamento.remover_inscricao_push(text), engajamento.gerar_lembretes(), engajamento.atualizar_retencao()
to service_role;
