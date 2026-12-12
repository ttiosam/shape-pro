-- Bucket privado para documentos e fotos da área de saúde (liberações médicas,
-- laudos, fotos de avaliação). Caminho: <aluno_id>/<tipo>/<arquivo>.
-- Só é aplicado onde o Supabase Storage existe (não nos testes em Postgres puro).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets não existe; bucket de saúde não criado';
    return;
  end if;

  insert into storage.buckets (id, name, public)
  values ('saude', 'saude', false)
  on conflict (id) do nothing;

  execute $p$
    create policy saude_ler on storage.objects for select to authenticated
    using (
      bucket_id = 'saude' and (
        (storage.foldername(name))[1] = auth.uid()::text
        or core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid)
      )
    )
  $p$;
  execute $p$
    create policy saude_enviar on storage.objects for insert to authenticated
    with check (
      bucket_id = 'saude' and (
        (storage.foldername(name))[1] = auth.uid()::text
        or (core.eh_profissional_ativo() and core.eh_profissional_do_aluno(((storage.foldername(name))[1])::uuid))
      )
    )
  $p$;
end $$;
