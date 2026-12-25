-- =============================================================================
-- Temporadas temáticas (campanhas de cerca de 3 meses, como eventos de jogo)
--   * Temporada: nome, datas, banner e vídeo de lançamento. Nasce em rascunho e
--     só aparece para os clientes depois de publicada pelo admin.
--   * Conteúdos livres (encontro, desafio, dica, parceria): título, texto, imagem,
--     data, lugar e link. A temporada é um evento e não depende de produto.
--   * Produto da temporada, opcional (ex.: camisa): tamanhos com estoque, preço, data do
--     lançamento geral e quantos dias antes abre para cada plano.
--   * Pré-save grátis (guarda o tamanho e liga o aviso) e reserva com código QR:
--     a pessoa retira e paga na loja escolhida dentro do prazo.
--   * Missões só por constância (treinos e semanas na meta) e selo da temporada.
-- =============================================================================

create table loja.temporada (
  id             uuid primary key default gen_random_uuid(),
  numero         integer not null unique check (numero > 0),
  nome           text not null check (length(trim(nome)) between 3 and 40),
  chamada        text check (length(chamada) <= 200),
  inicio         date not null,
  fim            date not null,
  status         text not null default 'rascunho' check (status in ('rascunho', 'publicada')),
  -- Artes no bucket "temporadas": banner 1080x720, capa 1080x1080, selo 512x512.
  banner_path    text,
  -- Trecho curto e sem som que toca no banner; a imagem do banner vira a capa dele.
  banner_video_path text,
  capa_path      text,
  selo_path      text,
  -- Vídeo de lançamento: arquivo no bucket "temporadas" ou link do YouTube.
  video_path     text,
  video_youtube  text check (video_youtube ~ '^[A-Za-z0-9_-]{11}$'),
  video_capa_path text,
  missao_treinos integer check (missao_treinos between 1 and 100),
  missao_semanas integer check (missao_semanas between 1 and 26),
  criada_em      timestamptz not null default now(),
  check (fim > inicio),
  check (video_path is null or video_youtube is null)
);

create table loja.conteudo_temporada (
  id           uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references loja.temporada (id) on delete cascade,
  titulo       text not null check (length(trim(titulo)) between 3 and 80),
  texto        text check (length(texto) <= 1500),
  imagem_path  text,
  quando       timestamptz,
  onde         text check (length(onde) <= 120),
  link_url     text check (link_url ~ '^https://' and length(link_url) <= 500),
  link_texto   text check (length(link_texto) <= 40),
  ordem        integer not null default 0,
  criado_em    timestamptz not null default now()
);
create index conteudo_temporada_temporada on loja.conteudo_temporada (temporada_id);

create table loja.produto_temporada (
  id                   uuid primary key default gen_random_uuid(),
  temporada_id         uuid not null references loja.temporada (id) on delete cascade,
  nome                 text not null check (length(trim(nome)) between 3 and 80),
  descricao            text check (length(descricao) <= 500),
  foto_path            text,
  preco_centavos       integer check (preco_centavos > 0),
  -- Lançamento geral. Vazio: "data em breve" e nada abre para ninguém.
  abre_geral           timestamptz,
  -- Teto de reservas antes do lançamento geral. Vazio: só o estoque limita.
  unidades_antecipadas integer check (unidades_antecipadas >= 0),
  limite_por_pessoa    integer not null default 1 check (limite_por_pessoa between 1 and 10),
  horas_reserva        integer not null default 48 check (horas_reserva between 1 and 240),
  criado_em            timestamptz not null default now()
);
create index produto_temporada_temporada on loja.produto_temporada (temporada_id);

create table loja.produto_tamanho (
  produto_id uuid not null references loja.produto_temporada (id) on delete cascade,
  tamanho    text not null check (length(trim(tamanho)) between 1 and 12),
  ordem      integer not null default 0,
  quantidade integer not null default 0 check (quantidade >= 0),
  primary key (produto_id, tamanho)
);

