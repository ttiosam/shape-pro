-- =============================================================================
-- Etapa 9: painéis e LGPD
--   * Indicadores do admin e do profissional (só contagens e valores; nenhum
--     dado de saúde individual no painel do admin).
--   * Dados de referência para o simulador de margem por plano.
--   * Log de auditoria visível ao admin; o titular vê quem acessou seus dados
--     de saúde.
--   * Exportação dos dados do titular (JSON) e pedido de exclusão, executado
--     pelo admin: apaga saúde, treino e engajamento, anonimiza o cadastro e
--     mantém só os registros financeiros (obrigação fiscal) e os logs.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Exclusão: as travas de imutabilidade cedem só dentro da rotina de exclusão
-- (variável de sessão local, definida apenas por core.executar_exclusao;
-- clientes não têm como chamar set_config pela API).
-- ---------------------------------------------------------------------------

create or replace function core.em_exclusao_lgpd()
returns boolean
language sql stable
as $$
  select coalesce(current_setting('shape.exclusao_lgpd', true), '') = 'on'
$$;

create or replace function engajamento.ledger_imutavel()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and core.em_exclusao_lgpd() then
    return old;
  end if;
  raise exception 'O extrato é imutável: use um lançamento de estorno' using errcode = '42501';
end;
$$;

do $$
declare
  f text;
begin
  -- Mesma técnica da etapa 6: acrescenta a saída da exclusão no início das
  -- funções de trava, sem reescrever o resto.
  foreach f in array array['saude.travar_assinada()', 'saude.travar_programa()'] loop
    execute replace(pg_get_functiondef(f::regprocedure), E'begin\n',
      E'begin\n  if tg_op = ''DELETE'' and core.em_exclusao_lgpd() then\n    return old;\n  end if;\n');
  end loop;
end;
$$;

-- As travas de avaliação e programa só olhavam UPDATE na tabela principal;
-- a exclusão em cascata das filhas passa pela saída acima.

alter table engajamento.notificacao drop constraint notificacao_tipo_check;
alter table engajamento.notificacao add constraint notificacao_tipo_check
  check (tipo in ('agenda', 'lembrete', 'retencao', 'feedback', 'chat', 'nutricionista', 'treino', 'avaliacao', 'pagamento', 'sistema'));

create table core.pedido_exclusao (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references core.usuario (id),
  motivo         text check (length(motivo) <= 500),
  status         text not null default 'pendente' check (status in ('pendente', 'concluido', 'cancelado', 'recusado')),
  solicitado_em  timestamptz not null default now(),
  -- LGPD art. 19: resposta em até 15 dias.
  prazo          date not null default ((now() at time zone 'America/Sao_Paulo')::date + 15),
  resolvido_em   timestamptz,
  resolvido_por  uuid references core.usuario (id),
  resposta       text check (length(resposta) <= 1000)
);
create unique index pedido_exclusao_um_pendente on core.pedido_exclusao (usuario_id) where status = 'pendente';
alter table core.pedido_exclusao enable row level security;
grant select on core.pedido_exclusao to authenticated;
grant all on core.pedido_exclusao to service_role;
create policy pedido_exclusao_ler on core.pedido_exclusao for select to authenticated
  using (usuario_id = auth.uid() or core.eh_admin());


create or replace function core.solicitar_exclusao(p_motivo text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v uuid;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if core.papel_atual() = 'admin' then
    raise exception 'Contas de administrador são removidas por outro administrador' using errcode = 'P0001';
  end if;
  insert into core.pedido_exclusao (usuario_id, motivo) values (auth.uid(), nullif(trim(p_motivo), ''))
  returning id into v;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'solicitar_exclusao', 'usuario', auth.uid(), jsonb_build_object('pedido', v));
  perform engajamento.notificar(u.id, 'sistema', 'Pedido de exclusão de dados', 'Prazo de resposta: 15 dias.', '/admin/lgpd',
    'exclusao:' || v || ':' || u.id)
    from core.usuario u where u.papel = 'admin';
  return v;
exception when unique_violation then
  raise exception 'Você já tem um pedido de exclusão em andamento' using errcode = '23505';
