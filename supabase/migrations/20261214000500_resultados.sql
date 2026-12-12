-- Etapa 4: anexos, reavaliação (recorrência), link de compartilhamento,
-- séries de evolução, avaliação personalizada (A.9) e avaliação online (A.11).

-- ---------------------------------------------------------------------------
-- Novas colunas da avaliação
-- ---------------------------------------------------------------------------

alter table saude.avaliacao
  add column intervalo_reavaliacao_dias integer not null default 90
    check (intervalo_reavaliacao_dias between 7 and 365),
  -- Snapshot do modelo personalizado usado: {id, nome, campos}
  add column modelo_personalizado jsonb;

-- ---------------------------------------------------------------------------
-- Anexos (laudos e exames)
-- ---------------------------------------------------------------------------

create table saude.anexo (
  id           uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references saude.avaliacao (id) on delete cascade,
  aluno_id     uuid not null references core.usuario (id) on delete cascade,
  tipo         text not null check (tipo in ('laudo_vo2', 'exame', 'outro')),
  nome         text not null check (length(trim(nome)) between 1 and 120),
  path         text not null,
  enviado_por  uuid not null references core.usuario (id),
  enviado_em   timestamptz not null default now(),
  check (path like aluno_id::text || '/anexos/%')
);
create index anexo_av on saude.anexo (avaliacao_id);
create trigger travar_anexo before insert or update or delete on saude.anexo
  for each row execute function saude.travar_assinada();
alter table saude.anexo enable row level security;
grant all on saude.anexo to service_role;

