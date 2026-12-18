-- Meu Shape: primeiras mudanças do plano dos 9 diferenciais (dezembro de 2026).
--
--   M1. Loja de referência: cada pessoa tem uma loja Shape de referência, base
--       do ranking, dos eventos e dos desafios coletivos que vêm depois.
--   M2. Avaliação física viva: metas do ciclo ligadas a indicadores medidos,
--       treino ligado à avaliação que o originou, aviso para revisar o treino
--       quando sai uma nova avaliação, e só a avaliação presencial conta para
--       o ciclo e para os pontos (a online fica para o meio do ciclo).
--   Pontos: treino concluído passa de 10 para 8 coins (decisão de 18/12), para
--       que missões, eventos e reavaliações caibam no teto de 300 por mês.
--
-- Regras mantidas: metas nunca geram pontos; nenhum valor medido é olhado
-- pela gamificação; dados de saúde só passam por funções que checam vínculo e
-- registram o acesso.

-- ---------------------------------------------------------------------------
-- Pontos: treino concluído vale 8 coins (só se o admin não tiver mudado o valor)
-- ---------------------------------------------------------------------------

update engajamento.regra_pontos set coins = 8
 where evento = 'treino_concluido' and coins = 10;

-- ---------------------------------------------------------------------------
-- M1. Loja de referência
-- ---------------------------------------------------------------------------

alter table core.usuario
  add column loja_referencia_id  uuid references core.loja (id),
  add column loja_referencia_em  timestamptz,
  add column loja_referencia_por uuid references core.usuario (id);

comment on column core.usuario.loja_referencia_id is
  'Loja Shape de referência da pessoa (onde se avalia). Base de ranking, eventos e desafios locais.';