end;
$$;

create or replace function core.cancelar_pedido_exclusao()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update core.pedido_exclusao set status = 'cancelado', resolvido_em = now(), resolvido_por = auth.uid()
   where usuario_id = auth.uid() and status = 'pendente';
  if not found then
    raise exception 'Nenhum pedido em andamento' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function core.recusar_exclusao(p_pedido uuid, p_resposta text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_resposta, ''))) < 10 then
    raise exception 'Explique ao titular o motivo da recusa' using errcode = '22023';
  end if;
  update core.pedido_exclusao set status = 'recusado', resolvido_em = now(), resolvido_por = auth.uid(), resposta = trim(p_resposta)
   where id = p_pedido and status = 'pendente'
  returning usuario_id into v_usuario;
  if v_usuario is null then
    raise exception 'Pedido não encontrado ou já resolvido' using errcode = 'P0002';
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'recusar_exclusao', 'usuario', v_usuario, jsonb_build_object('pedido', p_pedido, 'resposta', trim(p_resposta)));
  perform engajamento.notificar(v_usuario, 'sistema', 'Resposta ao seu pedido de exclusão', trim(p_resposta), '/app/privacidade',
    'exclusao_recusada:' || p_pedido);
end;
$$;

-- Executa a exclusão. Devolve os caminhos de arquivos no storage para o
-- servidor apagar (fotos, anexos, laudos). Registros financeiros e logs
-- ficam, ligados a um cadastro anonimizado.
create or replace function core.executar_exclusao(p_pedido uuid)
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid;
  v_paths text[];
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  select usuario_id into u from core.pedido_exclusao where id = p_pedido and status = 'pendente' for update;
  if u is null then
    raise exception 'Pedido não encontrado ou já resolvido' using errcode = 'P0002';
  end if;
  if u = auth.uid() then
    raise exception 'Outro administrador precisa executar este pedido' using errcode = '42501';
  end if;

  select coalesce(array_agg(p), '{}') into v_paths from (
    select path as p from saude.foto_avaliacao where aluno_id = u
    union select path from saude.anexo where aluno_id = u
    union select documento_path from saude.liberacao_medica where aluno_id = u and documento_path is not null
    union select f ->> 'path' from saude.avaliacao_online o, jsonb_array_elements(o.fotos) f where o.aluno_id = u and f ? 'path'
  ) x;

  perform set_config('shape.exclusao_lgpd', 'on', true);

  -- Saúde e treino.
  delete from saude.feedback_treino where aluno_id = u;
  delete from saude.execucao_treino where aluno_id = u;
  delete from saude.programa_treino where aluno_id = u;
  delete from saude.avaliacao_online where aluno_id = u;
  delete from saude.foto_avaliacao where aluno_id = u;
  delete from saude.anexo where aluno_id = u;
  delete from saude.liberacao_medica where aluno_id = u;
  delete from saude.avaliacao where aluno_id = u;
  delete from saude.anamnese_envio where aluno_id = u;
  delete from saude.acesso_nutricionista where aluno_id = u or nutricionista_id = u;

  -- Engajamento e loja.
  delete from engajamento.conversa where aluno_id = u or profissional_id = u;
  delete from engajamento.mensagem where autor_id = u;
  delete from engajamento.agenda_evento where aluno_id = u;
  delete from engajamento.notificacao where usuario_id = u;
  delete from engajamento.inscricao_push where usuario_id = u;
  delete from engajamento.status_retencao where aluno_id = u;
  delete from engajamento.historico_retencao where aluno_id = u;
  delete from engajamento.participacao_desafio where usuario_id = u;
  delete from engajamento.indicacao where indicado_id = u or indicador_id = u;
  delete from engajamento.codigo_indicacao where usuario_id = u;
  delete from engajamento.bloqueio_pontos where usuario_id = u;
  delete from loja.cupom where usuario_id = u;
  delete from loja.cartao_membro where usuario_id = u;
  delete from engajamento.ledger_xp where usuario_id = u;
  delete from engajamento.ledger_coins where usuario_id = u;

  -- Cadastro: vínculos e créditos saem; assinaturas e pagamentos ficam.
  update core.vinculo_aluno_profissional set fim = coalesce(fim, now()) where aluno_id = u;
  delete from core.credito_avaliacao where usuario_id = u;
  delete from core.atendente_loja where usuario_id = u;
  update core.assinatura set status = 'cancelada', fim = least(coalesce(fim, now()), now()), renovacao_cancelada_em = coalesce(renovacao_cancelada_em, now())
   where usuario_id = u and status in ('ativa', 'pendente', 'inadimplente');
  update core.usuario
     set nome = 'Titular excluído', email = null, telefone = null, data_nascimento = '1900-01-01', papel = 'cliente'
   where id = u;
  delete from core.profissional where usuario_id = u;

  update core.pedido_exclusao set status = 'concluido', resolvido_em = now(), resolvido_por = auth.uid(),
         resposta = 'Dados apagados. Registros financeiros mantidos pelo prazo legal, sem nome ou contato.'
   where id = p_pedido;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'executar_exclusao', 'usuario', u, jsonb_build_object('pedido', p_pedido, 'arquivos', coalesce(array_length(v_paths, 1), 0)));
  insert into saude.log_acesso_saude (ator_id, titular_id, recurso, acao) values (auth.uid(), u, 'titular', 'excluir');
  return v_paths;