create table loja.acesso_antecipado (
  produto_id uuid not null references loja.produto_temporada (id) on delete cascade,
  plano_id   uuid not null references core.plano (id) on delete cascade,
  dias_antes integer not null check (dias_antes between 0 and 60),
  primary key (produto_id, plano_id)
);

create table loja.pre_save (
  produto_id uuid not null references loja.produto_temporada (id) on delete cascade,
  usuario_id uuid not null references core.usuario (id) on delete cascade,
  tamanho    text not null,
  criado_em  timestamptz not null default now(),
  avisado_em timestamptz,
  primary key (produto_id, usuario_id),
  foreign key (produto_id, tamanho) references loja.produto_tamanho (produto_id, tamanho)
);

create table loja.reserva (
  id           uuid primary key default gen_random_uuid(),
  codigo       text not null unique check (codigo ~ '^R[A-Z2-9]{9}$'),
  produto_id   uuid not null references loja.produto_temporada (id),
  usuario_id   uuid not null references core.usuario (id) on delete cascade,
  tamanho      text not null,
  loja_id      uuid not null references core.loja (id),
  status       text not null default 'ativa' check (status in ('ativa', 'retirada', 'vencida', 'cancelada')),
  antecipada   boolean not null,
  criada_em    timestamptz not null default now(),
  valida_ate   timestamptz not null,
  retirada_em  timestamptz,
  validada_por uuid references core.usuario (id),
  foreign key (produto_id, tamanho) references loja.produto_tamanho (produto_id, tamanho),
  check ((status = 'retirada') = (retirada_em is not null))
);
create index reserva_produto on loja.reserva (produto_id, tamanho);
create index reserva_usuario on loja.reserva (usuario_id, criada_em desc);

create table loja.selo_temporada (
  temporada_id   uuid not null references loja.temporada (id) on delete cascade,
  usuario_id     uuid not null references core.usuario (id) on delete cascade,
  conquistado_em timestamptz not null default now(),
  primary key (temporada_id, usuario_id)
);

alter table loja.temporada enable row level security;
alter table loja.conteudo_temporada enable row level security;
alter table loja.produto_temporada enable row level security;
alter table loja.produto_tamanho enable row level security;
alter table loja.acesso_antecipado enable row level security;
alter table loja.pre_save enable row level security;
alter table loja.reserva enable row level security;
alter table loja.selo_temporada enable row level security;

grant select, insert, update, delete on loja.temporada, loja.conteudo_temporada, loja.produto_temporada, loja.produto_tamanho, loja.acesso_antecipado to authenticated;
grant select on loja.pre_save, loja.reserva, loja.selo_temporada to authenticated;
grant all on loja.temporada, loja.conteudo_temporada, loja.produto_temporada, loja.produto_tamanho, loja.acesso_antecipado,
  loja.pre_save, loja.reserva, loja.selo_temporada to service_role;

-- Clientes leem a temporada pela função loja.ver_temporada; as tabelas são do admin.
create policy temporada_admin on loja.temporada for all to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy conteudo_temporada_admin on loja.conteudo_temporada for all to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy produto_temporada_admin on loja.produto_temporada for all to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy produto_tamanho_admin on loja.produto_tamanho for all to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy acesso_antecipado_admin on loja.acesso_antecipado for all to authenticated using (core.eh_admin()) with check (core.eh_admin());
create policy pre_save_ler on loja.pre_save for select to authenticated using (usuario_id = auth.uid() or core.eh_admin());
create policy reserva_ler on loja.reserva for select to authenticated using (usuario_id = auth.uid() or core.eh_admin());
create policy selo_ler on loja.selo_temporada for select to authenticated using (usuario_id = auth.uid() or core.eh_admin());

-- ---------------------------------------------------------------------------
-- Regras internas
-- ---------------------------------------------------------------------------

