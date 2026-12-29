-- O admin publica o antes e depois de um cliente que ainda não tem conta. No feed
-- o post sai em nome da moderação, sem nome nem foto de quem publicou.
--
-- A foto é de outra pessoa: publicar exige declarar a autorização dela, e o nome
-- fica registrado só para a administração (achar e apagar se a pessoa pedir).

alter table engajamento.post
  add column da_moderacao boolean not null default false,
  add constraint post_moderacao check (not da_moderacao or tipo = 'antes_depois');
comment on column engajamento.post.da_moderacao is
  'Resultado de cliente publicado pelo admin: aparece como "Postado pelo moderador da comunidade".';

create table engajamento.post_cliente (
  post_id        uuid primary key references engajamento.post (id) on delete cascade,
  nome           text not null check (length(trim(nome)) between 3 and 120),
  autorizado_em  timestamptz not null default now()
);
comment on table engajamento.post_cliente is
  'Quem aparece no resultado publicado pelo admin e quando a autorização foi declarada. Só o admin lê.';
alter table engajamento.post_cliente enable row level security;
revoke all on engajamento.post_cliente from public, anon, authenticated;
grant select on engajamento.post_cliente to authenticated;
grant all on engajamento.post_cliente to service_role;
create policy post_cliente_admin on engajamento.post_cliente for select to authenticated
  using (core.eh_admin());

create or replace function engajamento.publicar_resultado_cliente(
  p_comunidade uuid, p_imagem text, p_cliente text, p_autorizado boolean, p_texto text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not core.eh_admin() then
    raise exception 'Só o administrador publica resultado de cliente' using errcode = '42501';
  end if;
  if p_autorizado is not true then
    raise exception 'Confirme a autorização do cliente para continuar' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_cliente, ''))) not between 3 and 120 then
    raise exception 'Informe o nome do cliente' using errcode = '22023';
  end if;
  if not exists (select 1 from engajamento.comunidade where id = p_comunidade and ativa and antes_depois) then
    raise exception 'O antes e depois não está ligado nesta comunidade' using errcode = '42501';
  end if;
  if p_imagem is null or p_imagem not like auth.uid()::text || '/%' then
    raise exception 'Imagem inválida' using errcode = '22023';
  end if;
  insert into engajamento.post (autor_id, comunidade_id, tipo, texto, imagem_path, imagem_autorizada_em, da_moderacao)
  values (auth.uid(), p_comunidade, 'antes_depois', nullif(left(trim(coalesce(p_texto, '')), 1000), ''), p_imagem, now(), true)
  returning id into v_id;
  insert into engajamento.post_cliente (post_id, nome) values (v_id, trim(p_cliente));
  return v_id;
end;
$$;

-- O retorno ganha colunas, então a função precisa ser recriada.
drop function engajamento.feed(uuid, timestamptz, integer, uuid);
create function engajamento.feed(p_comunidade uuid default null, p_antes timestamptz default null,
                                 p_limite integer default 20, p_post uuid default null)
returns table (id uuid, autor_id uuid, autor_nome text, autor_avatar text, autor_nivel text,
               comunidade_id uuid, comunidade_nome text, tipo text, texto text, conquista jsonb,
               oculto boolean, criado_em timestamptz, reacoes bigint, comentarios bigint, reagi boolean,
               da_moderacao boolean, posso_levar boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.autor_id,
         case when p.da_moderacao then 'Moderador da comunidade' else u.nome end,
         case when not p.da_moderacao then u.avatar_path end,
         case when not p.da_moderacao then engajamento.nivel(engajamento.xp_total(u.id)) end,
         p.comunidade_id, c.nome, p.tipo, p.texto, p.conquista, p.oculto, p.criado_em,
         (select count(*) from engajamento.reacao r where r.post_id = p.id),
         (select count(*) from engajamento.comentario m where m.post_id = p.id and not m.oculto),
         exists (select 1 from engajamento.reacao r where r.post_id = p.id and r.usuario_id = auth.uid()),
         p.da_moderacao,
         -- Levar a imagem para fora do app: quem publicou ou, no resultado de cliente, quem modera.
         p.tipo = 'antes_depois'
           and (p.autor_id = auth.uid() or (p.da_moderacao and engajamento.modera(p.comunidade_id)))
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

revoke execute on function
  engajamento.publicar_resultado_cliente(uuid, text, text, boolean, text),
  engajamento.feed(uuid, timestamptz, integer, uuid)
  from public, anon;
grant execute on function
  engajamento.publicar_resultado_cliente(uuid, text, text, boolean, text),
  engajamento.feed(uuid, timestamptz, integer, uuid)
  to authenticated;