end;
$$;

-- ---------------------------------------------------------------------------
-- Exportação (portabilidade e acesso, LGPD art. 18)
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
    'observacao', 'Cópia dos seus dados no SHAPE PRO (LGPD, art. 18). Fotos e anexos vão como nomes de arquivo; baixe-os no app ou peça a cópia pela loja.',
    'dados', r);
end;
$$;

-- O titular vê quem acessou seus dados de saúde (sem os próprios acessos).
create or replace function saude.acessos_aos_meus_dados(p_limite integer default 100)
returns table (quem text, papel text, recurso text, acao text, em timestamptz)
language sql stable security definer set search_path = ''
as $$
  select coalesce(a.nome, 'Sistema'), a.papel::text, l.recurso, l.acao, l.criado_em
    from saude.log_acesso_saude l left join core.usuario a on a.id = l.ator_id
   where l.titular_id = auth.uid() and l.ator_id is distinct from auth.uid()
   order by l.criado_em desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500)
$$;

-- ---------------------------------------------------------------------------
-- Auditoria para o admin
-- ---------------------------------------------------------------------------

create or replace function core.auditoria(
  p_de timestamptz default now() - interval '30 days', p_ate timestamptz default now(),
  p_acao text default null, p_usuario uuid default null, p_limite integer default 200)
