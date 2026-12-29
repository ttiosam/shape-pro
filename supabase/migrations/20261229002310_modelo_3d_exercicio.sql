-- Modelo 3D animado (GLB) do exercício: o aluno gira a câmera com o dedo.
-- O vídeo em loop (animacao_path) continua como capa e alternativa leve.
-- Caminhos que começam com "/" são arquivos do próprio app (pasta public);
-- os demais ficam no bucket público "exercicios".

alter table treino.exercicio add column modelo_3d_path text;
comment on column treino.exercicio.modelo_3d_path is
  'Modelo 3D animado (.glb) do exercício, para girar no app. "/..." = arquivo do app; senão, bucket "exercicios".';
grant insert (modelo_3d_path), update (modelo_3d_path) on treino.exercicio to authenticated;

create or replace function treino.resumo_exercicio(x treino.exercicio)
returns jsonb
language sql stable
as $$
  select case when x.id is null then null else jsonb_build_object(
    'nome', x.nome, 'grupo', x.grupo, 'equipamento', x.equipamento, 'instrucoes', x.instrucoes,
    'midia_path', x.midia_path, 'animacao_path', x.animacao_path, 'animacao_capa_path', x.animacao_capa_path,
    'modelo_3d_path', x.modelo_3d_path,
    'musculos', to_jsonb(x.musculos), 'musculos_secundarios', to_jsonb(x.musculos_secundarios)) end
$$;

-- Primeira animação própria do Meu Shape (personagem da marca, feita no Blender).
update treino.exercicio
   set animacao_path = '/exercicios/triceps-testa.mp4',
       animacao_capa_path = '/exercicios/triceps-testa.jpg',
       modelo_3d_path = '/exercicios/triceps-testa.glb',
       animacao_fonte = 'Meu Shape (animação própria)'
 where criado_por is null and nome = 'Tríceps testa';
