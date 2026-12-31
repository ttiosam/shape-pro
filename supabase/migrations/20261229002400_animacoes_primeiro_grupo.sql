-- Primeiro grupo de animações próprias do Meu Shape (personagem da marca, Blender):
-- vídeo em loop, capa e modelo 3D para girar com o dedo.
update treino.exercicio as e
   set animacao_path = '/exercicios/' || v.arquivo || '.mp4',
       animacao_capa_path = '/exercicios/' || v.arquivo || '.jpg',
       modelo_3d_path = '/exercicios/' || v.arquivo || '.glb',
       animacao_fonte = 'Meu Shape (animação própria)'
  from (values
    ('Supino reto com barra', 'supino-reto'),
    ('Rosca martelo', 'rosca-martelo'),
    ('Puxada frontal', 'puxada-frontal'),
    ('Agachamento livre', 'agachamento-livre'),
    ('Levantamento terra', 'levantamento-terra')
  ) as v(nome, arquivo)
 where e.criado_por is null and e.nome = v.nome;