returns table (origem text, criado_em timestamptz, ator_id uuid, ator text, acao text, alvo_tipo text, alvo_id uuid, alvo text, detalhes jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  return query
  select * from (
    select 'sistema'::text, l.criado_em, l.ator_id, a.nome, l.acao, l.alvo_tipo, l.alvo_id,
           case when l.alvo_tipo = 'usuario' then (select nome from core.usuario where id = l.alvo_id) end, l.detalhes
      from core.log_auditoria l left join core.usuario a on a.id = l.ator_id
     where l.criado_em between p_de and p_ate
       and (p_acao is null or l.acao = p_acao)
       and (p_usuario is null or l.ator_id = p_usuario or l.alvo_id = p_usuario
            or l.detalhes @> jsonb_build_object('usuario', p_usuario)
            or l.detalhes @> jsonb_build_object('aluno', p_usuario)
            or l.detalhes @> jsonb_build_object('profissional', p_usuario))
    union all
    select 'saude', s.criado_em, s.ator_id, a.nome, s.acao, s.recurso, s.titular_id, t.nome,
           jsonb_build_object('recurso_id', s.recurso_id)
      from saude.log_acesso_saude s left join core.usuario a on a.id = s.ator_id left join core.usuario t on t.id = s.titular_id
     where s.criado_em between p_de and p_ate
       and (p_acao is null or s.acao = p_acao)
       and (p_usuario is null or s.ator_id = p_usuario or s.titular_id = p_usuario)
  ) x
  order by 2 desc
  limit least(greatest(coalesce(p_limite, 200), 1), 2000);
end;
$$;

create or replace function core.acoes_auditadas()
returns table (acao text)
language sql stable security definer set search_path = ''
as $$
  select distinct acao from (select acao from core.log_auditoria union select acao from saude.log_acesso_saude) x
   where core.eh_admin() order by 1
$$;

-- ---------------------------------------------------------------------------
-- Painéis
-- ---------------------------------------------------------------------------

create or replace function core.painel_admin()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'por_plano', (
      select coalesce(jsonb_agg(x order by x.ordem), '[]') from (
        select p.codigo, p.nome, p.ordem,
               count(*) filter (where a.periodicidade = 'avulsa')::int as avulsa,
               count(*) filter (where a.periodicidade = 'mensal')::int as mensal,
               count(*) filter (where a.periodicidade = 'anual')::int as anual,
               coalesce(sum(case a.periodicidade when 'mensal' then p.preco_mensal_centavos
                                                 when 'anual' then p.preco_anual_mensal_centavos else 0 end), 0)::bigint as receita_recorrente_centavos
          from core.plano p
          left join core.assinatura a on a.plano_id = p.id and a.status = 'ativa' and (a.fim is null or a.fim > now())
         group by p.id) x),
    'recebido_mes_centavos', (
      select coalesce(sum(valor_centavos), 0) from core.pagamento where status = 'pago' and pago_em >= v_mes),
    'em_aberto_centavos', (
      select coalesce(sum(valor_centavos), 0) from core.pagamento where status in ('pendente', 'vencido')),
    'novas_assinaturas_mes', (
      select count(*) from core.assinatura where periodicidade <> 'avulsa' and inicio >= v_mes and status in ('ativa', 'cancelada', 'expirada')),
    'encerradas_mes', (
      select count(*) from core.assinatura where periodicidade <> 'avulsa' and status in ('cancelada', 'expirada') and atualizado_em >= v_mes),
    'renovacao_cancelada', (
      select count(*) from core.assinatura where status = 'ativa' and renovacao_cancelada_em is not null),
    'avulsas_90d', (
      select count(distinct usuario_id) from core.assinatura where periodicidade = 'avulsa' and inicio > now() - interval '90 days'),
    'avulsas_90d_convertidas', (
      select count(distinct av.usuario_id) from core.assinatura av
       where av.periodicidade = 'avulsa' and av.inicio > now() - interval '90 days'
         and exists (select 1 from core.assinatura s where s.usuario_id = av.usuario_id and s.periodicidade <> 'avulsa'
                      and s.inicio >= av.inicio and s.status in ('ativa', 'cancelada', 'expirada'))),
    'avaliacoes_mes', (
      select count(*) from saude.avaliacao where status in ('assinada', 'substituida') and versao_anterior_id is null and assinada_em >= v_mes),
    'treinos_mes', (
      select count(*) from saude.execucao_treino where concluida_em >= v_mes),
    'retencao', (
      select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*)::int n from engajamento.status_retencao group by status) r),
    'profissionais_ativos', (
      select count(*) from core.profissional where cref_status = 'ativo'),
    'clientes_sem_profissional', (
      select count(*) from core.assinatura a where a.status = 'ativa' and (a.fim is null or a.fim > now())
         and not exists (select 1 from core.vinculo_aluno_profissional v where v.aluno_id = a.usuario_id and v.fim is null)),
    'cupons_mes', (
      select count(*) from loja.cupom where usado_em >= v_mes),
    'exclusoes_pendentes', (
      select count(*) from core.pedido_exclusao where status = 'pendente'),
    'exclusoes_vencendo', (
      select count(*) from core.pedido_exclusao where status = 'pendente' and prazo <= (now() at time zone 'America/Sao_Paulo')::date + 3)
  );
end;
$$;

