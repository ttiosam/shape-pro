-- Meu Shape: outros profissionais na Avaliação Física.
--
-- Decisão de Sam (2026-12-16): além do CREF, aceitar CRM, CREFITO e CRN, e o
-- administrador poder liberar o acesso de qualquer usuário manualmente.
--
-- - Avaliar: qualquer profissional ativo (CREF, CRM, CREFITO, CRN ou liberado pelo admin).
-- - Prescrever treino: continua só com CREF ativo (Lei 9.696/1998).
-- - Quem não é CREF entra como "avaliador" do aluno, num vínculo à parte: não
--   substitui o profissional de educação física do aluno (chat, retenção e
--   treino continuam com ele).

-- ---------------------------------------------------------------------------
-- Conselho e registro
-- ---------------------------------------------------------------------------

alter table core.profissional
  add column conselho text not null default 'CREF'
    check (conselho in ('CREF', 'CRM', 'CREFITO', 'CRN', 'LIBERADO_ADMIN')),
  add column liberado_motivo text;

alter table core.profissional drop constraint profissional_cref_check;
alter table core.profissional drop constraint profissional_cref_cref_uf_key;
alter table core.profissional alter column cref drop not null;
alter table core.profissional alter column cref_uf drop not null;
alter table core.profissional add constraint profissional_registro_check check (
  (conselho = 'CREF' and cref ~ '^[0-9]{1,6}-[GP]$' and cref_uf is not null)
  or (conselho in ('CRM', 'CREFITO', 'CRN') and cref ~ '^[0-9]{1,7}(-[A-Z]{1,2})?$' and cref_uf is not null)
  or (conselho = 'LIBERADO_ADMIN' and length(trim(coalesce(liberado_motivo, ''))) >= 3));
alter table core.profissional add constraint profissional_registro_unico unique (conselho, cref, cref_uf);

comment on column core.profissional.cref is
  'Número do registro no conselho (CREF 000000-G ou -P; CRM, CREFITO e CRN só números, com sufixo opcional). Vazio quando liberado pelo administrador.';

grant insert (usuario_id, cref, cref_uf, conselho) on core.profissional to authenticated;
drop policy profissional_solicitar on core.profissional;
create policy profissional_solicitar on core.profissional for insert to authenticated
  with check (usuario_id = auth.uid() and cref_status = 'pendente' and conselho <> 'LIBERADO_ADMIN');

-- Texto do registro gravado nas assinaturas. CREF mantém o formato antigo (000000-G/UF).
create or replace function core.registro_profissional(p_usuario uuid default auth.uid())
returns text
language sql stable security definer set search_path = ''
as $$
  select case p.conselho
           when 'CREF' then p.cref || '/' || p.cref_uf
           when 'LIBERADO_ADMIN' then 'Acesso liberado pelo administrador'
           else p.conselho || ' ' || p.cref || '/' || p.cref_uf
         end
    from core.profissional p where p.usuario_id = p_usuario
$$;

