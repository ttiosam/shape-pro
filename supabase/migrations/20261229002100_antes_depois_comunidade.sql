-- Antes e depois nas comunidades: o admin liga a opção em cada comunidade e o
-- membro publica uma imagem montada no próprio aparelho, com a marca.
--
-- Regras de privacidade:
--   * As fotos originais nunca saem do aparelho. Só a imagem pronta é enviada, e
--     só quando a pessoa toca em publicar e autoriza.
--   * A imagem fica em bucket privado: só abre para quem pode ver o post.
--   * Apagar o post tira o acesso na hora; o servidor também apaga o arquivo.

alter table engajamento.comunidade add column antes_depois boolean not null default false;
comment on column engajamento.comunidade.antes_depois is
  'Ligado pelo admin: membros podem publicar imagem de antes e depois.';

alter table engajamento.post
  add column imagem_path text,
  add column imagem_autorizada_em timestamptz;
comment on column engajamento.post.imagem_path is
  'Arquivo no bucket privado "comunidade" (<autor_id>/<arquivo>).';

alter table engajamento.post drop constraint post_tipo_check;
alter table engajamento.post drop constraint post_check1;
alter table engajamento.post
  add constraint post_tipo_check check (tipo in ('texto', 'conquista', 'antes_depois')),
  add constraint post_texto_obrigatorio check (tipo <> 'texto' or length(trim(coalesce(texto, ''))) >= 1),
  add constraint post_imagem check (
    (tipo = 'antes_depois') = (imagem_path is not null)
    and (imagem_path is null) = (imagem_autorizada_em is null)
    and (imagem_path is null or (imagem_path like autor_id::text || '/%' and comunidade_id is not null)));
create unique index post_imagem_unica on engajamento.post (imagem_path) where imagem_path is not null;

alter table engajamento.denuncia drop constraint denuncia_motivo_check;
alter table engajamento.denuncia add constraint denuncia_motivo_check
  check (motivo in ('ofensivo', 'spam', 'saude', 'imagem', 'outro'));

create or replace function engajamento.publicar_antes_depois(
  p_comunidade uuid, p_imagem text, p_autorizo boolean, p_texto text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if p_autorizo is not true then
    raise exception 'Autorize a publicação da imagem para continuar' using errcode = '22023';
  end if;
  if not engajamento.eh_membro(p_comunidade) then
    raise exception 'Entre na comunidade para publicar nela' using errcode = '42501';
  end if;
  if not exists (select 1 from engajamento.comunidade where id = p_comunidade and ativa and antes_depois) then
    raise exception 'O antes e depois não está ligado nesta comunidade' using errcode = '42501';
  end if;
  if p_imagem is null or p_imagem not like auth.uid()::text || '/%' then
    raise exception 'Imagem inválida' using errcode = '22023';
  end if;
  insert into engajamento.post (autor_id, comunidade_id, tipo, texto, imagem_path, imagem_autorizada_em)
  values (auth.uid(), p_comunidade, 'antes_depois', nullif(left(trim(coalesce(p_texto, '')), 1000), ''), p_imagem, now())
  returning id into v_id;
  return v_id;
end;
$$;

-- Quem abre o arquivo: o dono, ou quem pode ver o post em que ele está.
create or replace function engajamento.pode_ver_imagem(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
     and (p_path like auth.uid()::text || '/%'
          or exists (select 1 from engajamento.post p
                      where p.imagem_path = p_path
                        and engajamento.pode_ver_post(p.comunidade_id, p.autor_id, p.oculto)))
$$;

revoke execute on function
  engajamento.publicar_antes_depois(uuid, text, boolean, text), engajamento.pode_ver_imagem(text)
  from public, anon;
grant execute on function
  engajamento.publicar_antes_depois(uuid, text, boolean, text), engajamento.pode_ver_imagem(text)
  to authenticated;

-- Bucket e políticas só onde o Supabase Storage existe (não nos testes em Postgres puro).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets não existe; bucket da comunidade não criado';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('comunidade', 'comunidade', false, 3145728, array['image/jpeg'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute $p$
    create policy comunidade_imagem_ver on storage.objects for select to authenticated
    using (bucket_id = 'comunidade' and engajamento.pode_ver_imagem(name))
  $p$;
  execute $p$
    create policy comunidade_imagem_enviar on storage.objects for insert to authenticated
    with check (bucket_id = 'comunidade' and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
  execute $p$
    create policy comunidade_imagem_apagar on storage.objects for delete to authenticated
    using (bucket_id = 'comunidade' and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
end $$;
