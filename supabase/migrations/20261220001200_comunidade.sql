-- Meu Shape: painel de hábito (meta semanal e semanas seguidas) e rede social
-- interna (feed de conquistas, comunidades, reações, comentários e denúncias).
--
-- Regras de privacidade:
--   * Nada de saúde ou medidas vai para o feed. Conquistas só falam de
--     hábito (treinos, semanas, níveis, desafios).
--   * Post automático de conquista só com a opção ligada pelo próprio aluno.
--   * Comunidades fechadas: só membros aprovados veem os posts.

-- ---------------------------------------------------------------------------
-- Painel do Início
-- ---------------------------------------------------------------------------

-- Semanas seguidas com a meta de treinos cumprida. A semana atual só entra se
-- já cumpriu a meta (enquanto está em andamento ela não quebra a sequência).
create or replace function engajamento.semanas_seguidas(p_usuario uuid)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_meta integer := (select meta_semanal from engajamento.config_gamificacao where id = 1);
  v_semana date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date;
  v_total integer := 0;
begin
  if engajamento.treinos_no_periodo(p_usuario, v_semana, v_semana + 6) >= v_meta then
    v_total := 1;
  end if;
  loop
    v_semana := v_semana - 7;
    exit when v_total >= 520
      or engajamento.treinos_no_periodo(p_usuario, v_semana, v_semana + 6) < v_meta;
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;
revoke execute on function engajamento.semanas_seguidas(uuid) from public, anon, authenticated;

create or replace function engajamento.meu_painel()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  c engajamento.config_gamificacao;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_semana date := date_trunc('week', v_hoje)::date;
  v_xp integer;
