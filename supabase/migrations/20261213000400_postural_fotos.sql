-- Etapa 3: avaliação postural (bloco 5) com fotos, Borg ao final dos testes de
-- esforço, trava de experiência de treino (1RM) e cópia dos novos dados nas
-- correções.

-- ---------------------------------------------------------------------------
-- Postural
-- ---------------------------------------------------------------------------

-- Achados posturais por vista: {"achados": [{vista, regiao, desvio, grau, obs}], "observacoes": "..."}
alter table saude.avaliacao add column postural jsonb not null default '{}'::jsonb;

create table saude.foto_avaliacao (
  id           uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references saude.avaliacao (id) on delete cascade,
  aluno_id     uuid not null references core.usuario (id) on delete cascade,
  vista        text not null check (vista in ('anterior', 'posterior', 'lateral_direita', 'lateral_esquerda', 'outra')),
  path         text not null,
  enviada_por  uuid not null references core.usuario (id),
  enviada_em   timestamptz not null default now(),
  check (path like aluno_id::text || '/fotos/%')
);
create index foto_avaliacao_av on saude.foto_avaliacao (avaliacao_id);

create trigger travar_foto before insert or update or delete on saude.foto_avaliacao
  for each row execute function saude.travar_assinada();

alter table saude.foto_avaliacao enable row level security;
grant all on saude.foto_avaliacao to service_role;

-- Ao assinar, também o postural fica travado (o trigger da avaliação já cobre
-- a coluna, pois bloqueia qualquer update fora de rascunho).

create or replace function saude.salvar_postural(p_avaliacao uuid, p_postural jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  a jsonb;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if jsonb_typeof(coalesce(p_postural -> 'achados', '[]'::jsonb)) <> 'array' then
    raise exception 'Formato inválido dos achados posturais' using errcode = '22023';
  end if;
  for a in select * from jsonb_array_elements(coalesce(p_postural -> 'achados', '[]'::jsonb)) loop
    if not (a ->> 'vista') = any (array['anterior', 'posterior', 'lateral_direita', 'lateral_esquerda']) then
      raise exception 'Vista inválida: %', a ->> 'vista' using errcode = '22023';
    end if;
    if not coalesce(a ->> 'grau', '') = any (array['leve', 'moderado', 'acentuado']) then
      raise exception 'Grau inválido: %', a ->> 'grau' using errcode = '22023';
    end if;
    if length(coalesce(a ->> 'desvio', '')) = 0 then
      raise exception 'Achado sem descrição' using errcode = '22023';
    end if;
  end loop;
  update saude.avaliacao set postural = coalesce(p_postural, '{}'::jsonb) where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Fotos só com o consentimento específico de fotos do aluno (separado do de saúde).
create or replace function saude.registrar_foto(p_avaliacao uuid, p_vista text, p_path text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_id uuid;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if not core.tem_consentimento('consentimento_fotos', v.aluno_id) then
    raise exception 'O aluno não autorizou fotos de avaliação'
      using errcode = 'P0001', hint = 'SEM_CONSENTIMENTO_FOTOS';
  end if;
  insert into saude.foto_avaliacao (avaliacao_id, aluno_id, vista, path, enviada_por)
  values (p_avaliacao, v.aluno_id, p_vista, p_path, auth.uid())
  returning id into v_id;
  perform saude.registrar_acesso(v.aluno_id, 'foto_avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

-- Remove o registro da foto. Devolve o caminho para apagar o arquivo só se
-- nenhuma outra versão da avaliação ainda usa a mesma foto (senão, null).
create or replace function saude.remover_foto(p_foto uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  f saude.foto_avaliacao;
  v saude.avaliacao;
begin
  select * into f from saude.foto_avaliacao where id = p_foto;
  if not found then
    raise exception 'Foto não encontrada' using errcode = 'P0002';
  end if;
  v := saude.exigir_rascunho_proprio(f.avaliacao_id);
  delete from saude.foto_avaliacao where id = p_foto;
  perform saude.registrar_acesso(v.aluno_id, 'foto_avaliacao', p_foto, 'excluir');
  if exists (select 1 from saude.foto_avaliacao where path = f.path) then
    return null;
  end if;
  return f.path;
end;
$$;

-- ---------------------------------------------------------------------------
-- salvar_teste: + Borg ao final, + exigência de experiência de treino
-- ---------------------------------------------------------------------------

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
  if v_teste.exige_experiencia and not coalesce((v.anamnese ->> 'experiencia_treino')::boolean, false) then
    raise exception 'Este teste exige experiência de treino registrada na anamnese'
      using errcode = 'P0001', hint = 'SEM_EXPERIENCIA';
  end if;

  delete from saude.avaliacao_resposta where avaliacao_id = p_avaliacao and teste_codigo = p_teste;
  for r in select * from jsonb_array_elements(coalesce(p_respostas, '[]'::jsonb)) loop
    if r ->> 'campo' = 'borg' then
      -- Percepção de esforço (Borg CR10) ao final do teste.
      if not v_teste.borg_ao_final then
        raise exception 'Este teste não registra Borg' using errcode = '22023';
      end if;
      v_campo := jsonb_build_object('rotulo', 'Borg', 'unidade', 'CR10', 'faixa', jsonb_build_object('min', 0, 'max', 10));
    else
      select c into v_campo from jsonb_array_elements(v_teste.campos) c where c ->> 'codigo' = r ->> 'campo';
    end if;
    if v_campo is null then
      raise exception 'Campo % não pertence ao teste %', r ->> 'campo', p_teste using errcode = '22023';
    end if;
    v_valor := (r ->> 'valor')::numeric;
    if r ->> 'campo' = 'borg' and (v_valor < 0 or v_valor > 10) then
      raise exception 'Borg deve ficar entre 0 e 10' using errcode = 'P0001';
    end if;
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
    v_campo := null;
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

-- Assinatura: uma avaliação só com postural também conta como preenchida.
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
     and v.anamnese = '{}'::jsonb and v.postural = '{}'::jsonb then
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

-- ---------------------------------------------------------------------------
-- Correção: copia também postural e fotos
-- ---------------------------------------------------------------------------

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
     versao, versao_anterior_id, motivo_correcao, motor_versao, criada_em)
  values
    (v.aluno_id, auth.uid(), v.origem, v.bateria_codigo, v.protocolos_composicao, v.conversao_densidade,
     v.anamnese_envio_id, v.anamnese, v.postural, v.sexo, v.idade, v.meta_percentual_gordura, v.observacoes,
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
  insert into saude.foto_avaliacao (avaliacao_id, aluno_id, vista, path, enviada_por, enviada_em)
  select v_id, aluno_id, vista, path, enviada_por, enviada_em from saude.foto_avaliacao where avaliacao_id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leitura: inclui fotos (só caminhos; o arquivo é lido pelo Storage com URL temporária)
-- ---------------------------------------------------------------------------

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
    'consentimento_fotos', core.tem_consentimento('consentimento_fotos', v.aluno_id),
    'respostas', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id' order by x.teste_codigo, x.campo_codigo, x.lado, x.tentativa)
                             from saude.avaliacao_resposta x where x.avaliacao_id = v.id), '[]'::jsonb),
    'resultados', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id' order by x.codigo, x.protocolo_codigo)
                              from saude.avaliacao_resultado x where x.avaliacao_id = v.id), '[]'::jsonb),
    'alertas', coalesce((select jsonb_agg(jsonb_build_object('motivo', a.motivo, 'mensagem', a.mensagem,
                                   'liberado', a.liberacao_id is not null))
                           from saude.alerta_seguranca a where a.avaliacao_id = v.id), '[]'::jsonb),
    'interrupcoes', coalesce((select jsonb_agg(to_jsonb(i) - 'avaliacao_id')
                                from saude.interrupcao_teste i where i.avaliacao_id = v.id), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'vista', f.vista, 'path', f.path,
                                 'enviada_em', f.enviada_em) order by f.enviada_em)
                         from saude.foto_avaliacao f where f.avaliacao_id = v.id), '[]'::jsonb)
  ) into r;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'ler');
  return r;