-- A pessoa escolhe a própria loja (troca no máximo 1 vez a cada 30 dias, para
-- ninguém trocar de loja só para subir em ranking). O profissional que atende
-- o aluno registra a loja quando ela ainda não existe; o admin pode corrigir.
create or replace function core.definir_loja_referencia(p_loja uuid, p_usuario uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_alvo uuid := coalesce(p_usuario, auth.uid());
  u core.usuario;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if not exists (select 1 from core.loja where id = p_loja and ativa) then
    raise exception 'Loja não encontrada ou inativa' using errcode = 'P0002';
  end if;
  select * into u from core.usuario where id = v_alvo;
  if not found then
    raise exception 'Usuário não encontrado' using errcode = 'P0002';
  end if;
  if u.loja_referencia_id = p_loja then
    return;
  end if;

  if v_alvo <> auth.uid() then
    if not (core.eh_admin() or core.eh_profissional_do_aluno(v_alvo)) then
      raise exception 'Sem permissão para definir a loja desta pessoa' using errcode = '42501';
    end if;
    if u.loja_referencia_id is not null and not core.eh_admin() then
      raise exception 'O aluno já tem loja de referência; a troca é feita por ele no perfil' using errcode = 'P0001';
    end if;
    if core.eh_admin() then
      insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
      values (auth.uid(), 'definir_loja_referencia', 'usuario', v_alvo,
              jsonb_build_object('de', u.loja_referencia_id, 'para', p_loja));
    end if;
  elsif u.loja_referencia_id is not null and u.loja_referencia_por = v_alvo
        and u.loja_referencia_em > now() - interval '30 days' then
    raise exception 'Você pode trocar de loja uma vez a cada 30 dias. Próxima troca a partir de %.',
      to_char((u.loja_referencia_em + interval '30 days') at time zone 'America/Sao_Paulo', 'DD/MM')
      using errcode = 'P0001';
  end if;

  update core.usuario
     set loja_referencia_id = p_loja, loja_referencia_em = now(), loja_referencia_por = auth.uid()
   where id = v_alvo;
end;
$$;
revoke execute on function core.definir_loja_referencia(uuid, uuid) from public, anon;
grant execute on function core.definir_loja_referencia(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- M2. Ciclo da avaliação: só a avaliação presencial (ou ficha personalizada
-- aplicada pelo profissional) abre um ciclo. A online fica para o meio dele.
-- ---------------------------------------------------------------------------

create or replace function saude.avaliacao_do_ciclo(p_aluno uuid)
returns saude.avaliacao
language sql stable security definer set search_path = ''
as $$
  select a.* from saude.avaliacao a
   where a.aluno_id = p_aluno and a.status = 'assinada' and a.origem <> 'online'
   order by a.assinada_em desc limit 1
$$;
revoke execute on function saude.avaliacao_do_ciclo(uuid) from public, anon, authenticated;

-- Próxima reavaliação: avaliação do ciclo + intervalo definido nela.
create or replace function saude.proxima_reavaliacao(p_aluno uuid default null)
returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
  a saude.avaliacao;
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  a := saude.avaliacao_do_ciclo(v_aluno);
  if a.id is null then
    return null;
  end if;
  return (a.assinada_em at time zone 'America/Sao_Paulo')::date + a.intervalo_reavaliacao_dias;
end;
$$;

create or replace function engajamento.reavaliacoes_previstas(p_profissional uuid default null, p_aluno uuid default null)
returns table (aluno_id uuid, profissional_id uuid, data date)
language sql stable security definer set search_path = ''
as $$
  select distinct on (a.aluno_id) a.aluno_id, vp.profissional_id,
         (a.assinada_em at time zone 'America/Sao_Paulo')::date + a.intervalo_reavaliacao_dias
    from saude.avaliacao a
    join core.vinculo_aluno_profissional vp on vp.aluno_id = a.aluno_id and vp.fim is null
   where a.status = 'assinada' and a.origem <> 'online'
     and (p_profissional is null or vp.profissional_id = p_profissional)
     and (p_aluno is null or a.aluno_id = p_aluno)
   order by a.aluno_id, a.assinada_em desc
$$;
revoke execute on function engajamento.reavaliacoes_previstas(uuid, uuid) from public, anon, authenticated;

-- Pontos: a avaliação inicial e a reavaliação no prazo valem só quando
-- presenciais. Correções (nova versão) não pontuam. Nenhum valor é olhado.
create or replace function engajamento.pontuar_avaliacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ant record;
begin
  if new.versao_anterior_id is not null or new.origem = 'online' then
    return new;
  end if;
  select a.assinada_em, a.intervalo_reavaliacao_dias into ant
    from saude.avaliacao a
   where a.aluno_id = new.aluno_id and a.id <> new.id and a.status in ('assinada', 'substituida')
     and a.origem <> 'online' and a.assinada_em < new.assinada_em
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

-- Lembrete da reavaliação: 15 dias antes, com a loja de referência, para o
-- aluno marcar a reavaliação presencial.
create or replace function engajamento.gerar_lembretes()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  e record;
  v_loja text;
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
            where data between current_date and current_date + 15 loop
    select l.nome into v_loja
      from core.usuario u join core.loja l on l.id = u.loja_referencia_id
     where u.id = e.aluno_id;
    perform engajamento.notificar(e.aluno_id, 'lembrete', 'Sua reavaliação está prevista para '
      || to_char(e.data, 'DD/MM'),
      case when v_loja is not null then 'Marque o horário na loja ' || v_loja || ' com o seu profissional.'
           else 'Combine o horário na loja com o seu profissional.' end,
      '/app/agenda', 'reavaliacao:' || e.aluno_id || ':' || e.data);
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
-- M2. Metas do ciclo (definidas pelo profissional; nunca pontuam)
-- ---------------------------------------------------------------------------

create table saude.meta_ciclo (
  id             uuid primary key default gen_random_uuid(),
  avaliacao_id   uuid not null references saude.avaliacao (id) on delete cascade,
  aluno_id       uuid not null references core.usuario (id) on delete cascade,
  ordem          smallint not null check (ordem between 1 and 3),
  -- Código do indicador como na comparação de avaliações (ex.: massa,
  -- cintura, percentual_gordura:pollock7). Rótulo e unidade ficam copiados.
  indicador      text not null check (indicador ~ '^[a-z0-9_:]{1,80}$'),
  rotulo         text not null check (length(trim(rotulo)) between 2 and 80),
  unidade        text not null default '' check (length(unidade) <= 10),
  valor_inicial  numeric(10, 3),
  valor_alvo     numeric(10, 3) not null,
  prazo          date not null,
  definida_por   uuid not null references core.usuario (id),
  definida_em    timestamptz not null default now(),
  unique (avaliacao_id, ordem)
);
create index meta_ciclo_aluno on saude.meta_ciclo (aluno_id);
alter table saude.meta_ciclo enable row level security;
grant all on saude.meta_ciclo to service_role;
-- Sem acesso direto: leitura e escrita só pelas funções abaixo (com log).

-- Substitui as metas do ciclo atual (até 3). Lista vazia apaga as metas.
-- p_metas: [{indicador, rotulo, unidade, valor_inicial, valor_alvo, prazo}]
create or replace function saude.definir_metas(p_avaliacao uuid, p_metas jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a saude.avaliacao;
  ciclo saude.avaliacao;
  m jsonb;
  i integer := 0;
  v_prazo date;
begin
  select * into a from saude.avaliacao where id = p_avaliacao;
  if not found then
    raise exception 'Avaliação não encontrada' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(a.aluno_id);
  ciclo := saude.avaliacao_do_ciclo(a.aluno_id);
  if ciclo.id is distinct from a.id then
    raise exception 'Metas só na avaliação presencial mais recente do aluno' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_metas) <> 'array' or jsonb_array_length(p_metas) > 3 then
    raise exception 'Informe até 3 metas' using errcode = '22023';
  end if;

  delete from saude.meta_ciclo where avaliacao_id = p_avaliacao;
  for m in select * from jsonb_array_elements(p_metas) loop
    i := i + 1;
    v_prazo := (m ->> 'prazo')::date;
    if v_prazo is null or v_prazo <= current_date or v_prazo > current_date + 365 then
      raise exception 'Prazo da meta % deve ficar entre amanhã e 12 meses', i using errcode = '22023';
    end if;
    if nullif(m ->> 'valor_alvo', '') is null then
      raise exception 'Informe o valor-alvo da meta %', i using errcode = '22023';
    end if;
    insert into saude.meta_ciclo (avaliacao_id, aluno_id, ordem, indicador, rotulo, unidade,
                                  valor_inicial, valor_alvo, prazo, definida_por)
    values (p_avaliacao, a.aluno_id, i, m ->> 'indicador', trim(m ->> 'rotulo'), coalesce(m ->> 'unidade', ''),
            nullif(m ->> 'valor_inicial', '')::numeric, (m ->> 'valor_alvo')::numeric, v_prazo, auth.uid());
  end loop;
  perform saude.registrar_acesso(a.aluno_id, 'metas', p_avaliacao, 'alterar');
  if i > 0 then
    perform engajamento.notificar(a.aluno_id, 'avaliacao', 'Seu profissional definiu as metas do ciclo',
      null, '/app/avaliacoes', 'metas:' || p_avaliacao);
  end if;
end;
$$;
revoke execute on function saude.definir_metas(uuid, jsonb) from public, anon;
grant execute on function saude.definir_metas(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- M2. Treino ligado à avaliação que o originou
-- ---------------------------------------------------------------------------

alter table saude.programa_treino add column avaliacao_id uuid references saude.avaliacao (id);
comment on column saude.programa_treino.avaliacao_id is
  'Avaliação assinada mais recente quando o programa foi criado ou publicado.';

create or replace function saude.ligar_programa_avaliacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (old.status = 'rascunho' and new.status = 'publicado') then
    select a.id into new.avaliacao_id
      from saude.avaliacao a
     where a.aluno_id = new.aluno_id and a.status = 'assinada'
     order by a.assinada_em desc limit 1;
  end if;
  return new;
end;
$$;
create trigger ligar_programa_avaliacao before insert or update of status on saude.programa_treino
  for each row execute function saude.ligar_programa_avaliacao();

-- Os programas que já existem ficam ligados à avaliação assinada mais recente
-- antes da publicação (ou da criação, para rascunhos).
alter table saude.programa_treino disable trigger travar_programa;
update saude.programa_treino p
   set avaliacao_id = (
     select a.id from saude.avaliacao a
      where a.aluno_id = p.aluno_id and a.status in ('assinada', 'substituida')
        and a.assinada_em <= coalesce(p.publicado_em, p.criado_em)
      order by a.assinada_em desc limit 1)
 where p.avaliacao_id is null;
alter table saude.programa_treino enable trigger travar_programa;

-- Avaliação nova (não correção) de quem já tem treino publicado: avisa o
-- profissional principal para revisar o treino.
create or replace function saude.avisar_revisao_treino()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_prof uuid;
begin
  if new.versao_anterior_id is not null then
    return new;
  end if;
  select v.profissional_id into v_prof
    from core.vinculo_aluno_profissional v
   where v.aluno_id = new.aluno_id and v.fim is null;
  if v_prof is not null and exists (
       select 1 from saude.programa_treino p where p.aluno_id = new.aluno_id and p.status = 'publicado') then
    perform engajamento.notificar(v_prof, 'avaliacao',
      'Nova avaliação de ' || split_part((select nome from core.usuario where id = new.aluno_id), ' ', 1)
        || ': revise o treino',
      'O treino atual foi montado com a avaliação anterior.', '/pro/alunos/' || new.aluno_id,
      'revisar_treino:' || new.id);
  end if;
  return new;
end;
$$;
create trigger avisar_revisao_treino after update of status on saude.avaliacao
  for each row when (old.status = 'rascunho' and new.status = 'assinada')
  execute function saude.avisar_revisao_treino();

-- Alunos do profissional (vínculo principal) cujo treino publicado é anterior
-- à avaliação assinada mais recente.
create or replace function saude.treinos_para_revisar()
returns table (aluno_id uuid, aluno_nome text, avaliacao_em timestamptz, programa_id uuid, programa_nome text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.eh_educador_fisico() then
    return;
  end if;
  return query
  select v.aluno_id, u.nome, ult.assinada_em, p.id, p.nome
    from core.vinculo_aluno_profissional v
    join core.usuario u on u.id = v.aluno_id
    join lateral (
      select a.id, a.assinada_em from saude.avaliacao a
       where a.aluno_id = v.aluno_id and a.status = 'assinada'
       order by a.assinada_em desc limit 1) ult on true
    join lateral (
      select pt.id, pt.nome, pt.avaliacao_id, pt.publicado_em from saude.programa_treino pt
       where pt.aluno_id = v.aluno_id and pt.status = 'publicado'
       order by pt.publicado_em desc limit 1) p on true
   where v.profissional_id = auth.uid() and v.fim is null
     and p.avaliacao_id is distinct from ult.id
     and ult.assinada_em > p.publicado_em
   order by ult.assinada_em;
end;
$$;
revoke execute on function saude.treinos_para_revisar() from public, anon;
grant execute on function saude.treinos_para_revisar() to authenticated;

-- ---------------------------------------------------------------------------
-- M2. Ciclo atual: avaliação de partida, metas, treinos desde então, treino
-- ligado e próxima reavaliação. O aluno lê o seu; o profissional, o do aluno.
-- ---------------------------------------------------------------------------

create or replace function saude.ciclo_atual(p_aluno uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
  a saude.avaliacao;
  v_inicio date;
  v_programa jsonb;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  a := saude.avaliacao_do_ciclo(v_aluno);
  if a.id is null then
    return null;
  end if;
  if v_aluno <> auth.uid() then
    perform saude.registrar_acesso(v_aluno, 'metas', a.id, 'ler');
  end if;
  v_inicio := (coalesce(a.realizada_em, a.assinada_em) at time zone 'America/Sao_Paulo')::date;
  select jsonb_build_object('id', p.id, 'nome', p.nome, 'publicado_em', p.publicado_em,
                            'da_avaliacao', p.avaliacao_id is not distinct from a.id)
    into v_programa
    from saude.programa_treino p
   where p.aluno_id = v_aluno and p.status = 'publicado'
   order by p.publicado_em desc limit 1;

  return jsonb_build_object(
    'avaliacao', jsonb_build_object(
      'id', a.id, 'realizada_em', coalesce(a.realizada_em, a.assinada_em),
      'profissional', a.assinatura_nome, 'origem', a.origem),
    'inicio', v_inicio,
    'proxima_reavaliacao', (a.assinada_em at time zone 'America/Sao_Paulo')::date + a.intervalo_reavaliacao_dias,
    'intervalo_dias', a.intervalo_reavaliacao_dias,
    'treinos_desde', engajamento.treinos_no_periodo(v_aluno, v_inicio, (now() at time zone 'America/Sao_Paulo')::date),
    'programa', v_programa,
    'loja', (select jsonb_build_object('id', l.id, 'nome', l.nome, 'cidade', l.cidade, 'uf', l.uf)
               from core.usuario u join core.loja l on l.id = u.loja_referencia_id where u.id = v_aluno),
    'metas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ordem', m.ordem, 'indicador', m.indicador, 'rotulo', m.rotulo, 'unidade', m.unidade,
               'valor_inicial', m.valor_inicial, 'valor_alvo', m.valor_alvo, 'prazo', m.prazo) order by m.ordem)
        from saude.meta_ciclo m where m.avaliacao_id = a.id), '[]'::jsonb));
end;
$$;
revoke execute on function saude.ciclo_atual(uuid) from public, anon;
grant execute on function saude.ciclo_atual(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- LGPD: metas do ciclo entram na cópia dos dados do titular
-- ---------------------------------------------------------------------------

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
    ('metas_do_ciclo', 'select jsonb_agg(to_jsonb(t) - ''definida_por'' order by definida_em, ordem) from saude.meta_ciclo t where aluno_id = $1'),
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