create or replace function loja.hoje()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Quando o produto abre para a pessoa, conforme o plano ativo dela.
create or replace function loja.abre_em(p_produto uuid, p_usuario uuid)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select p.abre_geral - make_interval(days => coalesce((
           select max(a.dias_antes) from loja.acesso_antecipado a
             join core.assinatura s on s.plano_id = a.plano_id
            where a.produto_id = p.id and s.usuario_id = p_usuario
              and s.status = 'ativa' and (s.fim is null or s.fim > now())), 0))
    from loja.produto_temporada p where p.id = p_produto
$$;

-- Reservas que ocupam peça: retiradas e ativas dentro do prazo.
create or replace function loja.reserva_ocupa(r loja.reserva)
returns boolean
language sql stable set search_path = ''
as $$ select r.status = 'retirada' or (r.status = 'ativa' and r.valida_ate > now()) $$;

create or replace function loja.disponivel(p_produto uuid, p_tamanho text)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(0, t.quantidade - (select count(*) from loja.reserva r
           where r.produto_id = p_produto and r.tamanho = p_tamanho and loja.reserva_ocupa(r)))::int
    from loja.produto_tamanho t where t.produto_id = p_produto and t.tamanho = p_tamanho
$$;

-- Semanas (segunda a domingo) com a meta de treinos dentro da temporada.
create or replace function loja.semanas_na_meta(p_usuario uuid, p_inicio date, p_fim date)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from generate_series(date_trunc('week', p_inicio)::date, least(p_fim, loja.hoje()), interval '7 days') s
   where engajamento.treinos_no_periodo(p_usuario, greatest(s::date, p_inicio), least(s::date + 6, p_fim))
         >= (select meta_semanal from engajamento.config_gamificacao where id = 1)
$$;

