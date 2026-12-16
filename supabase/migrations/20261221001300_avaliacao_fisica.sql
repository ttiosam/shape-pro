-- Meu Shape: módulo de Avaliação Física (assistente em 6 etapas, comparação e relatório).
--
-- 1. Data e hora em que a avaliação foi realizada (pode ser diferente da criação do
--    registro, por exemplo ao lançar uma avaliação feita no papel). A idade usada nas
--    equações passa a ser a idade nessa data.
-- 2. Sexo usado pelas equações, confirmado pelo profissional na etapa de dados básicos.
-- 3. Correção de equações conferidas em referências técnicas. O gatilho de versão cria
--    a versão nova, desativa o protocolo e exige nova aprovação do responsável técnico.
--    Avaliações antigas guardam a fórmula e a versão usadas e não mudam.

-- ---------------------------------------------------------------------------
-- 1. Data e hora da avaliação
-- ---------------------------------------------------------------------------

alter table saude.avaliacao add column realizada_em timestamptz;
alter table saude.avaliacao disable trigger travar_avaliacao;
update saude.avaliacao set realizada_em = criada_em where realizada_em is null;
alter table saude.avaliacao enable trigger travar_avaliacao;
alter table saude.avaliacao alter column realizada_em set default now();
alter table saude.avaliacao alter column realizada_em set not null;

create index avaliacao_aluno_realizada on saude.avaliacao (aluno_id, realizada_em desc);