create or replace function saude.registrar_anexo(p_avaliacao uuid, p_tipo text, p_nome text, p_path text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_id uuid;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  insert into saude.anexo (avaliacao_id, aluno_id, tipo, nome, path, enviado_por)
  values (p_avaliacao, v.aluno_id, p_tipo, trim(p_nome), p_path, auth.uid())
  returning id into v_id;
  perform saude.registrar_acesso(v.aluno_id, 'anexo', v_id, 'criar');
  return v_id;
end;
$$;

create or replace function saude.remover_anexo(p_anexo uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  x saude.anexo;
  v saude.avaliacao;
begin
  select * into x from saude.anexo where id = p_anexo;
  if not found then
    raise exception 'Anexo não encontrado' using errcode = 'P0002';
  end if;
  v := saude.exigir_rascunho_proprio(x.avaliacao_id);
  delete from saude.anexo where id = p_anexo;
  perform saude.registrar_acesso(v.aluno_id, 'anexo', p_anexo, 'excluir');
  if exists (select 1 from saude.anexo where path = x.path) then
    return null;
  end if;
  return x.path;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reavaliação
-- ---------------------------------------------------------------------------

create or replace function saude.definir_reavaliacao(p_avaliacao uuid, p_dias integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  update saude.avaliacao set intervalo_reavaliacao_dias = p_dias where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- Próxima reavaliação: última avaliação assinada + intervalo definido nela.
create or replace function saude.proxima_reavaliacao(p_aluno uuid default null)
returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
  v_data date;
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  select (a.assinada_em at time zone 'America/Sao_Paulo')::date + a.intervalo_reavaliacao_dias into v_data
    from saude.avaliacao a
   where a.aluno_id = v_aluno and a.status = 'assinada'
   order by a.assinada_em desc limit 1;
  return v_data;
end;
$$;

-- ---------------------------------------------------------------------------
-- Avaliação personalizada (A.9): modelos de campos do profissional
-- ---------------------------------------------------------------------------

create table saude.modelo_personalizado (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (length(trim(nome)) between 3 and 80),
  descricao    text,
  -- [{codigo, rotulo, unidade, faixa: {min, max}, tentativas, lados}]
  campos       jsonb not null check (jsonb_typeof(campos) = 'array'),
  compartilhado boolean not null default false,
  ativo        boolean not null default true,
  criado_por   uuid not null references core.usuario (id),
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table saude.modelo_personalizado enable row level security;
grant all on saude.modelo_personalizado to service_role;
grant select on saude.modelo_personalizado to authenticated;
create policy modelo_pers_ler on saude.modelo_personalizado for select to authenticated
  using ((core.eh_profissional_ativo() and (compartilhado or criado_por = auth.uid())) or core.eh_admin());

create or replace function saude.validar_campos_modelo(p_campos jsonb)
returns void
language plpgsql immutable set search_path = ''
as $$
declare
  c jsonb;
  v_codigos text[] := '{}';
begin
  if jsonb_typeof(p_campos) <> 'array' or jsonb_array_length(p_campos) = 0 then
    raise exception 'Inclua ao menos um campo' using errcode = '22023';
  end if;
  if jsonb_array_length(p_campos) > 40 then
    raise exception 'Máximo de 40 campos por modelo' using errcode = '22023';
  end if;
  for c in select * from jsonb_array_elements(p_campos) loop
    if coalesce(c ->> 'codigo', '') !~ '^[a-z][a-z0-9_]{1,40}$' then
      raise exception 'Código de campo inválido: %', c ->> 'codigo' using errcode = '22023';
    end if;
    if (c ->> 'codigo') = any (v_codigos) then
      raise exception 'Código de campo repetido: %', c ->> 'codigo' using errcode = '22023';
    end if;
    v_codigos := array_append(v_codigos, c ->> 'codigo');
    if length(trim(coalesce(c ->> 'rotulo', ''))) = 0 then
      raise exception 'Campo % sem rótulo', c ->> 'codigo' using errcode = '22023';
    end if;
    if (c -> 'faixa' ->> 'min') is null or (c -> 'faixa' ->> 'max') is null
       or (c -> 'faixa' ->> 'min')::numeric >= (c -> 'faixa' ->> 'max')::numeric then
      raise exception 'Faixa inválida no campo %', c ->> 'codigo' using errcode = '22023';
    end if;
    if coalesce((c ->> 'tentativas')::int, 1) not between 1 and 5 then
      raise exception 'Tentativas devem ficar entre 1 e 5 (campo %)', c ->> 'codigo' using errcode = '22023';
    end if;
  end loop;
end;
$$;

create or replace function saude.salvar_modelo_personalizado(
  p_id uuid, p_nome text, p_descricao text, p_campos jsonb, p_compartilhado boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not core.eh_profissional_ativo() then
    raise exception 'Apenas profissional com CREF ativo' using errcode = '42501';
  end if;
  perform saude.validar_campos_modelo(p_campos);
  if p_id is null then
    insert into saude.modelo_personalizado (nome, descricao, campos, compartilhado, criado_por)
    values (trim(p_nome), p_descricao, p_campos, coalesce(p_compartilhado, false), auth.uid())
    returning id into v_id;
  else
    update saude.modelo_personalizado
       set nome = trim(p_nome), descricao = p_descricao, campos = p_campos,
           compartilhado = coalesce(p_compartilhado, false), atualizado_em = now()
     where id = p_id and criado_por = auth.uid()
    returning id into v_id;
    if v_id is null then
      raise exception 'Só quem criou o modelo pode editá-lo' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$$;

-- Aplica um modelo ao rascunho (guarda uma cópia dos campos na avaliação).
create or replace function saude.usar_modelo_personalizado(p_avaliacao uuid, p_modelo uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  m saude.modelo_personalizado;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if p_modelo is null then
    delete from saude.avaliacao_resposta where avaliacao_id = p_avaliacao and teste_codigo = 'personalizado';
    update saude.avaliacao set modelo_personalizado = null where id = p_avaliacao;
    return;
  end if;
  select * into m from saude.modelo_personalizado
   where id = p_modelo and ativo and (compartilhado or criado_por = auth.uid());
  if not found then
    raise exception 'Modelo não encontrado' using errcode = 'P0002';
  end if;
  update saude.avaliacao
     set modelo_personalizado = jsonb_build_object('id', m.id, 'nome', m.nome, 'campos', m.campos)
   where id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

create or replace function saude.salvar_personalizado(p_avaliacao uuid, p_respostas jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  r jsonb;
  v_campo jsonb;
  v_valor numeric;
begin
  v := saude.exigir_rascunho_proprio(p_avaliacao);
  if v.modelo_personalizado is null then
    raise exception 'Escolha um modelo personalizado antes' using errcode = 'P0001';
  end if;
  delete from saude.avaliacao_resposta where avaliacao_id = p_avaliacao and teste_codigo = 'personalizado';
  for r in select * from jsonb_array_elements(coalesce(p_respostas, '[]'::jsonb)) loop
    select c into v_campo from jsonb_array_elements(v.modelo_personalizado -> 'campos') c
     where c ->> 'codigo' = r ->> 'campo';
    if v_campo is null then
      raise exception 'Campo % não pertence ao modelo', r ->> 'campo' using errcode = '22023';
    end if;
    v_valor := (r ->> 'valor')::numeric;
    if (v_valor < (v_campo -> 'faixa' ->> 'min')::numeric or v_valor > (v_campo -> 'faixa' ->> 'max')::numeric)
       and not coalesce((r ->> 'confirmado')::boolean, false) then
      raise exception '% fora da faixa esperada; confirme o valor', v_campo ->> 'rotulo'
        using errcode = 'P0001', hint = 'FORA_DA_FAIXA';
    end if;
    insert into saude.avaliacao_resposta
      (avaliacao_id, teste_codigo, campo_codigo, lado, tentativa, valor, unidade, fora_da_faixa_confirmado)
    values
      (p_avaliacao, 'personalizado', r ->> 'campo', coalesce(r ->> 'lado', ''),
       coalesce((r ->> 'tentativa')::smallint, 1), v_valor, coalesce(v_campo ->> 'unidade', ''),
       coalesce((r ->> 'confirmado')::boolean, false));
    v_campo := null;
  end loop;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'alterar');
end;
$$;

-- ---------------------------------------------------------------------------
-- Avaliação online (A.11): o aluno envia medidas e fotos pelo app; o
-- profissional revisa, converte em avaliação e assina.
-- ---------------------------------------------------------------------------

create table saude.avaliacao_online (
  id             uuid primary key default gen_random_uuid(),
  aluno_id       uuid not null references core.usuario (id) on delete cascade,
  profissional_id uuid not null references core.usuario (id),
  status         text not null default 'enviada' check (status in ('enviada', 'respondida', 'convertida', 'cancelada')),
  instrucoes     text,
  respostas      jsonb not null default '{}'::jsonb,
  fotos          jsonb not null default '[]'::jsonb,
  enviada_em     timestamptz not null default now(),
  respondida_em  timestamptz,
  avaliacao_id   uuid references saude.avaliacao (id)
);
create index avaliacao_online_aluno on saude.avaliacao_online (aluno_id, enviada_em desc);
alter table saude.avaliacao_online enable row level security;
grant all on saude.avaliacao_online to service_role;

-- Campos que o aluno pode informar sozinho (subconjunto da antropometria).
create or replace function saude.campos_online()
returns text[]
language sql immutable set search_path = ''
as $$
  -- Só medidas de um lado (as bilaterais exigem D/E e ficam para a sessão presencial).
  select array['massa', 'perimetro_cintura', 'perimetro_abdomen', 'perimetro_quadril']
$$;

create or replace function saude.enviar_avaliacao_online(p_aluno uuid, p_instrucoes text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform saude.exigir_profissional_do_aluno(p_aluno);
  insert into saude.avaliacao_online (aluno_id, profissional_id, instrucoes)
  values (p_aluno, auth.uid(), nullif(trim(coalesce(p_instrucoes, '')), ''))
  returning id into v_id;
  perform saude.registrar_acesso(p_aluno, 'avaliacao_online', v_id, 'criar');
  return v_id;
end;
$$;

create or replace function saude.responder_avaliacao_online(p_id uuid, p_respostas jsonb, p_fotos jsonb default '[]'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o saude.avaliacao_online;
  k text;
  v_valor numeric;
  v_campo jsonb;
  f jsonb;
begin
  select * into o from saude.avaliacao_online where id = p_id;
  if not found or o.aluno_id <> auth.uid() then
    raise exception 'Avaliação online não encontrada' using errcode = 'P0002';
  end if;
  if o.status not in ('enviada', 'respondida') then
    raise exception 'Esta avaliação online já foi revisada' using errcode = 'P0001';
  end if;
  if not core.tem_consentimento('consentimento_saude') then
    raise exception 'Autorize o tratamento de dados de saúde para enviar' using errcode = 'P0001';
  end if;
  for k in select jsonb_object_keys(coalesce(p_respostas, '{}'::jsonb)) loop
    if k = 'observacoes' then continue; end if;
    if not k = any (saude.campos_online()) then
      raise exception 'Medida não aceita na avaliação online: %', k using errcode = '22023';
    end if;
    v_valor := (p_respostas ->> k)::numeric;
    select c into v_campo from saude.protocolo_teste t, jsonb_array_elements(t.campos) c
     where t.codigo = 'antropometria' and c ->> 'codigo' = k;
    if v_campo is not null and (v_valor < (v_campo -> 'faixa' ->> 'min')::numeric
                                or v_valor > (v_campo -> 'faixa' ->> 'max')::numeric) then
      raise exception '% fora da faixa esperada', v_campo ->> 'rotulo' using errcode = 'P0001';
    end if;
    v_campo := null;
  end loop;
  if jsonb_array_length(coalesce(p_fotos, '[]'::jsonb)) > 0 then
    if not core.tem_consentimento('consentimento_fotos') then
      raise exception 'Autorize fotos de avaliação para enviar fotos' using errcode = 'P0001';
    end if;
    for f in select * from jsonb_array_elements(p_fotos) loop
      if not (f ->> 'path') like auth.uid()::text || '/fotos/%'
         or not (f ->> 'vista') = any (array['anterior', 'posterior', 'lateral_direita', 'lateral_esquerda']) then
        raise exception 'Foto inválida' using errcode = '22023';
      end if;
    end loop;
  end if;
  update saude.avaliacao_online
     set respostas = coalesce(p_respostas, '{}'::jsonb), fotos = coalesce(p_fotos, '[]'::jsonb),
         status = 'respondida', respondida_em = now()
   where id = p_id;
  perform saude.registrar_acesso(o.aluno_id, 'avaliacao_online', p_id, 'alterar');
end;
$$;

create or replace function saude.listar_avaliacoes_online(p_aluno uuid default null)
returns setof saude.avaliacao_online
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'avaliacao_online', null, 'ler');
  return query select * from saude.avaliacao_online where aluno_id = v_aluno order by enviada_em desc;
end;
$$;

create or replace function saude.converter_avaliacao_online(p_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  o saude.avaliacao_online;
  v_id uuid;
  k text;
  f jsonb;
  v_antropo saude.protocolo_teste;
begin
  select * into o from saude.avaliacao_online where id = p_id;
  if not found then
    raise exception 'Avaliação online não encontrada' using errcode = 'P0002';
  end if;
  perform saude.exigir_profissional_do_aluno(o.aluno_id);
  if o.status <> 'respondida' then
    raise exception 'O aluno ainda não respondeu' using errcode = 'P0001';
  end if;
  v_id := saude.criar_avaliacao(o.aluno_id, null, 'online', null);
  select * into v_antropo from saude.protocolo_teste where codigo = 'antropometria' and ativo;
  if found then
    for k in select jsonb_object_keys(o.respostas) loop
      continue when k = 'observacoes';
      insert into saude.avaliacao_resposta (avaliacao_id, teste_codigo, campo_codigo, valor, unidade)
      select v_id, 'antropometria', k, (o.respostas ->> k)::numeric, coalesce(c ->> 'unidade', '')
        from jsonb_array_elements(v_antropo.campos) c where c ->> 'codigo' = k;
    end loop;
  end if;
  if o.respostas ? 'observacoes' then
    update saude.avaliacao set observacoes = 'Relato do aluno: ' || (o.respostas ->> 'observacoes') where id = v_id;
  end if;
  for f in select * from jsonb_array_elements(o.fotos) loop
    insert into saude.foto_avaliacao (avaliacao_id, aluno_id, vista, path, enviada_por)
    values (v_id, o.aluno_id, f ->> 'vista', f ->> 'path', o.aluno_id);
  end loop;
  update saude.avaliacao_online set status = 'convertida', avaliacao_id = v_id where id = p_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Compartilhamento por link temporário (só avaliação assinada, sem fotos)
-- ---------------------------------------------------------------------------

create table saude.compartilhamento (
  id           uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references saude.avaliacao (id) on delete cascade,
  token_hash   bytea not null unique,
  criado_por   uuid not null references core.usuario (id),
  criado_em    timestamptz not null default now(),
  expira_em    timestamptz not null,
  revogado_em  timestamptz,
  acessos      integer not null default 0
);
alter table saude.compartilhamento enable row level security;
grant all on saude.compartilhamento to service_role;

-- Titular ou profissional do aluno, e a avaliação precisa estar assinada.
create or replace function saude.exigir_acesso_assinada(p_avaliacao uuid)
returns saude.avaliacao
language plpgsql stable security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  select * into v from saude.avaliacao where id = p_avaliacao;
  if not found then
    raise exception 'Avaliação não encontrada' using errcode = 'P0002';
  end if;
  if v.aluno_id <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v.aluno_id);
  end if;
  if v.status <> 'assinada' then
    raise exception 'Só avaliações assinadas podem ser compartilhadas ou exportadas' using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke execute on function saude.exigir_acesso_assinada(uuid) from public, anon, authenticated;

create or replace function saude.criar_compartilhamento(p_avaliacao uuid, p_horas integer default 72)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  v := saude.exigir_acesso_assinada(p_avaliacao);
  if p_horas not between 1 and 168 then
    raise exception 'O link vale de 1 hora a 7 dias' using errcode = '22023';
  end if;
  insert into saude.compartilhamento (avaliacao_id, token_hash, criado_por, expira_em)
  values (p_avaliacao, sha256(convert_to(v_token, 'UTF8')), auth.uid(), now() + make_interval(hours => p_horas));
  perform saude.registrar_acesso(v.aluno_id, 'compartilhamento', p_avaliacao, 'exportar');
  return v_token;
end;
$$;

create or replace function saude.listar_compartilhamentos(p_avaliacao uuid)
returns table (id uuid, criado_em timestamptz, expira_em timestamptz, revogado_em timestamptz, acessos integer)
language plpgsql security definer set search_path = ''
as $$
begin
  perform saude.exigir_acesso_assinada(p_avaliacao);
  return query select c.id, c.criado_em, c.expira_em, c.revogado_em, c.acessos
                 from saude.compartilhamento c where c.avaliacao_id = p_avaliacao order by c.criado_em desc;
end;
$$;

create or replace function saude.revogar_compartilhamento(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_av uuid;
begin
  select avaliacao_id into v_av from saude.compartilhamento where id = p_id;
  if not found then
    raise exception 'Link não encontrado' using errcode = 'P0002';
  end if;
  perform saude.exigir_acesso_assinada(v_av);
  update saude.compartilhamento set revogado_em = now() where id = p_id and revogado_em is null;
end;
$$;

-- Dados do catálogo necessários para montar o resumo (nomes, fórmulas, tabelas aprovadas).
create or replace function saude.catalogo_resumo()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'testes', coalesce((select jsonb_agg(jsonb_build_object('codigo', t.codigo, 'nome', t.nome, 'bloco', t.bloco,
                          'campos', t.campos, 'derivadas', t.derivadas, 'referencia', t.referencia))
                        from saude.protocolo_teste t), '[]'::jsonb),
    'protocolos', coalesce((select jsonb_agg(jsonb_build_object('codigo', p.codigo, 'nome', p.nome, 'referencia', p.referencia))
                            from saude.protocolo_composicao p), '[]'::jsonb),
    'tabelas', coalesce((select jsonb_agg(jsonb_build_object('codigo', n.codigo, 'indicador', n.indicador, 'fonte', n.fonte,
                          'aprovadaPor', n.aprovado_por, 'faixas', n.faixas))
                         from saude.tabela_normativa n where n.aprovado_por is not null), '[]'::jsonb)
  )
$$;
revoke execute on function saude.catalogo_resumo() from public, anon;

-- Leitura pelo link: sem login. Só resultados e medidas; sem fotos, anexos ou anamnese.
create or replace function saude.ler_compartilhado(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c saude.compartilhamento;
  v saude.avaliacao;
  r jsonb;
begin
  select * into c from saude.compartilhamento
   where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
  if not found or c.revogado_em is not null or c.expira_em < now() then
    raise exception 'Link inválido ou expirado' using errcode = 'P0002';
  end if;
  select * into v from saude.avaliacao where id = c.avaliacao_id and status = 'assinada';
  if not found then
    raise exception 'Link inválido ou expirado' using errcode = 'P0002';
  end if;
  update saude.compartilhamento set acessos = acessos + 1 where id = c.id;
  -- O acesso pelo link fica no log em nome de quem criou o link.
  insert into saude.log_acesso_saude (ator_id, titular_id, recurso, recurso_id, acao)
  values (c.criado_por, v.aluno_id, 'compartilhamento', c.id, 'ler');
  select jsonb_build_object(
    'aluno_nome', (select nome from core.usuario where id = v.aluno_id),
    'sexo', v.sexo, 'idade', v.idade, 'origem', v.origem, 'versao', v.versao,
    'assinada_em', v.assinada_em, 'assinatura_nome', v.assinatura_nome, 'assinatura_cref', v.assinatura_cref,
    'intervalo_reavaliacao_dias', v.intervalo_reavaliacao_dias,
    'conversao_densidade', v.conversao_densidade, 'modelo_personalizado', v.modelo_personalizado,
    'postural', v.postural, 'expira_em', c.expira_em,
    'respostas', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id') from saude.avaliacao_resposta x
                            where x.avaliacao_id = v.id), '[]'::jsonb),
    'resultados', coalesce((select jsonb_agg(to_jsonb(x) - 'avaliacao_id') from saude.avaliacao_resultado x
                             where x.avaliacao_id = v.id), '[]'::jsonb),
    'catalogo', saude.catalogo_resumo()
  ) into r;
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Evolução: medidas e resultados de todas as avaliações assinadas
-- ---------------------------------------------------------------------------

create or replace function saude.serie_evolucao(p_aluno uuid default null)
returns table (avaliacao_id uuid, data timestamptz, tipo text, codigo text, protocolo_codigo text,
               lado text, valor numeric, unidade text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'avaliacao', null, 'ler');
  return query
  select a.id, a.assinada_em, 'medida'::text, x.campo_codigo, x.teste_codigo, x.lado, avg(x.valor), max(x.unidade)
    from saude.avaliacao a join saude.avaliacao_resposta x on x.avaliacao_id = a.id
   where a.aluno_id = v_aluno and a.status = 'assinada'
   group by a.id, a.assinada_em, x.campo_codigo, x.teste_codigo, x.lado
  union all
  select a.id, a.assinada_em, 'resultado'::text, r.codigo, r.protocolo_codigo, ''::text, r.valor, r.unidade
    from saude.avaliacao a join saude.avaliacao_resultado r on r.avaliacao_id = a.id
   where a.aluno_id = v_aluno and a.status = 'assinada'
   order by 2;
end;
$$;

-- Fotos de todas as avaliações assinadas (antes e depois).
create or replace function saude.fotos_do_aluno(p_aluno uuid default null)
returns table (avaliacao_id uuid, data timestamptz, vista text, path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_aluno uuid := coalesce(p_aluno, auth.uid());
begin
  if v_aluno <> auth.uid() then
    perform saude.exigir_profissional_do_aluno(v_aluno);
  end if;
  perform saude.registrar_acesso(v_aluno, 'foto_avaliacao', null, 'ler');
  return query
  select a.id, a.assinada_em, f.vista, f.path
    from saude.avaliacao a join saude.foto_avaliacao f on f.avaliacao_id = a.id
   where a.aluno_id = v_aluno and a.status = 'assinada'
   order by a.assinada_em, f.enviada_em;
end;
$$;

-- Registro de exportação (PDF) no log.
create or replace function saude.registrar_exportacao(p_avaliacao uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v saude.avaliacao;
begin
  v := saude.exigir_acesso_assinada(p_avaliacao);
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'exportar');
end;
$$;

-- ---------------------------------------------------------------------------
-- Correção e leitura: incluem anexos, intervalo e modelo personalizado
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
     intervalo_reavaliacao_dias, modelo_personalizado,
     versao, versao_anterior_id, motivo_correcao, motor_versao, criada_em)
  values
    (v.aluno_id, auth.uid(), v.origem, v.bateria_codigo, v.protocolos_composicao, v.conversao_densidade,
     v.anamnese_envio_id, v.anamnese, v.postural, v.sexo, v.idade, v.meta_percentual_gordura, v.observacoes,
     v.intervalo_reavaliacao_dias, v.modelo_personalizado,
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
  insert into saude.anexo (avaliacao_id, aluno_id, tipo, nome, path, enviado_por, enviado_em)
  select v_id, aluno_id, tipo, nome, path, enviado_por, enviado_em from saude.anexo where avaliacao_id = p_avaliacao;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', v_id, 'criar');
  return v_id;
end;
$$;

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
                         from saude.foto_avaliacao f where f.avaliacao_id = v.id), '[]'::jsonb),
    'anexos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'nome', x.nome, 'path', x.path,
                                  'enviado_em', x.enviado_em) order by x.enviado_em)
                          from saude.anexo x where x.avaliacao_id = v.id), '[]'::jsonb)
  ) into r;
  perform saude.registrar_acesso(v.aluno_id, 'avaliacao', p_avaliacao, 'ler');
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on function
  saude.registrar_anexo(uuid, text, text, text), saude.remover_anexo(uuid),
  saude.definir_reavaliacao(uuid, integer), saude.proxima_reavaliacao(uuid),
  saude.validar_campos_modelo(jsonb), saude.salvar_modelo_personalizado(uuid, text, text, jsonb, boolean),
  saude.usar_modelo_personalizado(uuid, uuid), saude.salvar_personalizado(uuid, jsonb),
  saude.campos_online(), saude.enviar_avaliacao_online(uuid, text),
  saude.responder_avaliacao_online(uuid, jsonb, jsonb), saude.listar_avaliacoes_online(uuid),
  saude.converter_avaliacao_online(uuid), saude.criar_compartilhamento(uuid, integer),
  saude.listar_compartilhamentos(uuid), saude.revogar_compartilhamento(uuid),
  saude.ler_compartilhado(text), saude.serie_evolucao(uuid), saude.fotos_do_aluno(uuid),
  saude.registrar_exportacao(uuid)