begin
  if u is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  select * into c from engajamento.config_gamificacao where id = 1;
  v_xp := engajamento.xp_total(u);
  return jsonb_build_object(
    'hoje', v_hoje,
    'xp', v_xp,
    'nivel', engajamento.nivel(v_xp),
    'niveis', c.niveis,
    'saldo', engajamento.saldo_coins(u),
    'meta_semanal', c.meta_semanal,
    'treinos_semana', engajamento.treinos_no_periodo(u, v_semana, v_semana + 6),
    'semanas_seguidas', engajamento.semanas_seguidas(u),
    'dias_treinados', coalesce((
      select jsonb_agg(distinct (x.concluida_em at time zone 'America/Sao_Paulo')::date)
        from saude.execucao_treino x
       where x.aluno_id = u and x.concluida_em is not null
         and (x.concluida_em at time zone 'America/Sao_Paulo')::date between v_semana and v_semana + 6
         and coalesce(x.duracao_s, 0) >= c.duracao_minima_min * 60), '[]'::jsonb),
    'total_treinos', engajamento.treinos_no_periodo(u, '2000-01-01', v_hoje),
    'desafios_concluidos', (select count(*) from engajamento.participacao_desafio
                             where usuario_id = u and concluido_em is not null),
    'tem_anamnese', exists (select 1 from saude.anamnese_envio where aluno_id = u),
    'tem_avaliacao', exists (select 1 from saude.avaliacao where aluno_id = u and status in ('assinada', 'substituida'))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Perfil público e preferências
-- ---------------------------------------------------------------------------

-- O que outros membros veem de uma pessoa: nome, foto e nível. Nada mais.
create or replace function engajamento.perfis_publicos(p_ids uuid[])
returns table (id uuid, nome text, avatar_path text, nivel text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.nome, u.avatar_path, engajamento.nivel(engajamento.xp_total(u.id))
    from core.usuario u
   where u.id = any (p_ids) and auth.uid() is not null
$$;

create table engajamento.config_social (
  usuario_id          uuid primary key references core.usuario (id) on delete cascade,
  postar_conquistas   boolean not null default false,
  aceitou_regras_em   timestamptz,
  atualizado_em       timestamptz not null default now()
);
alter table engajamento.config_social enable row level security;
grant select, insert, update on engajamento.config_social to authenticated;
grant all on engajamento.config_social to service_role;
create policy config_social_proprio on engajamento.config_social for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Comunidades
-- ---------------------------------------------------------------------------

create table engajamento.comunidade (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(trim(nome)) between 3 and 60),
  descricao   text check (length(descricao) <= 500),
  sigla       text not null check (sigla ~ '^[A-Z0-9]{1,3}$'),
  cor         text not null default 'azul' check (cor in ('azul', 'claro', 'branco', 'marinho')),
  fechada     boolean not null default false,
  loja_id     uuid references core.loja (id),
  ativa       boolean not null default true,
  criada_por  uuid references core.usuario (id),
  criada_em   timestamptz not null default now()
);

create table engajamento.membro_comunidade (
  comunidade_id uuid not null references engajamento.comunidade (id) on delete cascade,
  usuario_id    uuid not null references core.usuario (id) on delete cascade,
  status        text not null default 'ativo' check (status in ('ativo', 'pendente')),
  moderador     boolean not null default false,
  entrou_em     timestamptz not null default now(),
  primary key (comunidade_id, usuario_id)
);
create index membro_usuario on engajamento.membro_comunidade (usuario_id);

create or replace function engajamento.eh_membro(p_comunidade uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from engajamento.membro_comunidade
                  where comunidade_id = p_comunidade and usuario_id = auth.uid() and status = 'ativo')
$$;

create or replace function engajamento.modera(p_comunidade uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select core.eh_admin() or exists (select 1 from engajamento.membro_comunidade
                  where comunidade_id = p_comunidade and usuario_id = auth.uid() and status = 'ativo' and moderador)
$$;

alter table engajamento.comunidade enable row level security;
alter table engajamento.membro_comunidade enable row level security;
grant select, insert, update on engajamento.comunidade to authenticated;
grant select, delete on engajamento.membro_comunidade to authenticated;
grant all on engajamento.comunidade, engajamento.membro_comunidade to service_role;

create policy comunidade_ler on engajamento.comunidade for select to authenticated
  using (ativa or core.eh_admin());
create policy comunidade_admin_criar on engajamento.comunidade for insert to authenticated
  with check (core.eh_admin());
create policy comunidade_admin_editar on engajamento.comunidade for update to authenticated
  using (core.eh_admin()) with check (core.eh_admin());

create policy membro_ler on engajamento.membro_comunidade for select to authenticated
  using (usuario_id = auth.uid() or engajamento.modera(comunidade_id));
create policy membro_sair on engajamento.membro_comunidade for delete to authenticated
  using (usuario_id = auth.uid() or engajamento.modera(comunidade_id));

-- Lista com contagem de membros e a situação de quem pergunta.
create or replace function engajamento.listar_comunidades()
returns table (id uuid, nome text, descricao text, sigla text, cor text, fechada boolean,
               membros bigint, minha_situacao text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.nome, c.descricao, c.sigla, c.cor, c.fechada,
         (select count(*) from engajamento.membro_comunidade m where m.comunidade_id = c.id and m.status = 'ativo'),
         (select m.status from engajamento.membro_comunidade m where m.comunidade_id = c.id and m.usuario_id = auth.uid())
    from engajamento.comunidade c
   where c.ativa and auth.uid() is not null
   order by c.nome
$$;

create or replace function engajamento.entrar_comunidade(p_comunidade uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_fechada boolean;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  select fechada into v_fechada from engajamento.comunidade where id = p_comunidade and ativa;
  if not found then
    raise exception 'Comunidade não encontrada' using errcode = 'P0002';
  end if;
  v_status := case when v_fechada then 'pendente' else 'ativo' end;
  insert into engajamento.membro_comunidade (comunidade_id, usuario_id, status)
  values (p_comunidade, auth.uid(), v_status)
  on conflict (comunidade_id, usuario_id) do nothing;
  return (select status from engajamento.membro_comunidade where comunidade_id = p_comunidade and usuario_id = auth.uid());
end;
$$;

create or replace function engajamento.aprovar_membro(p_comunidade uuid, p_usuario uuid, p_moderador boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not engajamento.modera(p_comunidade) then
    raise exception 'Apenas moderadores' using errcode = '42501';
  end if;
  update engajamento.membro_comunidade
     set status = 'ativo', moderador = moderador or (p_moderador and core.eh_admin())
   where comunidade_id = p_comunidade and usuario_id = p_usuario;
  perform engajamento.notificar(p_usuario, 'comunidade', 'Você entrou na comunidade '
    || (select nome from engajamento.comunidade where id = p_comunidade), null,
    '/app/comunidade/' || p_comunidade, 'membro:' || p_comunidade || ':' || p_usuario);
end;
$$;

-- ---------------------------------------------------------------------------
-- Posts, reações, comentários e denúncias
-- ---------------------------------------------------------------------------

create table engajamento.post (
  id             uuid primary key default gen_random_uuid(),
  autor_id       uuid not null references core.usuario (id) on delete cascade,
  comunidade_id  uuid references engajamento.comunidade (id) on delete cascade,
  tipo           text not null default 'texto' check (tipo in ('texto', 'conquista')),
  texto          text check (length(texto) <= 1000),
  -- Conquista: {tipo: nivel|semanas|desafio|treinos, titulo, detalhe, valor}
  conquista      jsonb,
  chave          text,
  oculto         boolean not null default false,
  criado_em      timestamptz not null default now(),
  check ((tipo = 'conquista') = (conquista is not null)),
  check (tipo = 'conquista' or length(trim(coalesce(texto, ''))) >= 1)
);
create unique index post_chave_unica on engajamento.post (autor_id, chave) where chave is not null;
create index post_feed on engajamento.post (comunidade_id, criado_em desc);
create index post_autor on engajamento.post (autor_id, criado_em desc);

create table engajamento.reacao (
  post_id     uuid not null references engajamento.post (id) on delete cascade,
  usuario_id  uuid not null references core.usuario (id) on delete cascade,
  criada_em   timestamptz not null default now(),
  primary key (post_id, usuario_id)
);

create table engajamento.comentario (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references engajamento.post (id) on delete cascade,
  autor_id   uuid not null references core.usuario (id) on delete cascade,
  texto      text not null check (length(trim(texto)) between 1 and 500),
  oculto     boolean not null default false,
  criado_em  timestamptz not null default now()
);
create index comentario_post on engajamento.comentario (post_id, criado_em);

create table engajamento.denuncia (
  id             uuid primary key default gen_random_uuid(),
  post_id        uuid references engajamento.post (id) on delete cascade,
  comentario_id  uuid references engajamento.comentario (id) on delete cascade,
  autor_id       uuid not null references core.usuario (id) on delete cascade,
  motivo         text not null check (motivo in ('ofensivo', 'spam', 'saude', 'outro')),
  detalhe        text check (length(detalhe) <= 300),
  status         text not null default 'aberta' check (status in ('aberta', 'mantido', 'removido')),
  resolvida_por  uuid references core.usuario (id),
  criada_em      timestamptz not null default now(),
  check ((post_id is null) <> (comentario_id is null))
);
create unique index denuncia_unica_post on engajamento.denuncia (autor_id, post_id) where post_id is not null;
create unique index denuncia_unica_comentario on engajamento.denuncia (autor_id, comentario_id) where comentario_id is not null;

-- Quem pode ver um post.
create or replace function engajamento.pode_ver_post(p_comunidade uuid, p_autor uuid, p_oculto boolean)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
     and (not p_oculto or p_autor = auth.uid() or core.eh_admin())
     and (p_comunidade is null
          or core.eh_admin()
          or engajamento.eh_membro(p_comunidade)
          or exists (select 1 from engajamento.comunidade c where c.id = p_comunidade and not c.fechada and c.ativa))
$$;

alter table engajamento.post enable row level security;
alter table engajamento.reacao enable row level security;
alter table engajamento.comentario enable row level security;
alter table engajamento.denuncia enable row level security;
grant select, delete on engajamento.post to authenticated;
grant insert (comunidade_id, texto) on engajamento.post to authenticated;
grant select, insert, delete on engajamento.reacao to authenticated;
grant select, delete on engajamento.comentario to authenticated;
grant insert (post_id, texto) on engajamento.comentario to authenticated;
grant select on engajamento.denuncia to authenticated;
grant insert (post_id, comentario_id, motivo, detalhe) on engajamento.denuncia to authenticated;
grant all on engajamento.post, engajamento.reacao, engajamento.comentario, engajamento.denuncia to service_role;

create policy post_ler on engajamento.post for select to authenticated
  using (engajamento.pode_ver_post(comunidade_id, autor_id, oculto));
-- Post de texto: no feed geral, ou numa comunidade da qual a pessoa é membro.
create policy post_criar on engajamento.post for insert to authenticated
  with check (autor_id = auth.uid() and tipo = 'texto'
              and (comunidade_id is null or engajamento.eh_membro(comunidade_id)));
create policy post_apagar on engajamento.post for delete to authenticated
  using (autor_id = auth.uid() or core.eh_admin() or (comunidade_id is not null and engajamento.modera(comunidade_id)));

create policy reacao_ler on engajamento.reacao for select to authenticated
  using (exists (select 1 from engajamento.post p where p.id = post_id));
create policy reacao_dar on engajamento.reacao for insert to authenticated
  with check (usuario_id = auth.uid() and exists (select 1 from engajamento.post p where p.id = post_id));
create policy reacao_tirar on engajamento.reacao for delete to authenticated
  using (usuario_id = auth.uid());

create policy comentario_ler on engajamento.comentario for select to authenticated
  using ((not oculto or autor_id = auth.uid() or core.eh_admin())
         and exists (select 1 from engajamento.post p where p.id = post_id));
create policy comentario_criar on engajamento.comentario for insert to authenticated
  with check (autor_id = auth.uid() and exists (
    select 1 from engajamento.post p where p.id = post_id
       and (p.comunidade_id is null or engajamento.eh_membro(p.comunidade_id) or core.eh_admin())));
create policy comentario_apagar on engajamento.comentario for delete to authenticated
  using (autor_id = auth.uid() or core.eh_admin());

create policy denuncia_ler on engajamento.denuncia for select to authenticated
  using (autor_id = auth.uid() or core.eh_admin());
create policy denuncia_criar on engajamento.denuncia for insert to authenticated
  with check (autor_id = auth.uid());

-- Autor e horário sempre do servidor.
create or replace function engajamento.preencher_autor()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and current_user = 'authenticated' then
    if tg_table_name = 'reacao' then
      new.usuario_id := auth.uid();
    else
      new.autor_id := auth.uid();
    end if;
  end if;
  return new;
end;
$$;
create trigger post_autor before insert on engajamento.post
  for each row execute function engajamento.preencher_autor();
create trigger comentario_autor before insert on engajamento.comentario
  for each row execute function engajamento.preencher_autor();
create trigger denuncia_autor before insert on engajamento.denuncia
  for each row execute function engajamento.preencher_autor();
create trigger reacao_autor before insert on engajamento.reacao
  for each row execute function engajamento.preencher_autor();

-- Três denúncias abertas escondem o conteúdo até a moderação decidir.
create or replace function engajamento.ao_denunciar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.post_id is not null and (select count(*) from engajamento.denuncia
       where post_id = new.post_id and status = 'aberta') >= 3 then
    update engajamento.post set oculto = true where id = new.post_id;
  elsif new.comentario_id is not null and (select count(*) from engajamento.denuncia
       where comentario_id = new.comentario_id and status = 'aberta') >= 3 then
    update engajamento.comentario set oculto = true where id = new.comentario_id;
  end if;
  return new;
end;
$$;
create trigger denuncia_ocultar after insert on engajamento.denuncia
  for each row execute function engajamento.ao_denunciar();

create or replace function engajamento.resolver_denuncia(p_denuncia uuid, p_remover boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d engajamento.denuncia;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  select * into d from engajamento.denuncia where id = p_denuncia;
  if not found then
    raise exception 'Denúncia não encontrada' using errcode = 'P0002';
  end if;
  if d.post_id is not null then
    update engajamento.post set oculto = p_remover where id = d.post_id;
    update engajamento.denuncia set status = case when p_remover then 'removido' else 'mantido' end, resolvida_por = auth.uid()
     where post_id = d.post_id and status = 'aberta';
  else
    update engajamento.comentario set oculto = p_remover where id = d.comentario_id;
    update engajamento.denuncia set status = case when p_remover then 'removido' else 'mantido' end, resolvida_por = auth.uid()
     where comentario_id = d.comentario_id and status = 'aberta';
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'resolver_denuncia', 'denuncia', p_denuncia, jsonb_build_object('remover', p_remover));
end;
$$;

-- Avisos ao autor: reação (uma por pessoa e post) e comentário.
alter table engajamento.notificacao drop constraint notificacao_tipo_check;
alter table engajamento.notificacao add constraint notificacao_tipo_check
  check (tipo in ('agenda', 'lembrete', 'retencao', 'feedback', 'chat', 'nutricionista', 'treino', 'avaliacao',
                  'pagamento', 'sistema', 'comunidade'));

create or replace function engajamento.avisar_autor()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  p engajamento.post;
  v_quem text;
begin
  select * into p from engajamento.post where id = new.post_id;
  if tg_table_name = 'reacao' then
    if p.autor_id = new.usuario_id then return new; end if;
    select split_part(nome, ' ', 1) into v_quem from core.usuario where id = new.usuario_id;
    perform engajamento.notificar(p.autor_id, 'comunidade', v_quem || ' mandou Força no seu post', null,
      '/app/comunidade/post/' || p.id, 'reacao:' || p.id || ':' || new.usuario_id);
  else
    if p.autor_id = new.autor_id then return new; end if;
    select split_part(nome, ' ', 1) into v_quem from core.usuario where id = new.autor_id;
    perform engajamento.notificar(p.autor_id, 'comunidade', v_quem || ' comentou no seu post', left(new.texto, 120),
      '/app/comunidade/post/' || p.id, 'comentario:' || new.id);
  end if;
  return new;
end;
$$;
create trigger reacao_avisar after insert on engajamento.reacao
  for each row execute function engajamento.avisar_autor();
create trigger comentario_avisar after insert on engajamento.comentario
  for each row execute function engajamento.avisar_autor();

-- Feed: posts visíveis com autor, contagens e se eu já reagi.
create or replace function engajamento.feed(p_comunidade uuid default null, p_antes timestamptz default null,
                                            p_limite integer default 20, p_post uuid default null)
returns table (id uuid, autor_id uuid, autor_nome text, autor_avatar text, autor_nivel text,
               comunidade_id uuid, comunidade_nome text, tipo text, texto text, conquista jsonb,
               oculto boolean, criado_em timestamptz, reacoes bigint, comentarios bigint, reagi boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.autor_id, u.nome, u.avatar_path, engajamento.nivel(engajamento.xp_total(u.id)),
         p.comunidade_id, c.nome, p.tipo, p.texto, p.conquista, p.oculto, p.criado_em,
         (select count(*) from engajamento.reacao r where r.post_id = p.id),
         (select count(*) from engajamento.comentario m where m.post_id = p.id and not m.oculto),
         exists (select 1 from engajamento.reacao r where r.post_id = p.id and r.usuario_id = auth.uid())
    from engajamento.post p
    join core.usuario u on u.id = p.autor_id
    left join engajamento.comunidade c on c.id = p.comunidade_id
   where engajamento.pode_ver_post(p.comunidade_id, p.autor_id, p.oculto)
     and (p_post is null or p.id = p_post)
     and (p_post is not null or p_comunidade is null and (p.comunidade_id is null
            or engajamento.eh_membro(p.comunidade_id)
            or p.autor_id = auth.uid())
          or p.comunidade_id = p_comunidade)
     and (p_antes is null or p.criado_em < p_antes)
   order by p.criado_em desc
   limit least(greatest(coalesce(p_limite, 20), 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- Conquistas no feed
-- ---------------------------------------------------------------------------

create or replace function engajamento.criar_post_conquista(
  p_usuario uuid, p_tipo text, p_titulo text, p_detalhe text, p_valor text, p_chave text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into engajamento.post (autor_id, tipo, conquista, chave)
  values (p_usuario, 'conquista',
          jsonb_build_object('tipo', p_tipo, 'titulo', p_titulo, 'detalhe', p_detalhe, 'valor', p_valor), p_chave)
  on conflict (autor_id, chave) where chave is not null do nothing
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function engajamento.criar_post_conquista(uuid, text, text, text, text, text) from public, anon, authenticated;

-- Conquistas que a pessoa já tem e pode mostrar (verificadas no servidor).
create or replace function engajamento.minhas_conquistas_compartilhaveis()
returns table (chave text, tipo text, titulo text, detalhe text, valor text, publicada boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_xp integer := engajamento.xp_total(u);
  v_semanas integer := engajamento.semanas_seguidas(u);
  v_total integer := engajamento.treinos_no_periodo(u, '2000-01-01', (now() at time zone 'America/Sao_Paulo')::date);
  v_marco integer;
begin
  if u is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  return query
    select 'nivel:' || (n ->> 'nome'), 'nivel', 'Cheguei ao nível ' || (n ->> 'nome'),
           v_xp || ' XP de treino e constância', n ->> 'nome',
           exists (select 1 from engajamento.post p where p.autor_id = u and p.chave = 'nivel:' || (n ->> 'nome'))
      from engajamento.config_gamificacao c, jsonb_array_elements(c.niveis) n
     where (n ->> 'xp')::int <= v_xp and (n ->> 'xp')::int > 0;
  if v_semanas >= 2 then
    return query select 'semanas:' || v_semanas, 'semanas', v_semanas || ' semanas seguidas',
      'Batendo a meta de treinos toda semana', v_semanas::text,
      exists (select 1 from engajamento.post p where p.autor_id = u and p.chave = 'semanas:' || v_semanas);
  end if;
  foreach v_marco in array array[10, 25, 50, 100, 200, 365, 500, 1000] loop
    if v_total >= v_marco then
      return query select 'treinos:' || v_marco, 'treinos', v_marco || ' treinos concluídos',
        'No Meu Shape', v_marco::text,
        exists (select 1 from engajamento.post p where p.autor_id = u and p.chave = 'treinos:' || v_marco);
    end if;
  end loop;
  return query
    select 'desafio:' || d.id, 'desafio', 'Completei o desafio ' || d.titulo,
           d.meta_treinos || ' treinos no período', d.titulo,
           exists (select 1 from engajamento.post p where p.autor_id = u and p.chave = 'desafio:' || d.id)
      from engajamento.participacao_desafio x join engajamento.desafio d on d.id = x.desafio_id
     where x.usuario_id = u and x.concluido_em is not null;
end;
$$;

create or replace function engajamento.publicar_conquista(p_chave text, p_texto text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  v_id uuid;
begin
  select * into c from engajamento.minhas_conquistas_compartilhaveis() x where x.chave = p_chave;
  if not found then
    raise exception 'Conquista não encontrada' using errcode = 'P0002';
  end if;
  v_id := engajamento.criar_post_conquista(auth.uid(), c.tipo, c.titulo, c.detalhe, c.valor, c.chave);
  if v_id is null then
    raise exception 'Você já publicou essa conquista' using errcode = '23505';
  end if;
  if p_texto is not null and length(trim(p_texto)) > 0 then
    update engajamento.post set texto = left(trim(p_texto), 1000) where id = v_id;
  end if;
  return v_id;
end;
$$;

-- Publicação automática (só com a opção ligada): novo nível e desafio concluído.
create or replace function engajamento.auto_postar_conquista()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_xp integer;
  v_antes text;
  v_agora text;
  d engajamento.desafio;
begin
  if tg_table_name = 'ledger_xp' then
    if not exists (select 1 from engajamento.config_social where usuario_id = new.usuario_id and postar_conquistas) then
      return new;
    end if;
    if new.valor <= 0 then return new; end if;
    v_xp := engajamento.xp_total(new.usuario_id);
    v_antes := engajamento.nivel(v_xp - new.valor);
    v_agora := engajamento.nivel(v_xp);
    if v_agora is distinct from v_antes then
      perform engajamento.criar_post_conquista(new.usuario_id, 'nivel', 'Cheguei ao nível ' || v_agora,
        v_xp || ' XP de treino e constância', v_agora, 'nivel:' || v_agora);
    end if;
  else
    if not exists (select 1 from engajamento.config_social where usuario_id = new.usuario_id and postar_conquistas) then
      return new;
    end if;
    select * into d from engajamento.desafio where id = new.desafio_id;
    perform engajamento.criar_post_conquista(new.usuario_id, 'desafio', 'Completei o desafio ' || d.titulo,
      d.meta_treinos || ' treinos no período', d.titulo, 'desafio:' || d.id);
  end if;
  return new;
end;
$$;
create trigger xp_auto_postar after insert on engajamento.ledger_xp
  for each row execute function engajamento.auto_postar_conquista();
create trigger desafio_auto_postar after update of concluido_em on engajamento.participacao_desafio
  for each row when (old.concluido_em is null and new.concluido_em is not null)
  execute function engajamento.auto_postar_conquista();

-- ---------------------------------------------------------------------------
-- LGPD: exclusão apaga a participação social; exportação inclui posts.
-- ---------------------------------------------------------------------------

create or replace function engajamento.limpar_social_na_exclusao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if current_setting('shape.exclusao_lgpd', true) = 'on' then
    delete from engajamento.post where autor_id = new.id;
    delete from engajamento.comentario where autor_id = new.id;
    delete from engajamento.reacao where usuario_id = new.id;
    delete from engajamento.denuncia where autor_id = new.id;
    delete from engajamento.membro_comunidade where usuario_id = new.id;
    delete from engajamento.config_social where usuario_id = new.id;
  end if;
  return new;
end;
$$;
create trigger usuario_limpar_social_na_exclusao after update on core.usuario
  for each row execute function engajamento.limpar_social_na_exclusao();

grant execute on function
  engajamento.meu_painel(), engajamento.perfis_publicos(uuid[]), engajamento.eh_membro(uuid), engajamento.modera(uuid),
  engajamento.listar_comunidades(), engajamento.entrar_comunidade(uuid), engajamento.aprovar_membro(uuid, uuid, boolean),
  engajamento.pode_ver_post(uuid, uuid, boolean), engajamento.resolver_denuncia(uuid, boolean),
  engajamento.feed(uuid, timestamptz, integer, uuid), engajamento.minhas_conquistas_compartilhaveis(),
  engajamento.publicar_conquista(text, text)
to authenticated;
revoke execute on function engajamento.auto_postar_conquista(), engajamento.limpar_social_na_exclusao(),
  engajamento.avisar_autor(), engajamento.ao_denunciar() from public, anon, authenticated;

-- Exportação com os dados da comunidade.
create or replace function core.exportar_meus_dados()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  r jsonb := '{}'::jsonb;
  item record;
  v jsonb;
begin
  if u is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  for item in select * from (values
    ('cadastro', 'select to_jsonb(t) - ''papel'' from core.usuario t where id = $1'),
    ('consentimentos', 'select jsonb_agg(to_jsonb(t) - ''ip'' - ''user_agent'' order by registrado_em) from core.consentimento t where usuario_id = $1'),
    ('vinculos_profissional', 'select jsonb_agg(jsonb_build_object(''profissional'', p.nome, ''inicio'', v.inicio, ''fim'', v.fim)) from core.vinculo_aluno_profissional v join core.usuario p on p.id = v.profissional_id where v.aluno_id = $1'),
    ('assinaturas', 'select jsonb_agg(jsonb_build_object(''plano'', p.nome, ''periodicidade'', a.periodicidade, ''status'', a.status, ''inicio'', a.inicio, ''fim'', a.fim, ''origem'', a.origem) order by a.inicio) from core.assinatura a join core.plano p on p.id = a.plano_id where a.usuario_id = $1'),
    ('pagamentos', 'select jsonb_agg(to_jsonb(g) - ''gateway_ref'' - ''assinatura_id'' order by g.criado_em) from core.pagamento g join core.assinatura a on a.id = g.assinatura_id where a.usuario_id = $1'),
    ('creditos_avaliacao', 'select jsonb_agg(to_jsonb(t)) from core.credito_avaliacao t where usuario_id = $1'),
    ('anamneses', 'select jsonb_agg(to_jsonb(t) order by enviada_em) from saude.anamnese_envio t where aluno_id = $1'),
    ('avaliacoes', 'select jsonb_agg(to_jsonb(a) || jsonb_build_object(
        ''respostas'', (select jsonb_agg(to_jsonb(x) - ''avaliacao_id'') from saude.avaliacao_resposta x where x.avaliacao_id = a.id),
        ''resultados'', (select jsonb_agg(to_jsonb(x) - ''avaliacao_id'') from saude.avaliacao_resultado x where x.avaliacao_id = a.id),
        ''alertas'', (select jsonb_agg(to_jsonb(x) - ''avaliacao_id'') from saude.alerta_seguranca x where x.avaliacao_id = a.id),
        ''interrupcoes'', (select jsonb_agg(to_jsonb(x) - ''avaliacao_id'') from saude.interrupcao_teste x where x.avaliacao_id = a.id)) order by a.criada_em)
      from saude.avaliacao a where a.aluno_id = $1'),
    ('fotos', 'select jsonb_agg(jsonb_build_object(''avaliacao_id'', avaliacao_id, ''vista'', vista, ''arquivo'', path, ''enviada_em'', enviada_em)) from saude.foto_avaliacao where aluno_id = $1'),
    ('anexos', 'select jsonb_agg(jsonb_build_object(''avaliacao_id'', avaliacao_id, ''tipo'', tipo, ''nome'', nome, ''arquivo'', path, ''enviado_em'', enviado_em)) from saude.anexo where aluno_id = $1'),
    ('liberacoes_medicas', 'select jsonb_agg(to_jsonb(t)) from saude.liberacao_medica t where aluno_id = $1'),
    ('avaliacoes_online', 'select jsonb_agg(to_jsonb(t)) from saude.avaliacao_online t where aluno_id = $1'),
    ('programas_treino', 'select jsonb_agg(to_jsonb(p) || jsonb_build_object(
        ''treinos'', (select jsonb_agg(to_jsonb(t) || jsonb_build_object(''exercicios'',
            (select jsonb_agg(to_jsonb(e) || jsonb_build_object(''exercicio'', x.nome) order by e.ordem) from saude.treino_exercicio e join treino.exercicio x on x.id = e.exercicio_id where e.treino_id = t.id)) order by t.ordem)
          from saude.treino t where t.programa_id = p.id),
        ''aerobicos'', (select jsonb_agg(to_jsonb(a) order by a.ordem) from saude.planilha_aerobica a where a.programa_id = p.id)) order by p.criado_em)
      from saude.programa_treino p where p.aluno_id = $1 and p.status <> ''rascunho'''),
    ('execucoes_treino', 'select jsonb_agg(to_jsonb(x) || jsonb_build_object(''series'', (select jsonb_agg(to_jsonb(s) - ''execucao_id'') from saude.execucao_serie s where s.execucao_id = x.id)) order by x.iniciada_em) from saude.execucao_treino x where x.aluno_id = $1'),
    ('feedbacks_treino', 'select jsonb_agg(to_jsonb(t)) from saude.feedback_treino t where aluno_id = $1'),
    ('acessos_nutricionista', 'select jsonb_agg(jsonb_build_object(''nutricionista'', n.nome, ''status'', a.status, ''concedido_em'', a.concedido_em, ''encerrado_em'', a.encerrado_em)) from saude.acesso_nutricionista a join core.usuario n on n.id = a.nutricionista_id where a.aluno_id = $1'),
    ('agenda', 'select jsonb_agg(to_jsonb(t) order by inicio) from engajamento.agenda_evento t where aluno_id = $1'),
    ('mensagens', 'select jsonb_agg(jsonb_build_object(''autor'', au.nome, ''texto'', m.texto, ''criada_em'', m.criada_em) order by m.criada_em) from engajamento.mensagem m join engajamento.conversa c on c.id = m.conversa_id join core.usuario au on au.id = m.autor_id where c.aluno_id = $1 or c.profissional_id = $1'),
    ('notificacoes', 'select jsonb_agg(to_jsonb(t) - ''chave'' order by criada_em) from engajamento.notificacao t where usuario_id = $1'),
    ('extrato_coins', 'select jsonb_agg(to_jsonb(t) - ''criado_por'' order by criado_em) from engajamento.ledger_coins t where usuario_id = $1'),
    ('extrato_xp', 'select jsonb_agg(to_jsonb(t) order by criado_em) from engajamento.ledger_xp t where usuario_id = $1'),
    ('desafios', 'select jsonb_agg(jsonb_build_object(''desafio'', d.titulo, ''inscrito_em'', p.inscrito_em, ''concluido_em'', p.concluido_em)) from engajamento.participacao_desafio p join engajamento.desafio d on d.id = p.desafio_id where p.usuario_id = $1'),
    ('indicacao', 'select jsonb_build_object(''meu_codigo'', (select codigo from engajamento.codigo_indicacao where usuario_id = $1), ''indicacoes_feitas'', (select count(*) from engajamento.indicacao where indicador_id = $1))'),
    ('comunidades', 'select jsonb_agg(jsonb_build_object(''comunidade'', c.nome, ''status'', m.status, ''entrou_em'', m.entrou_em)) from engajamento.membro_comunidade m join engajamento.comunidade c on c.id = m.comunidade_id where m.usuario_id = $1'),
    ('posts', 'select jsonb_agg(to_jsonb(t) - ''chave'' order by criado_em) from engajamento.post t where autor_id = $1'),
    ('comentarios', 'select jsonb_agg(to_jsonb(t) order by criado_em) from engajamento.comentario t where autor_id = $1'),
    ('reacoes', 'select jsonb_agg(to_jsonb(t) order by criada_em) from engajamento.reacao t where usuario_id = $1'),
    ('config_social', 'select to_jsonb(t) from engajamento.config_social t where usuario_id = $1'),
    ('cupons', 'select jsonb_agg(jsonb_build_object(''recompensa'', r.nome, ''codigo'', c.codigo, ''status'', c.status, ''criado_em'', c.criado_em, ''usado_em'', c.usado_em)) from loja.cupom c join loja.recompensa r on r.id = c.recompensa_id where c.usuario_id = $1'),
    ('acessos_aos_meus_dados_de_saude', 'select jsonb_agg(jsonb_build_object(''quem'', coalesce(a.nome, ''sistema''), ''recurso'', l.recurso, ''acao'', l.acao, ''em'', l.criado_em) order by l.criado_em) from saude.log_acesso_saude l left join core.usuario a on a.id = l.ator_id where l.titular_id = $1')
  ) as t(chave, consulta) loop
    execute item.consulta into v using u;
    r := r || jsonb_build_object(item.chave, coalesce(v, 'null'::jsonb));
  end loop;
  insert into saude.log_acesso_saude (ator_id, titular_id, recurso, acao) values (u, u, 'titular', 'exportar');
  return jsonb_build_object(
    'gerado_em', now(),
    'titular', u,
    'observacao', 'Cópia dos seus dados no Meu Shape (LGPD, art. 18). Fotos e anexos vão como nomes de arquivo; baixe-os no app ou peça a cópia pela loja.',
    'dados', r);
end;
$$;
