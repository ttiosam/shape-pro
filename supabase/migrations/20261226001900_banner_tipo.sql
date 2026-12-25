-- Banner do Início: o admin escolhe entre o trecho em vídeo e a imagem.
-- Com "video" escolhido e nenhum trecho enviado, o app mostra a imagem.
alter table loja.temporada add column banner_tipo text not null default 'video' check (banner_tipo in ('video', 'imagem'));

create or replace function loja.ver_temporada(p_temporada uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  t loja.temporada;
begin
  if u is null then
    raise exception 'Entre na sua conta' using errcode = '42501';
  end if;
  if p_temporada is not null then
    select * into t from loja.temporada where id = p_temporada and (status = 'publicada' or core.eh_admin());
  else
    select * into t from loja.temporada where status = 'publicada' and fim >= loja.hoje() order by inicio limit 1;
  end if;
  if t.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'chamada', t.chamada, 'inicio', t.inicio, 'fim', t.fim,
    'status', t.status, 'hoje', loja.hoje(), 'banner_path', t.banner_path, 'banner_video_path', case when t.banner_tipo = 'video' then t.banner_video_path end, 'capa_path', t.capa_path,
    'selo_path', t.selo_path, 'video_path', t.video_path, 'video_youtube', t.video_youtube, 'video_capa_path', t.video_capa_path,
    'missoes', jsonb_build_object(
      'treinos_meta', t.missao_treinos, 'treinos', engajamento.treinos_no_periodo(u, t.inicio, t.fim),
      'semanas_meta', t.missao_semanas, 'semanas', loja.semanas_na_meta(u, t.inicio, t.fim)),
    'selo_em', (select conquistado_em from loja.selo_temporada where temporada_id = t.id and usuario_id = u),
    'conteudos', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'texto', c.texto, 'imagem_path', c.imagem_path,
               'quando', c.quando, 'onde', c.onde, 'link_url', c.link_url, 'link_texto', c.link_texto) order by c.ordem, c.criado_em)
        from loja.conteudo_temporada c where c.temporada_id = t.id), '[]'::jsonb),
    'produtos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'foto_path', p.foto_path, 'preco_centavos', p.preco_centavos,
        'abre_geral', p.abre_geral, 'abre_para_mim', loja.abre_em(p.id, u),
        'aberto', coalesce(loja.abre_em(p.id, u) <= now(), false),
        'horas_reserva', p.horas_reserva,
        'acessos', coalesce((select jsonb_agg(jsonb_build_object('plano', pl.nome, 'dias_antes', a.dias_antes,
                      'abre', p.abre_geral - make_interval(days => a.dias_antes),
                      'meu', exists (select 1 from core.assinatura s where s.usuario_id = u and s.plano_id = pl.id
                                      and s.status = 'ativa' and (s.fim is null or s.fim > now()))) order by a.dias_antes desc)
                    from loja.acesso_antecipado a join core.plano pl on pl.id = a.plano_id
                   where a.produto_id = p.id and pl.ativo and a.dias_antes > 0), '[]'::jsonb),
        'tamanhos', coalesce((select jsonb_agg(jsonb_build_object('tamanho', z.tamanho, 'tem', loja.disponivel(p.id, z.tamanho) > 0)
                                order by z.ordem, z.tamanho)
                    from loja.produto_tamanho z where z.produto_id = p.id), '[]'::jsonb),
        'pre_save', (select tamanho from loja.pre_save where produto_id = p.id and usuario_id = u),
        'retiradas', (select count(*) from loja.reserva r where r.produto_id = p.id and r.usuario_id = u and r.status = 'retirada'),
        'pode_reservar_mais', (select count(*) from loja.reserva r where r.produto_id = p.id and r.usuario_id = u
                                 and loja.reserva_ocupa(r)) < p.limite_por_pessoa,
        'reservas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'codigo', r.codigo, 'tamanho', r.tamanho,
                      'valida_ate', r.valida_ate, 'loja', l.nome) order by r.criada_em)
                    from loja.reserva r join core.loja l on l.id = r.loja_id
                   where r.produto_id = p.id and r.usuario_id = u and r.status = 'ativa' and r.valida_ate > now()), '[]'::jsonb)
      ) order by p.criado_em) from loja.produto_temporada p where p.temporada_id = t.id), '[]'::jsonb));
end;
$$;