-- Profissional de educação física com CREF ativo (único que prescreve treino).
create or replace function core.eh_educador_fisico(p_usuario uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = ''
as $$
  select core.eh_profissional_ativo(p_usuario)
     and exists (select 1 from core.profissional p where p.usuario_id = p_usuario and p.conselho = 'CREF')
$$;

-- O administrador libera (ou reativa) o acesso de um usuário à área do profissional.
-- Se ele já pediu cadastro com registro, ativa esse cadastro; senão cria um
-- cadastro "liberado pelo administrador", com o motivo.
create or replace function core.liberar_acesso_profissional(p_usuario uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Informe o motivo da liberação' using errcode = 'P0001';
  end if;
  if not exists (select 1 from core.usuario where id = p_usuario) then
    raise exception 'Usuário não encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from core.usuario where id = p_usuario and papel not in ('cliente', 'profissional')) then
    raise exception 'Só clientes ou profissionais podem receber acesso de profissional' using errcode = 'P0001';
  end if;
  insert into core.profissional (usuario_id, conselho, liberado_motivo, cref_status, verificado_por, verificado_em)
  values (p_usuario, 'LIBERADO_ADMIN', trim(p_motivo), 'ativo', auth.uid(), now())
  on conflict (usuario_id) do update
    set cref_status = 'ativo', verificado_por = auth.uid(), verificado_em = now(),
        liberado_motivo = case when core.profissional.conselho = 'LIBERADO_ADMIN' then trim(p_motivo)
                               else core.profissional.liberado_motivo end;
  update core.usuario set papel = 'profissional', atualizado_em = now() where id = p_usuario and papel = 'cliente';
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'liberar_acesso_profissional', 'profissional', p_usuario, jsonb_build_object('motivo', trim(p_motivo)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Vínculo de avaliador (profissional que não é de educação física)
-- ---------------------------------------------------------------------------

create table core.vinculo_avaliador (
  id              uuid primary key default gen_random_uuid(),
  aluno_id        uuid not null references core.usuario (id) on delete cascade,
  profissional_id uuid not null references core.profissional (usuario_id),
  inicio          timestamptz not null default now(),
  fim             timestamptz,
  criado_por      uuid references core.usuario (id)
);
create unique index vinculo_avaliador_ativo on core.vinculo_avaliador (aluno_id, profissional_id) where fim is null;
alter table core.vinculo_avaliador enable row level security;
grant select on core.vinculo_avaliador to authenticated;
grant all on core.vinculo_avaliador to service_role;
create policy vinculo_avaliador_ler on core.vinculo_avaliador for select to authenticated
  using (aluno_id = auth.uid() or profissional_id = auth.uid() or core.eh_admin());

-- O profissional atende o aluno: vínculo principal (educação física) ou de avaliador.
create or replace function core.eh_profissional_do_aluno(p_aluno uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from core.vinculo_aluno_profissional v
    where v.aluno_id = p_aluno and v.profissional_id = auth.uid() and v.fim is null
  ) or exists (
    select 1 from core.vinculo_avaliador v
    where v.aluno_id = p_aluno and v.profissional_id = auth.uid() and v.fim is null
  )
$$;

-- CREF: troca o profissional principal do aluno (como antes).
-- Demais: adiciona o avaliador, sem mexer no profissional principal.
create or replace function core.vincular_aluno(p_aluno uuid, p_profissional uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_limite integer;
  v_atuais integer;
  v_id     uuid;
  v_conselho text;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if not core.eh_profissional_ativo(p_profissional) then
    raise exception 'Profissional sem registro ativo' using errcode = 'P0001', hint = 'CREF_INATIVO';
  end if;
  select limite_alunos, conselho into v_limite, v_conselho from core.profissional where usuario_id = p_profissional;
  select (select count(*) from core.vinculo_aluno_profissional where profissional_id = p_profissional and fim is null)
       + (select count(*) from core.vinculo_avaliador where profissional_id = p_profissional and fim is null)
    into v_atuais;
  if v_atuais >= v_limite then
    raise exception 'Limite de % alunos atingido', v_limite using errcode = 'P0001', hint = 'LIMITE_ALUNOS';
  end if;
  if v_conselho = 'CREF' then
    update core.vinculo_aluno_profissional set fim = now() where aluno_id = p_aluno and fim is null;
    insert into core.vinculo_aluno_profissional (aluno_id, profissional_id, criado_por)
    values (p_aluno, p_profissional, auth.uid())
    returning id into v_id;
  else
    if exists (select 1 from core.vinculo_avaliador where aluno_id = p_aluno and profissional_id = p_profissional and fim is null) then
      raise exception 'Este profissional já avalia este aluno' using errcode = 'P0001';
    end if;
    insert into core.vinculo_avaliador (aluno_id, profissional_id, criado_por)
    values (p_aluno, p_profissional, auth.uid())
    returning id into v_id;
  end if;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'vincular_aluno', 'vinculo', v_id,
          jsonb_build_object('aluno', p_aluno, 'profissional', p_profissional, 'conselho', v_conselho));
  return v_id;
end;
$$;

create or replace function core.encerrar_vinculo_avaliador(p_aluno uuid, p_profissional uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  update core.vinculo_avaliador set fim = now() where aluno_id = p_aluno and profissional_id = p_profissional and fim is null;
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'encerrar_vinculo_avaliador', 'vinculo', null,
          jsonb_build_object('aluno', p_aluno, 'profissional', p_profissional));
end;
$$;

-- Lista de alunos do profissional: principais e os que ele avalia.
create or replace function saude.meus_alunos()
returns table (aluno_id uuid, nome text, sexo core.sexo, idade integer, consentimento_saude boolean,
               ultima_avaliacao timestamptz, anamneses_pendentes integer)
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com registro ativo' using errcode = '42501';
  end if;
  return query
  select u.id, u.nome, u.sexo, core.idade(u.data_nascimento),
         core.tem_consentimento('consentimento_saude', u.id),
         (select max(a.assinada_em) from saude.avaliacao a where a.aluno_id = u.id and a.status = 'assinada'),
         (select count(*)::int from saude.anamnese_envio e where e.aluno_id = u.id and e.status = 'respondida')
    from core.usuario u
   where u.id in (select vp.aluno_id from core.vinculo_aluno_profissional vp where vp.profissional_id = auth.uid() and vp.fim is null
                  union
                  select va.aluno_id from core.vinculo_avaliador va where va.profissional_id = auth.uid() and va.fim is null)
   order by u.nome;
end;
$$;

-- ---------------------------------------------------------------------------
-- Treino: só profissional de educação física (CREF) prescreve.
-- ---------------------------------------------------------------------------

create or replace function saude.exigir_cref_no_programa()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not core.eh_educador_fisico(new.profissional_id) then
    raise exception 'Prescrição de treino exige CREF ativo' using errcode = '42501', hint = 'SEM_CREF';
  end if;
  return new;
end;
$$;
create trigger exigir_cref_programa before insert on saude.programa_treino
  for each row execute function saude.exigir_cref_no_programa();

-- ---------------------------------------------------------------------------
-- Assinatura com o registro do conselho
-- ---------------------------------------------------------------------------

create or replace function saude.assinar_avaliacao(p_avaliacao uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_nome text;
  v_registro text;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if not exists (select 1 from saude.avaliacao_resposta where avaliacao_id = p_avaliacao)
     and v.anamnese = '{}'::jsonb and v.postural = '{}'::jsonb then
    raise exception 'Avaliação vazia não pode ser assinada' using errcode = 'P0001';
  end if;
  select u.nome, core.registro_profissional(u.id) into v_nome, v_registro
    from core.usuario u where u.id = auth.uid();
  update saude.avaliacao
     set status = 'assinada', assinada_em = now(), assinada_por = auth.uid(),
         assinatura_nome = v_nome, assinatura_cref = v_registro
   where id = p_avaliacao;
  if v.versao_anterior_id is not null then
    update saude.avaliacao set status = 'substituida' where id = v.versao_anterior_id and status = 'assinada';
  end if;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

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
    'profissional_cref', core.registro_profissional(v.profissional_id),
    'realizada_em', v.realizada_em,
    'criada_em', v.criada_em)
    into r
    from core.usuario a, core.usuario p
   where a.id = v.aluno_id and p.id = v.profissional_id;
  return r;
end;
$$;

revoke execute on function core.liberar_acesso_profissional(uuid, text), core.encerrar_vinculo_avaliador(uuid, uuid) from public, anon;
grant execute on function core.registro_profissional(uuid), core.eh_educador_fisico(uuid),
  core.liberar_acesso_profissional(uuid, text), core.encerrar_vinculo_avaliador(uuid, uuid) to authenticated;
revoke execute on function saude.exigir_cref_no_programa() from public, anon, authenticated;
