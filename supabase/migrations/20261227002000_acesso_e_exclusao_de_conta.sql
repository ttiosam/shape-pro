-- Meu Shape: cliente que perdeu a senha e conta criada por engano.
--
-- Pedido de Sam (2026-12-26): um cliente se cadastrou, esqueceu a senha e não
-- conseguia entrar. Senhas não podem ser lidas por ninguém, então o admin ganha
-- duas saídas na página da pessoa:
--   * gerar um link para o próprio cliente criar outra senha (o link sai do
--     Supabase Auth; aqui ficam a permissão e o registro na auditoria);
--   * excluir de vez uma conta que ainda não tem movimento. Conta com movimento
--     continua no caminho da LGPD (core.executar_exclusao), que preserva o
--     financeiro.

-- Barra quem não é admin e protege as contas de administrador.
create or replace function core.exigir_admin_sobre_conta(p_usuario uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_papel core.papel;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  select papel into v_papel from core.usuario where id = p_usuario;
  if v_papel is null then
    raise exception 'Usuário não encontrado' using errcode = 'P0002';
  end if;
  if v_papel = 'admin' then
    raise exception 'Não disponível para contas de administrador' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function core.autorizar_link_senha(p_usuario uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform core.exigir_admin_sobre_conta(p_usuario);
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id)
  values (auth.uid(), 'gerar_link_senha', 'usuario', p_usuario);
end;
$$;

-- Lista o que impede a exclusão direta. Percorre todas as chaves estrangeiras
-- que apontam para a pessoa, então uma tabela criada no futuro já conta como
-- movimento até alguém decidir o contrário na lista `v_ignorar`.
create or replace function core.movimento_da_conta(p_usuario uuid)
returns text[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  -- Nasce com o cadastro ou é preenchido sozinho pelo app: não é movimento.
  v_ignorar constant text[] := array[
    'core.consentimento.usuario_id',
    'core.profissional.usuario_id',
    'core.vinculo_aluno_profissional.aluno_id',
    'core.vinculo_avaliador.aluno_id',
    'core.atendente_loja.usuario_id',
    'engajamento.notificacao.usuario_id',
    'engajamento.inscricao_push.usuario_id',
    'engajamento.config_social.usuario_id',
    'engajamento.codigo_indicacao.usuario_id',
    'engajamento.status_retencao.aluno_id',
    'engajamento.historico_retencao.aluno_id',
    'loja.cartao_membro.usuario_id'];
  v_achados text[] := '{}';
  v_tem     boolean;
  r         record;
begin
  if not core.eh_admin() then
    raise exception 'Apenas administradores' using errcode = '42501';
  end if;
  for r in
    select n.nspname as esquema, c.relname as tabela, a.attname as coluna
      from pg_catalog.pg_constraint k
      join pg_catalog.pg_class c on c.oid = k.conrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f'
       and k.confrelid in ('core.usuario'::regclass, 'core.profissional'::regclass)
       and not (n.nspname || '.' || c.relname || '.' || a.attname) = any (v_ignorar)
  loop
    -- Em core.usuario a coluna pode apontar para a própria linha (loja de referência).
    execute format('select exists (select 1 from %I.%I where %I = $1 %s)', r.esquema, r.tabela, r.coluna,
                   case when r.esquema = 'core' and r.tabela = 'usuario' then 'and id <> $1' else '' end)
      into v_tem using p_usuario;
    if v_tem then
      v_achados := v_achados || case
        when r.tabela in ('assinatura', 'credito_avaliacao', 'cliente_gateway') then 'plano ou pagamento'
        when r.tabela = 'pedido_exclusao' then 'pedido de exclusão (LGPD)'
        when r.coluna in ('profissional_id', 'nutricionista_id') then 'atendimento a alunos'
        when r.esquema = 'saude' and r.tabela in ('programa_treino', 'execucao_treino', 'feedback_treino') then 'treinos'
        when r.esquema = 'saude' then 'anamnese ou avaliação'
        when r.tabela in ('ledger_coins', 'ledger_xp', 'participacao_desafio', 'indicacao', 'bloqueio_pontos') then 'pontos, desafios ou indicações'
        when r.tabela in ('post', 'comentario', 'reacao', 'denuncia', 'membro_comunidade', 'comunidade') then 'comunidade'
        when r.tabela in ('conversa', 'mensagem') then 'mensagens'
        when r.tabela = 'agenda_evento' then 'agenda'
        when r.esquema = 'loja' then 'loja e temporadas'
        else 'outros registros no app'
      end;
    end if;
  end loop;
  return (select coalesce(array_agg(distinct x order by x), '{}') from unnest(v_achados) x);
end;
$$;

-- Apaga o login e, em cascata, o cadastro. O e-mail fica livre para um novo cadastro.
create or replace function core.excluir_conta_sem_movimento(p_usuario uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_movimento text[];
begin
  perform core.exigir_admin_sobre_conta(p_usuario);
  -- Trava a linha: nada novo pode ser ligado à pessoa entre a conferência e a exclusão.
  perform 1 from core.usuario where id = p_usuario for update;
  v_movimento := core.movimento_da_conta(p_usuario);
  if cardinality(v_movimento) > 0 then
    raise exception 'Esta conta já tem movimento: %', array_to_string(v_movimento, ', ') using errcode = 'P0001';
  end if;
  delete from auth.users where id = p_usuario;
  -- Sem nome nem e-mail: a auditoria não guarda dados de quem saiu.
  insert into core.log_auditoria (ator_id, acao, alvo_tipo, alvo_id)
  values (auth.uid(), 'excluir_conta_sem_movimento', 'usuario', p_usuario);
end;
$$;

revoke execute on function
  core.exigir_admin_sobre_conta(uuid), core.autorizar_link_senha(uuid),
  core.movimento_da_conta(uuid), core.excluir_conta_sem_movimento(uuid)
from public, anon;
grant execute on function
  core.autorizar_link_senha(uuid), core.movimento_da_conta(uuid), core.excluir_conta_sem_movimento(uuid)
to authenticated;