-- Dados básicos da etapa 1: data e hora da avaliação e sexo usado pelas equações.
-- A idade é recalculada na data da avaliação.
create or replace function saude.atualizar_dados_basicos(
  p_avaliacao uuid,
  p_realizada_em timestamptz,
  p_sexo core.sexo default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_nascimento date;
  v_idade integer;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if p_realizada_em is null then
    raise exception 'Informe a data e a hora da avaliação' using errcode = 'P0001';
  end if;
  if p_realizada_em > now() + interval '1 hour' then
    raise exception 'A data da avaliação não pode estar no futuro' using errcode = 'P0001';
  end if;
  select data_nascimento into v_nascimento from core.usuario where id = v.aluno_id;
  if v_nascimento is not null and p_realizada_em::date < v_nascimento then
    raise exception 'A data da avaliação é anterior ao nascimento do aluno' using errcode = 'P0001';
  end if;
  v_idade := case when v_nascimento is null then v.idade
                  else core.idade(v_nascimento, (p_realizada_em at time zone 'America/Sao_Paulo')::date) end;
  if v_idade < 18 then
    raise exception 'Na data informada o aluno era menor de 18 anos' using errcode = 'P0001';
  end if;
  update saude.avaliacao
     set realizada_em = p_realizada_em,
         idade = v_idade,
         sexo = coalesce(p_sexo, sexo)
   where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
  return jsonb_build_object('idade', v_idade, 'sexo', coalesce(p_sexo, v.sexo), 'realizada_em', p_realizada_em);
end;
$$;

-- Identificação para a etapa 1 e para o relatório: nome, nascimento e profissional.
create or replace function saude.identificacao_avaliacao(p_avaliacao uuid)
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
    perform saude.exigir_leitura_aluno(v.aluno_id);
    if v.status = 'rascunho' and not core.eh_profissional_do_aluno(v.aluno_id) then
      raise exception 'Avaliação ainda não assinada' using errcode = 'P0002';
    end if;
  end if;
  select jsonb_build_object(
    'aluno_nome', a.nome,
    'data_nascimento', a.data_nascimento,
    'profissional_nome', p.nome,
    'profissional_cref', (select pr.cref || '/' || pr.cref_uf from core.profissional pr where pr.usuario_id = v.profissional_id),
    'realizada_em', v.realizada_em,
    'criada_em', v.criada_em)
    into r
    from core.usuario a, core.usuario p
   where a.id = v.aluno_id and p.id = v.profissional_id;
  return r;
end;
$$;

-- Lista com a data em que a avaliação foi realizada (o histórico ordena por ela).
drop function saude.listar_avaliacoes(uuid);
create function saude.listar_avaliacoes(p_aluno uuid default null)
returns table (id uuid, aluno_id uuid, aluno_nome text, status saude.status_avaliacao, origem saude.origem_avaliacao,
               bateria_codigo text, versao integer, criada_em timestamptz, assinada_em timestamptz,
               assinatura_nome text, assinatura_cref text, realizada_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  -- Mesmo acesso da versão anterior: profissional responsável (com rascunhos),
  -- nutricionista com acesso concedido e o próprio aluno (só assinadas).
  if v_aluno <> auth.uid() then
    perform saude.exigir_leitura_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'avaliacao', null, 'ler');
  return query
  select a.id, a.aluno_id, u.nome, a.status, a.origem, a.bateria_codigo, a.versao, a.criada_em,
         a.assinada_em, a.assinatura_nome, a.assinatura_cref, a.realizada_em
    from saude.avaliacao a join core.usuario u on u.id = a.aluno_id
   where a.aluno_id = v_aluno
     and ((v_aluno <> auth.uid() and core.eh_profissional_do_aluno(v_aluno)) or a.status = 'assinada')
   order by a.realizada_em desc, a.versao desc;
end;
$$;

-- Avaliações em andamento do profissional logado, para "continuar de onde parou".
-- Só identificação e datas (nenhuma medida), por isso não registra acesso a dados de saúde.
create or replace function saude.avaliacoes_em_andamento()
returns table (id uuid, aluno_id uuid, aluno_nome text, realizada_em timestamptz, atualizada_em timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.aluno_id, u.nome, a.realizada_em, a.atualizada_em
    from saude.avaliacao a join core.usuario u on u.id = a.aluno_id
   where a.profissional_id = auth.uid() and a.status = 'rascunho'
     and core.eh_profissional_do_aluno(a.aluno_id)
   order by a.atualizada_em desc
   limit 50
$$;

revoke execute on function saude.atualizar_dados_basicos(uuid, timestamptz, core.sexo),
  saude.identificacao_avaliacao(uuid), saude.listar_avaliacoes(uuid), saude.avaliacoes_em_andamento() from public, anon;
grant execute on function saude.atualizar_dados_basicos(uuid, timestamptz, core.sexo),
  saude.identificacao_avaliacao(uuid), saude.listar_avaliacoes(uuid), saude.avaliacoes_em_andamento() to authenticated;

-- Correção (nova versão) mantém a data em que a avaliação foi realizada.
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
     anamnese_envio_id, anamnese, postural, sexo, idade, meta_percentual_gordura, observacoes,
     intervalo_reavaliacao_dias, modelo_personalizado,
     versao, versao_anterior_id, motivo_correcao, motor_versao, criada_em, realizada_em)
  values
    (v.aluno_id, auth.uid(), v.origem, v.bateria_codigo, v.protocolos_composicao, v.conversao_densidade,
     v.anamnese_envio_id, v.anamnese, v.postural, v.sexo, v.idade, v.meta_percentual_gordura, v.observacoes,
     v.intervalo_reavaliacao_dias, v.modelo_personalizado,
     v.versao + 1, v.id, trim(p_motivo), v.motor_versao, v.criada_em, v.realizada_em)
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
  insert into saude.foto_avaliacao (avaliacao_id, aluno_id, vista, path, enviada_por, enviada_em)
  select v_id, aluno_id, vista, path, enviada_por, enviada_em from saude.foto_avaliacao where avaliacao_id = p_avaliacao;
  insert into saude.anexo (avaliacao_id, aluno_id, tipo, nome, path, enviado_por, enviado_em)
  select v_id, aluno_id, tipo, nome, path, enviado_por, enviado_em from saude.anexo where avaliacao_id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Equações conferidas (nova versão; exigem nova aprovação do responsável técnico)
-- ---------------------------------------------------------------------------

update saude.protocolo_composicao
   set variantes = $json$[{"sexo":"masculino","dobrasSomadas":["triceps","subescapular","suprailiaca","abdominal"],"outrasMedidas":[],"expressao":"0.153*S + 5.783"},{"sexo":"feminino","dobrasSomadas":["triceps","subescapular","suprailiaca","abdominal"],"outrasMedidas":[],"expressao":"0.153*S + 5.783","aviso":"Faulkner: a equação foi derivada de dados de homens (Yuhasz) e não há versão publicada para mulheres. Prefira um protocolo validado para mulheres."}]$json$::jsonb,
       referencia = 'Faulkner, J. A. Physiology of swimming and diving, 1968',
       observacao = 'Σ4 = tríceps, subescapular, supra-ilíaca e abdominal. Segundo Rev Bras Cineantropom Desempenho Hum (periodicos.ufsc.br/index.php/rbcdh/article/view/4065), a equação vem de dados masculinos de Yuhasz; usar em mulheres só com ressalva. Versão 2: aviso para mulheres.'
 where codigo = 'faulkner4';

update saude.protocolo_composicao
   set variantes = $json$[{"sexo":"masculino","dobrasSomadas":["triceps","subescapular","supraespinhal","abdominal","coxa","panturrilha_medial"],"outrasMedidas":[],"expressao":"0.1051*S + 2.585"},{"sexo":"feminino","dobrasSomadas":["triceps","subescapular","supraespinhal","abdominal","coxa","panturrilha_medial"],"outrasMedidas":[],"expressao":"0.1548*S + 3.580"}]$json$::jsonb,
       referencia = 'Yuhasz, M. S. Physical fitness manual. University of Western Ontario, 1974; modificada por Carter, 1982',
       observacao = 'Σ6 = tríceps, subescapular, supraespinhal, abdominal, coxa anterior e panturrilha medial (forma de Carter, 1982, conferida em Int J Morphol 37(4):1220, 2019). Versão 2: a versão 1 usava a supra-ilíaca no lugar da supraespinhal.'
 where codigo = 'yuhasz6';

update saude.protocolo_composicao
   set variantes = $json$[{"sexo":"masculino","idadeMin":18,"idadeMax":66,"dobrasSomadas":["subescapular","triceps","suprailiaca","panturrilha_medial"],"outrasMedidas":["idade"],"expressao":"1.10726863 - 0.00081201*S + 0.00000212*S^2 - 0.00041761*idade"},{"sexo":"feminino","idadeMin":18,"idadeMax":51,"dobrasSomadas":["subescapular","triceps","suprailiaca","panturrilha_medial"],"outrasMedidas":["idade","massa","estatura"],"expressao":"1.02902361 - 0.00067159*S + 0.00000242*S^2 - 0.00026073*idade - 0.00056009*massa + 0.00054649*estatura"}]$json$::jsonb,
       referencia = 'Petroski, E. L. Tese de doutorado, UFSM, 1995',
       observacao = 'Homens: Σ4 = subescapular, tríceps, supra-ilíaca e panturrilha medial (coeficientes conferidos em Moreira et al., PMC11918830, 2025). Mulheres: mesma Σ4, com idade, massa (kg) e estatura (cm); coeficientes e dobras conferidos na tabela de equações de Petroski (1995) em Rev Bras Cineantropom Desempenho Hum (periodicos.ufsc.br/index.php/rbcdh/article/view/3759). Versão 2: a versão 1 somava axilar média, supra-ilíaca, coxa e panturrilha com os coeficientes desta equação, o que mistura duas equações diferentes.'
 where codigo = 'petroski4';