-- Entrega o selo a quem completou todas as missões da temporada em curso.
create or replace function loja.verificar_selo(p_usuario uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t loja.temporada;
begin
  if (select papel from core.usuario where id = p_usuario) is distinct from 'cliente' then
    return;
  end if;
  for t in select * from loja.temporada x
            where x.status = 'publicada' and loja.hoje() between x.inicio and x.fim + 3
              and (x.missao_treinos is not null or x.missao_semanas is not null)
              and not exists (select 1 from loja.selo_temporada s where s.temporada_id = x.id and s.usuario_id = p_usuario) loop
    if (t.missao_treinos is null or engajamento.treinos_no_periodo(p_usuario, t.inicio, t.fim) >= t.missao_treinos)
       and (t.missao_semanas is null or loja.semanas_na_meta(p_usuario, t.inicio, t.fim) >= t.missao_semanas) then
      insert into loja.selo_temporada (temporada_id, usuario_id) values (t.id, p_usuario) on conflict do nothing;
      perform engajamento.notificar(p_usuario, 'treino', 'Você ganhou o selo ' || t.nome, 'Todas as missões da temporada completas.',
        '/app/perfil', 'selo_temporada:' || t.id || ':' || p_usuario);
    end if;
  end loop;
end;
$$;

create or replace function loja.selo_ao_treinar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform loja.verificar_selo(new.aluno_id);
  return new;
end;
$$;
create trigger temporada_ao_concluir after update of concluida_em on saude.execucao_treino
  for each row when (old.concluida_em is null and new.concluida_em is not null)
  execute function loja.selo_ao_treinar();

-- ---------------------------------------------------------------------------
-- O que a pessoa vê
-- ---------------------------------------------------------------------------

-- Temporada em curso (ou a próxima publicada). Com p_temporada, a temporada
-- pedida; rascunho só para o admin (prévia).
create or replace function loja.ver_temporada(p_temporada uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  t loja.temporada;
begin
  if u is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if p_temporada is not null then
    select * into t from loja.temporada where id = p_temporada and (status = 'publicada' or core.eh_admin());
  else
    select * into t from loja.temporada where status = 'publicada' and fim >= loja.hoje() order by inicio limit 1;
  end if;
  if t.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'chamada', t.chamada, 'inicio', t.inicio, 'fim', t.fim,
    'status', t.status, 'hoje', loja.hoje(), 'banner_path', t.banner_path, 'banner_video_path', t.banner_video_path, 'capa_path', t.capa_path,
    'selo_path', t.selo_path, 'video_path', t.video_path, 'video_youtube', t.video_youtube, 'video_capa_path', t.video_capa_path,
    'missoes', jsonb_build_object(
      'treinos_meta', t.missao_treinos, 'treinos', engajamento.treinos_no_periodo(u, t.inicio, t.fim),
      'semanas_meta', t.missao_semanas, 'semanas', loja.semanas_na_meta(u, t.inicio, t.fim)),
    'selo_em', (select conquistado_em from loja.selo_temporada where temporada_id = t.id and usuario_id = u),
    'conteudos', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'texto', c.texto, 'imagem_path', c.imagem_path,
               'quando', c.quando, 'onde', c.onde, 'link_url', c.link_url, 'link_texto', c.link_texto) order by c.ordem, c.criado_em)
        from loja.conteudo_temporada c where c.temporada_id = t.id), '[]'::jsonb),
    'produtos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'foto_path', p.foto_path, 'preco_centavos', p.preco_centavos,
        'abre_geral', p.abre_geral, 'abre_para_mim', loja.abre_em(p.id, u),
        'aberto', coalesce(loja.abre_em(p.id, u) <= now(), false),
        'horas_reserva', p.horas_reserva,
        'acessos', coalesce((select jsonb_agg(jsonb_build_object('plano', pl.nome, 'dias_antes', a.dias_antes,
                      'abre', p.abre_geral - make_interval(days => a.dias_antes),
                      'meu', exists (select 1 from core.assinatura s where s.usuario_id = u and s.plano_id = pl.id
                                      and s.status = 'ativa' and (s.fim is null or s.fim > now()))) order by a.dias_antes desc)
                    from loja.acesso_antecipado a join core.plano pl on pl.id = a.plano_id
                   where a.produto_id = p.id and pl.ativo and a.dias_antes > 0), '[]'::jsonb),
        'tamanhos', coalesce((select jsonb_agg(jsonb_build_object('tamanho', z.tamanho, 'tem', loja.disponivel(p.id, z.tamanho) > 0)
                                order by z.ordem, z.tamanho)
                    from loja.produto_tamanho z where z.produto_id = p.id), '[]'::jsonb),
        'pre_save', (select tamanho from loja.pre_save where produto_id = p.id and usuario_id = u),
        'retiradas', (select count(*) from loja.reserva r where r.produto_id = p.id and r.usuario_id = u and r.status = 'retirada'),
        'pode_reservar_mais', (select count(*) from loja.reserva r where r.produto_id = p.id and r.usuario_id = u
                                 and loja.reserva_ocupa(r)) < p.limite_por_pessoa,
        'reservas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'codigo', r.codigo, 'tamanho', r.tamanho,
                      'valida_ate', r.valida_ate, 'loja', l.nome) order by r.criada_em)
                    from loja.reserva r join core.loja l on l.id = r.loja_id
                   where r.produto_id = p.id and r.usuario_id = u and r.status = 'ativa' and r.valida_ate > now()), '[]'::jsonb)
      ) order by p.criado_em) from loja.produto_temporada p where p.temporada_id = t.id), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Pré-save e reserva
-- ---------------------------------------------------------------------------