end;
$$;

revoke execute on function saude.salvar_postural(uuid, jsonb), saude.registrar_foto(uuid, text, text),
  saude.remover_foto(uuid) from public;
revoke execute on all functions in schema saude from anon;
grant execute on function
  saude.salvar_postural(uuid, jsonb),
  saude.registrar_foto(uuid, text, text),
  saude.remover_foto(uuid),
  saude.salvar_teste(uuid, text, jsonb, jsonb, text),
  saude.corrigir_avaliacao(uuid, text),
  saude.ler_avaliacao(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: fotos exigem consentimento de fotos; arquivos de fotos podem ser
-- apagados pelo profissional responsável ou pelo próprio aluno.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects não existe; políticas de fotos não criadas';
    return;
  end if;
  execute 'drop policy if exists saude_enviar on storage.objects';
  execute $p$
    create policy saude_enviar on storage.objects for insert to authenticated
    with check (
      bucket_id = 'saude' and (
        (storage.foldername(name))[1] = auth.uid()::text
        or (core.eh_profissional_ativo() and core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid))
      ) and (
        (storage.foldername(name))[2] is distinct from 'fotos'
        or core.tem_consentimento('consentimento_fotos', ((storage.foldername(name))[1])::uuid)
      )
    )
  $p$;
  execute $p$
    create policy saude_apagar_fotos on storage.objects for delete to authenticated
    using (
      bucket_id = 'saude' and (storage.foldername(name))[2] = 'fotos' and (
        (storage.foldername(name))[1] = auth.uid()::text
        or (core.eh_profissional_ativo() and core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid))
      )
    )
  $p$;
end $$;