from public;
revoke execute on all functions in schema saude from anon;

grant execute on function
  saude.registrar_anexo(uuid, text, text, text), saude.remover_anexo(uuid),
  saude.definir_reavaliacao(uuid, integer), saude.proxima_reavaliacao(uuid),
  saude.salvar_modelo_personalizado(uuid, text, text, jsonb, boolean),
  saude.usar_modelo_personalizado(uuid, uuid), saude.salvar_personalizado(uuid, jsonb),
  saude.campos_online(), saude.enviar_avaliacao_online(uuid, text),
  saude.responder_avaliacao_online(uuid, jsonb, jsonb), saude.listar_avaliacoes_online(uuid),
  saude.converter_avaliacao_online(uuid), saude.criar_compartilhamento(uuid, integer),
  saude.listar_compartilhamentos(uuid), saude.revogar_compartilhamento(uuid),
  saude.serie_evolucao(uuid), saude.fotos_do_aluno(uuid), saude.registrar_exportacao(uuid),
  saude.catalogo_resumo(), saude.corrigir_avaliacao(uuid, text), saude.ler_avaliacao(uuid)
to authenticated;
-- O link funciona sem login.
grant execute on function saude.ler_compartilhado(text) to anon, authenticated;
grant usage on schema saude to anon;

-- Storage: anexos seguem a mesma regra de pasta do aluno (política saude_enviar);
-- apagar anexos: profissional responsável.
do $$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  execute 'drop policy if exists saude_apagar_anexos on storage.objects';
  execute $p$
    create policy saude_apagar_anexos on storage.objects for delete to authenticated
    using (
      bucket_id = 'saude' and (storage.foldername(name))[2] = 'anexos'
      and core.eh_profissional_ativo() and core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid)
    )
  $p$;
end $$;