create or replace function loja.exigir_produto_no_ar(p_produto uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if core.papel_atual() is distinct from 'cliente' then
    raise exception 'Só clientes podem reservar' using errcode = '42501';
  end if;
  if not exists (select 1 from loja.produto_temporada p join loja.temporada t on t.id = p.temporada_id
                  where p.id = p_produto and t.status = 'publicada' and t.fim >= loja.hoje()) then
    raise exception 'Produto indisponível' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function loja.fazer_pre_save(p_produto uuid, p_tamanho text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform loja.exigir_produto_no_ar(p_produto);
  if not exists (select 1 from loja.produto_tamanho where produto_id = p_produto and tamanho = p_tamanho) then
    raise exception 'Escolha um tamanho' using errcode = '22023';
  end if;
  insert into loja.pre_save (produto_id, usuario_id, tamanho) values (p_produto, auth.uid(), p_tamanho)
  on conflict (produto_id, usuario_id) do update set tamanho = excluded.tamanho;
end;
$$;

create or replace function loja.cancelar_pre_save(p_produto uuid)
returns void
language sql security definer set search_path = ''
as $$ delete from loja.pre_save where produto_id = p_produto and usuario_id = auth.uid() $$;

create or replace function loja.reservar(p_produto uuid, p_tamanho text, p_loja uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  p loja.produto_temporada;
  v_codigo text;
  v_antecipada boolean;
begin
  perform loja.exigir_produto_no_ar(p_produto);
  -- Trava o produto: duas pessoas não levam a mesma última peça.
  select * into p from loja.produto_temporada where id = p_produto for update;
  if p.abre_geral is null or p.preco_centavos is null or loja.abre_em(p.id, auth.uid()) > now() then
    raise exception 'Ainda não abriu para o seu plano' using errcode = 'P0001', hint = 'NAO_ABRIU';
  end if;
  if not exists (select 1 from core.loja where id = p_loja and ativa) then
    raise exception 'Escolha a loja da retirada' using errcode = '22023';
  end if;
  if (select count(*) from loja.reserva r where r.produto_id = p.id and r.usuario_id = auth.uid() and loja.reserva_ocupa(r)) >= p.limite_por_pessoa then
    raise exception 'Você já reservou o limite por pessoa' using errcode = 'P0001';
  end if;
  if coalesce(loja.disponivel(p.id, p_tamanho), 0) <= 0 then
    raise exception 'Esse tamanho esgotou' using errcode = 'P0001';
  end if;
  v_antecipada := now() < p.abre_geral;
  if v_antecipada and p.unidades_antecipadas is not null
     and (select count(*) from loja.reserva r where r.produto_id = p.id and r.antecipada and loja.reserva_ocupa(r)) >= p.unidades_antecipadas then
    raise exception 'As unidades do acesso antecipado acabaram. As demais abrem no lançamento geral.' using errcode = 'P0001';
  end if;
  loop
    v_codigo := 'R' || engajamento.codigo_aleatorio(9);
    begin
      insert into loja.reserva (codigo, produto_id, usuario_id, tamanho, loja_id, antecipada, valida_ate)
      values (v_codigo, p.id, auth.uid(), p_tamanho, p_loja, v_antecipada, now() + make_interval(hours => p.horas_reserva));
      exit;
    exception when unique_violation then
      -- outro código
    end;
  end loop;
  -- Quem já reservou não precisa mais do aviso de abertura.
  update loja.pre_save set avisado_em = coalesce(avisado_em, now()) where produto_id = p.id and usuario_id = auth.uid();
  return v_codigo;
end;
$$;

create or replace function loja.cancelar_reserva(p_reserva uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update loja.reserva set status = 'cancelada' where id = p_reserva and usuario_id = auth.uid() and status = 'ativa';
  if not found then
    raise exception 'Reserva não encontrada ou já encerrada' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Caixa
-- ---------------------------------------------------------------------------

create or replace function loja.consultar_reserva(p_codigo text, p_loja uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r loja.reserva;
  p loja.produto_temporada;
  pl record;
begin
  perform loja.exigir_atendente(p_loja);
  select * into r from loja.reserva where codigo = upper(trim(p_codigo));
  if not found then
    return jsonb_build_object('encontrado', false);
  end if;
  select * into p from loja.produto_temporada where id = r.produto_id;
  select x.nome as plano_nome, x.desconto_membro_pct into pl
    from core.assinatura a join core.plano x on x.id = a.plano_id
   where a.usuario_id = r.usuario_id and a.status = 'ativa' and (a.fim is null or a.fim > now()) limit 1;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'consultar_codigo_loja', 'usuario', r.usuario_id, jsonb_build_object('loja', p_loja));
  return jsonb_build_object('encontrado', true, 'tipo', 'reserva', 'codigo', r.codigo,
    'cliente', split_part((select nome from core.usuario where id = r.usuario_id), ' ', 1),
    'assinatura_ativa', pl.plano_nome is not null, 'plano', pl.plano_nome, 'desconto_pct', coalesce(pl.desconto_membro_pct, 0),
    'produto', p.nome, 'tamanho', r.tamanho, 'preco_centavos', p.preco_centavos,
    'status', case when r.status = 'ativa' and r.valida_ate <= now() then 'vencida' else r.status end,
    'valido_ate', r.valida_ate, 'usado_em', r.retirada_em, 'loja_valida', r.loja_id = p_loja,
    'loja', (select nome from core.loja where id = r.loja_id));
end;
$$;

create or replace function loja.entregar_reserva(p_codigo text, p_loja uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r loja.reserva;
begin
  perform loja.exigir_atendente(p_loja);
  select * into r from loja.reserva where codigo = upper(trim(p_codigo)) for update;
  if not found then
    raise exception 'Reserva não encontrada' using errcode = 'P0002';
  end if;
  if r.status <> 'ativa' then
    raise exception 'Reserva já %', r.status using errcode = 'P0001';
  end if;
  if r.valida_ate <= now() then
    raise exception 'Reserva vencida' using errcode = 'P0001';
  end if;
  if r.loja_id <> p_loja then
    raise exception 'Esta reserva é para outra loja' using errcode = 'P0001';
  end if;
  update loja.reserva set status = 'retirada', retirada_em = now(), validada_por = auth.uid() where id = r.id;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'entregar_reserva', 'reserva', r.id, jsonb_build_object('loja', p_loja));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

create or replace function loja.publicar_temporada(p_temporada uuid, p_publicar boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  update loja.temporada set status = case when p_publicar then 'publicada' else 'rascunho' end where id = p_temporada;
  if not found then
    raise exception 'Temporada não encontrada' using errcode = 'P0002';
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), case when p_publicar then 'publicar_temporada' else 'despublicar_temporada' end, 'temporada', p_temporada, '{}'::jsonb);
end;
$$;

-- Pré-saves e reservas por tamanho e por plano. Só contagens.
create or replace function loja.resumo_produto_temporada(p_produto uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pre_saves', (select count(*) from loja.pre_save where produto_id = p_produto),
    'reservas_ativas', (select count(*) from loja.reserva where produto_id = p_produto and status = 'ativa' and valida_ate > now()),
    'retiradas', (select count(*) from loja.reserva where produto_id = p_produto and status = 'retirada'),
    'vencidas', (select count(*) from loja.reserva where produto_id = p_produto
                  and (status = 'vencida' or (status = 'ativa' and valida_ate <= now()))),
    'por_tamanho', coalesce((select jsonb_agg(jsonb_build_object('tamanho', z.tamanho, 'quantidade', z.quantidade,
        'pre_saves', (select count(*) from loja.pre_save s where s.produto_id = z.produto_id and s.tamanho = z.tamanho),
        'disponivel', loja.disponivel(z.produto_id, z.tamanho)) order by z.ordem, z.tamanho)
      from loja.produto_tamanho z where z.produto_id = p_produto), '[]'::jsonb),
    'por_plano', coalesce((select jsonb_agg(jsonb_build_object('plano', x.plano, 'pre_saves', x.n) order by x.n desc) from (
        select coalesce(pl.nome, 'Sem plano ativo') as plano, count(*) as n
          from loja.pre_save s
          left join core.assinatura a on a.usuario_id = s.usuario_id and a.status = 'ativa' and (a.fim is null or a.fim > now())
          left join core.plano pl on pl.id = a.plano_id
         where s.produto_id = p_produto group by 1) x), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Avisos e prazos (tarefa a cada 10 minutos)
-- ---------------------------------------------------------------------------

create or replace function loja.processar_temporadas()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  for x in select s.produto_id, s.usuario_id, p.nome, p.temporada_id
             from loja.pre_save s join loja.produto_temporada p on p.id = s.produto_id
             join loja.temporada t on t.id = p.temporada_id
            where s.avisado_em is null and t.status = 'publicada' and t.fim >= loja.hoje()
              and p.preco_centavos is not null and loja.abre_em(p.id, s.usuario_id) <= now()
            for update of s skip locked loop
    update loja.pre_save set avisado_em = now() where produto_id = x.produto_id and usuario_id = x.usuario_id;
    perform engajamento.notificar(x.usuario_id, 'lembrete', x.nome || ' abriu para você',
      'Reserve no app e retire na loja.', '/app/temporada/produto/' || x.produto_id || '?t=' || x.temporada_id,
      'temporada_abriu:' || x.produto_id || ':' || x.usuario_id);
    n := n + 1;
  end loop;
  for x in select r.id, r.usuario_id, r.produto_id, p.nome, p.temporada_id from loja.reserva r join loja.produto_temporada p on p.id = r.produto_id
            where r.status = 'ativa' and r.valida_ate > now() and r.valida_ate <= now() + interval '12 hours'
              and r.criada_em < now() - interval '2 hours' loop
    perform engajamento.notificar(x.usuario_id, 'lembrete', 'Sua reserva vence em breve', x.nome || ': retire na loja antes do prazo.',
      '/app/temporada/produto/' || x.produto_id || '?t=' || x.temporada_id, 'reserva_vence:' || x.id);
  end loop;
  update loja.reserva set status = 'vencida' where status = 'ativa' and valida_ate <= now();
  return n;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('shape-temporadas', '*/10 * * * *', 'select loja.processar_temporadas()');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Selo entre as conquistas que a pessoa pode mostrar (feed e Stories)
-- ---------------------------------------------------------------------------

alter function engajamento.minhas_conquistas_compartilhaveis() rename to conquistas_de_constancia;
revoke execute on function engajamento.conquistas_de_constancia() from public, anon, authenticated;

create or replace function engajamento.minhas_conquistas_compartilhaveis()
returns table (chave text, tipo text, titulo text, detalhe text, valor text, publicada boolean)
language sql stable security definer set search_path = ''
as $$
  select * from engajamento.conquistas_de_constancia()
  union all
  select 'temporada:' || t.id, 'temporada', 'Selo da temporada ' || t.nome, 'Todas as missões completas', t.nome,
         exists (select 1 from engajamento.post p where p.autor_id = auth.uid() and p.chave = 'temporada:' || t.id)
    from loja.selo_temporada s join loja.temporada t on t.id = s.temporada_id
   where s.usuario_id = auth.uid()
$$;
revoke execute on function engajamento.minhas_conquistas_compartilhaveis() from public, anon;
grant execute on function engajamento.minhas_conquistas_compartilhaveis() to authenticated;

-- ---------------------------------------------------------------------------
-- LGPD: exclusão apaga e exportação inclui pré-saves, reservas e selos
-- ---------------------------------------------------------------------------

create or replace function loja.limpar_temporada_na_exclusao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if current_setting('shape.exclusao_lgpd', true) = 'on' then
    delete from loja.pre_save where usuario_id = new.id;
    delete from loja.reserva where usuario_id = new.id;
    delete from loja.selo_temporada where usuario_id = new.id;
  end if;
  return new;
end;
$$;
create trigger usuario_limpar_temporada_na_exclusao after update on core.usuario
  for each row execute function loja.limpar_temporada_na_exclusao();

alter function core.exportar_meus_dados() rename to exportar_dados_base;
revoke execute on function core.exportar_dados_base() from public, anon, authenticated;

create or replace function core.exportar_meus_dados()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  r jsonb := core.exportar_dados_base();
begin
  return jsonb_set(r, '{dados,temporadas}', jsonb_build_object(
    'pre_saves', (select jsonb_agg(jsonb_build_object('produto', p.nome, 'tamanho', s.tamanho, 'criado_em', s.criado_em))
                    from loja.pre_save s join loja.produto_temporada p on p.id = s.produto_id where s.usuario_id = u),
    'reservas', (select jsonb_agg(jsonb_build_object('produto', p.nome, 'tamanho', s.tamanho, 'status', s.status,
                      'criada_em', s.criada_em, 'retirada_em', s.retirada_em))
                    from loja.reserva s join loja.produto_temporada p on p.id = s.produto_id where s.usuario_id = u),
    'selos', (select jsonb_agg(jsonb_build_object('temporada', t.nome, 'conquistado_em', s.conquistado_em))
                    from loja.selo_temporada s join loja.temporada t on t.id = s.temporada_id where s.usuario_id = u)));
end;
$$;
revoke execute on function core.exportar_meus_dados() from public, anon;
grant execute on function core.exportar_meus_dados() to authenticated;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema loja from public, anon;
revoke execute on function loja.abre_em(uuid, uuid), loja.disponivel(uuid, text), loja.reserva_ocupa(loja.reserva),
  loja.semanas_na_meta(uuid, date, date), loja.verificar_selo(uuid), loja.selo_ao_treinar(),
  loja.exigir_produto_no_ar(uuid), loja.processar_temporadas(), loja.limpar_temporada_na_exclusao()
from authenticated;
grant execute on function
  loja.ver_temporada(uuid), loja.fazer_pre_save(uuid, text), loja.cancelar_pre_save(uuid),
  loja.reservar(uuid, text, uuid), loja.cancelar_reserva(uuid),
  loja.consultar_reserva(text, uuid), loja.entregar_reserva(text, uuid),
  loja.publicar_temporada(uuid, boolean), loja.resumo_produto_temporada(uuid)
to authenticated;
grant execute on function loja.processar_temporadas() to service_role;

-- ---------------------------------------------------------------------------
-- Arquivos: banner, foto e vídeo (até 50 MB) num bucket público; só o admin envia.
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets não existe; bucket de temporadas não criado';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('temporadas', 'temporadas', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'])
  on conflict (id) do update
    set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute $p$
    create policy temporadas_enviar on storage.objects for insert to authenticated
    with check (bucket_id = 'temporadas' and core.eh_admin())
  $p$;
  execute $p$
    create policy temporadas_apagar on storage.objects for delete to authenticated
    using (bucket_id = 'temporadas' and core.eh_admin())
  $p$;
end $$;

-- ---------------------------------------------------------------------------
-- Temporada 1, em rascunho: falta foto, preço, data do lançamento e quantidades.
-- ---------------------------------------------------------------------------

do $$
declare
  t uuid;
  p uuid;
begin
  insert into loja.temporada (numero, nome, inicio, fim, missao_treinos, missao_semanas)
  values (1, 'Em Movimento', '2027-01-01', '2027-03-31', 36, 10) returning id into t;
  insert into loja.produto_temporada (temporada_id, nome, descricao)
  values (t, 'Camisa Em Movimento', 'A peça exclusiva da temporada.') returning id into p;
  insert into loja.produto_tamanho (produto_id, tamanho, ordem)
  select p, x.tam, x.i from unnest(array['PP', 'P', 'M', 'G', 'GG']) with ordinality as x(tam, i);
  insert into loja.acesso_antecipado (produto_id, plano_id, dias_antes)
  select p, id, case codigo when 'performance' then 7 when 'evolucao' then 4 end from core.plano where codigo in ('performance', 'evolucao');
end $$;