-- Referências observadas para o simulador de margem (últimos 90 dias).
create or replace function core.dados_simulador()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clientes numeric;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  select count(distinct usuario_id) into v_clientes from core.assinatura where status = 'ativa' and (fim is null or fim > now());
  return jsonb_build_object(
    'planos', (select coalesce(jsonb_agg(jsonb_build_object(
                 'codigo', p.codigo, 'nome', p.nome, 'avulso', p.preco_avulso_centavos, 'mensal', p.preco_mensal_centavos,
                 'anual_mensal', p.preco_anual_mensal_centavos, 'desconto_membro_pct', p.desconto_membro_pct,
                 'inclui_chat', p.inclui_chat,
                 'ativos_mensal', (select count(*) from core.assinatura a where a.plano_id = p.id and a.status = 'ativa' and a.periodicidade = 'mensal'),
                 'ativos_anual', (select count(*) from core.assinatura a where a.plano_id = p.id and a.status = 'ativa' and a.periodicidade = 'anual'))
               order by p.ordem), '[]') from core.plano p where p.ativo),
    'clientes_ativos', v_clientes,
    'custo_coin_centavos', (select custo_coin_centavos from engajamento.config_gamificacao where id = 1),
    'coins_emitidos_por_cliente_mes', case when v_clientes > 0 then round((
       select coalesce(sum(valor), 0) from engajamento.ledger_coins where origem = 'evento' and criado_em > now() - interval '90 days') / v_clientes / 3, 1) end,
    'taxa_resgate', (
       select case when sum(valor) filter (where origem = 'evento') > 0
              then round(-coalesce(sum(valor) filter (where origem = 'resgate'), 0)::numeric / sum(valor) filter (where origem = 'evento'), 2) end
         from engajamento.ledger_coins where criado_em > now() - interval '90 days')
  );
end;
$$;

create or replace function saude.painel_profissional()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissionais com CREF ativo' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'alunos', (select count(*) from core.vinculo_aluno_profissional where profissional_id = auth.uid() and fim is null),
    'avaliacoes_mes', (select count(*) from saude.avaliacao where profissional_id = auth.uid() and status in ('assinada', 'substituida')
                         and versao_anterior_id is null and assinada_em >= v_mes),
    'rascunhos', (select count(*) from saude.avaliacao where profissional_id = auth.uid() and status = 'rascunho'),
    'anamneses_para_revisar', (select count(*) from saude.anamnese_envio where profissional_id = auth.uid() and status = 'respondida'),
    'reavaliacoes_atrasadas', (select count(*) from engajamento.reavaliacoes_previstas(auth.uid()) r where r.data < v_hoje),
    'reavaliacoes_30d', (select count(*) from engajamento.reavaliacoes_previstas(auth.uid()) r where r.data between v_hoje and v_hoje + 30),
    'programas_rascunho', (select count(*) from saude.programa_treino where profissional_id = auth.uid() and status = 'rascunho'),
    'alunos_sem_programa', (select count(*) from core.vinculo_aluno_profissional v where v.profissional_id = auth.uid() and v.fim is null
                              and not exists (select 1 from saude.programa_treino p where p.aluno_id = v.aluno_id and p.status = 'publicado')),
    'treinos_alunos_7d', (select count(*) from saude.execucao_treino x join core.vinculo_aluno_profissional v on v.aluno_id = x.aluno_id
                            and v.profissional_id = auth.uid() and v.fim is null where x.concluida_em > now() - interval '7 days')
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on function
  core.solicitar_exclusao(text), core.cancelar_pedido_exclusao(), core.recusar_exclusao(uuid, text), core.executar_exclusao(uuid),
  core.exportar_meus_dados(), saude.acessos_aos_meus_dados(integer), core.auditoria(timestamptz, timestamptz, text, uuid, integer),
  core.acoes_auditadas(), core.painel_admin(), core.dados_simulador(), saude.painel_profissional()
from public, anon;
grant execute on function
  core.solicitar_exclusao(text), core.cancelar_pedido_exclusao(), core.recusar_exclusao(uuid, text), core.executar_exclusao(uuid),
  core.exportar_meus_dados(), saude.acessos_aos_meus_dados(integer), core.auditoria(timestamptz, timestamptz, text, uuid, integer),
  core.acoes_auditadas(), core.painel_admin(), core.dados_simulador(), saude.painel_profissional()
to authenticated;
