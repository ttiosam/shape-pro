-- Foto de perfil (opcional), escolhida no cadastro ou depois no perfil.
-- O arquivo fica no bucket público "avatares", em <usuario_id>/<arquivo>.
-- A foto de perfil não é dado de saúde: aparece no perfil e na comunidade.

alter table core.usuario add column avatar_path text;

alter table core.usuario add constraint usuario_avatar_na_pasta_propria
  check (avatar_path is null or avatar_path like id::text || '/%');

comment on column core.usuario.avatar_path is
  'Caminho da foto de perfil no bucket público "avatares" (<usuario_id>/<arquivo>).';

grant update (avatar_path) on core.usuario to authenticated;

-- Bucket e políticas só onde o Supabase Storage existe (não nos testes em Postgres puro).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets não existe; bucket de avatares não criado';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatares', 'avatares', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = true,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  execute $p$
    create policy avatares_enviar on storage.objects for insert to authenticated
    with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
  execute $p$
    create policy avatares_trocar on storage.objects for update to authenticated
    using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
  execute $p$
    create policy avatares_apagar on storage.objects for delete to authenticated
    using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text)
  $p$;
end $$;

-- Exclusão LGPD: o cadastro anonimizado perde a foto (o servidor apaga os
-- arquivos da pasta do titular no bucket "avatares").
create or replace function core.limpar_avatar_na_exclusao()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_setting('shape.exclusao_lgpd', true) = 'on' then
    new.avatar_path := null;
  end if;
  return new;
end;
$$;

create trigger usuario_limpar_avatar_na_exclusao before update on core.usuario
  for each row execute function core.limpar_avatar_na_exclusao();
