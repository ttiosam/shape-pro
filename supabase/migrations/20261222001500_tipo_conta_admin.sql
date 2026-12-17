-- Meu Shape: o administrador escolhe o tipo de conta de uma pessoa num só passo.
--
-- Pedido de Sam (2026-12-17): ficou confuso trocar alguém para profissional de
-- educação física ou médico. Antes era preciso combinar "papel" (Usuários),
-- "liberar acesso" e "status do registro" (Profissionais). Agora o admin escolhe
-- o tipo de conta (aluno, educador físico com CREF, médico com CRM,
-- fisioterapeuta com CREFITO, nutricionista com CRN, profissional sem registro,
-- nutricionista parceiro, atendente ou administrador) e, quando for o caso,
-- informa o registro. O registro informado pelo admin já fica conferido (ativo).

create or replace function core.definir_tipo_conta(
  p_usuario  uuid,
  p_tipo     text,
  p_registro text default null,
  p_uf       text default null,
  p_motivo   text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_registro text := upper(trim(coalesce(p_registro, '')));
  v_uf       text := upper(trim(coalesce(p_uf, '')));
  v_motivo   text := trim(coalesce(p_motivo, ''));
  v_papel    core.papel;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  if not exists (select 1 from core.usuario where id = p_usuario) then
    raise exception 'Usuário não encontrado' using errcode = 'P0002';
  end if;
  if p_tipo not in ('cliente', 'CREF', 'CRM', 'CREFITO', 'CRN', 'LIBERADO_ADMIN', 'nutricionista', 'atendente', 'admin') then
    raise exception 'Tipo de conta inválido: %', p_tipo using errcode = 'P0001';
  end if;
  if p_usuario = auth.uid() and p_tipo <> 'admin' then
    raise exception 'O admin não pode remover o próprio papel de admin' using errcode = 'P0001';
  end if;

  if p_tipo in ('CREF', 'CRM', 'CREFITO', 'CRN') then
    if p_tipo = 'CREF' and v_registro !~ '^[0-9]{1,6}-[GP]$' then
      raise exception 'CREF no formato 000000-G (ou -P)' using errcode = 'P0001';
    end if;
    if p_tipo <> 'CREF' and v_registro !~ '^[0-9]{1,7}(-[A-Z]{1,2})?$' then
      raise exception 'Número do % só com números (sufixo opcional, ex.: 12345 ou 12345-A)', p_tipo using errcode = 'P0001';
    end if;
    if v_uf !~ '^[A-Z]{2}$' then
      raise exception 'Informe a UF do registro (ex.: CE)' using errcode = 'P0001';
    end if;
    if exists (select 1 from core.profissional
                where conselho = p_tipo and cref = v_registro and cref_uf = v_uf and usuario_id <> p_usuario) then
      raise exception 'Este registro já está em outra conta' using errcode = 'P0001';
    end if;
    insert into core.profissional (usuario_id, conselho, cref, cref_uf, liberado_motivo, cref_status, verificado_por, verificado_em)
    values (p_usuario, p_tipo, v_registro, v_uf, null, 'ativo', auth.uid(), now())
    on conflict (usuario_id) do update
      set conselho = excluded.conselho, cref = excluded.cref, cref_uf = excluded.cref_uf,
          liberado_motivo = null, cref_status = 'ativo', verificado_por = auth.uid(), verificado_em = now();
    v_papel := 'profissional';
  elsif p_tipo = 'LIBERADO_ADMIN' then
    if length(v_motivo) < 3 then
      raise exception 'Informe o motivo da liberação' using errcode = 'P0001';
    end if;
    insert into core.profissional (usuario_id, conselho, cref, cref_uf, liberado_motivo, cref_status, verificado_por, verificado_em)
    values (p_usuario, 'LIBERADO_ADMIN', null, null, v_motivo, 'ativo', auth.uid(), now())
    on conflict (usuario_id) do update
      set conselho = 'LIBERADO_ADMIN', cref = null, cref_uf = null, liberado_motivo = v_motivo,
          cref_status = 'ativo', verificado_por = auth.uid(), verificado_em = now();
    v_papel := 'profissional';
  else
    v_papel := p_tipo::core.papel;
  end if;

  update core.usuario set papel = v_papel, atualizado_em = now() where id = p_usuario;

  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id, detalhes)
  values (auth.uid(), 'definir_tipo_conta', 'usuario', p_usuario,
          jsonb_strip_nulls(jsonb_build_object('tipo', p_tipo, 'registro', nullif(v_registro, ''),
                                               'uf', nullif(v_uf, ''), 'motivo', nullif(v_motivo, ''))));
end;
$$;

revoke execute on function core.definir_tipo_conta(uuid, text, text, text, text) from public, anon;
grant execute on function core.definir_tipo_conta(uuid, text, text, text, text) to authenticated;
