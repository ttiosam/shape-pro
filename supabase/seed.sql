-- Dados de exemplo FICTÍCIOS para desenvolvimento.
-- Textos legais são minutas provisórias e precisam de revisão jurídica.

insert into core.documento_legal (tipo, versao, titulo, conteudo, obrigatorio, vigente) values
  ('termos_uso', '0.1-minuta', 'Termos de uso',
   'MINUTA PROVISÓRIA — substituir pelo texto aprovado pelo jurídico da SHAPE.', true, true),
  ('politica_privacidade', '0.1-minuta', 'Política de privacidade',
   'MINUTA PROVISÓRIA — substituir pelo texto aprovado pelo jurídico da SHAPE.', true, true),
  ('consentimento_saude', '0.1-minuta', 'Consentimento para tratamento de dados de saúde',
   'Autorizo a SHAPE a tratar meus dados de saúde (anamnese, avaliações físicas, medidas, '
   || 'fotos de avaliação e registros de treino) exclusivamente para avaliar minha condição física, '
   || 'prescrever e acompanhar meus treinos. Esses dados não são usados para ofertas de produtos '
   || 'e não são compartilhados com a loja. Posso revogar este consentimento a qualquer momento. '
   || 'MINUTA PROVISÓRIA — pendente de revisão jurídica.', true, true),
  ('consentimento_fotos', '0.1-minuta', 'Consentimento para fotos de avaliação',
   'Autorizo o registro de fotos para avaliação postural e acompanhamento da evolução. '
   || 'As fotos ficam na área de dados de saúde e não são usadas em divulgação. '
   || 'MINUTA PROVISÓRIA — pendente de revisão jurídica.', false, true),
  ('marketing', '0.1-minuta', 'Comunicações e ofertas da loja',
   'Aceito receber ofertas e novidades da loja SHAPE com base nas minhas compras e no meu '
   || 'engajamento no app. Meus dados de saúde nunca são usados para isso. '
   || 'MINUTA PROVISÓRIA — pendente de revisão jurídica.', false, true);

insert into core.plano
  (codigo, nome, descricao, preco_avulso_centavos, preco_mensal_centavos,
   preco_anual_mensal_centavos, dias_acesso_avulso, inclui_chat, inclui_teleconsulta,
   desconto_membro_pct, ordem)
values
  ('avulsa', 'Avaliação avulsa',
   'Avaliação física completa na loja, um treino prescrito e 30 dias de app. '
   || 'O valor vira crédito se você assinar um plano em até 30 dias.',
   20000, null, null, 30, false, false, 0, 1),
  ('evolucao', 'Evolução',
   'Treino prescrito por profissional com CREF, ajustes, reavaliações presenciais, '
   || 'feedback de treino, Shape Coins e preço de membro na loja.',
   null, 11900, 9900, null, false, false, 5, 2),
  ('performance', 'Performance',
   'Tudo do Evolução, mais chat com o profissional, bateria completa de testes, '
   || 'planilha aeróbica e acesso a médicos parceiros com preço preferencial.',
   null, 22900, 19900, null, true, true, 10, 3);

insert into core.loja (nome, cidade, uf) values
  ('SHAPE Loja Exemplo Centro', 'Cidade Exemplo', 'CE'),
  ('SHAPE Loja Exemplo Shopping', 'Cidade Exemplo', 'CE');
