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

-- Modelos de anamnese padrão (A.2). As perguntas do PAR-Q abaixo são MINUTA:
-- substituir pelo texto da versão brasileira validada do PAR-Q+ (pendência).
insert into saude.anamnese_modelo (codigo, nome, tipo, perguntas) values
('parq', 'PAR-Q (minuta)', 'parq', '[
  {"codigo":"parq_coracao","texto":"Algum médico já disse que você tem problema de coração ou pressão alta?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_dor_peito","texto":"Você sente dor no peito em repouso, nas atividades do dia a dia ou durante atividade física?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_tontura","texto":"Você perdeu o equilíbrio por tontura ou perdeu a consciência nos últimos 12 meses?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_doenca_cronica","texto":"Você tem diagnóstico de outra doença crônica além de doença do coração ou pressão alta?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_remedio","texto":"Você toma remédio para alguma doença crônica?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_osso_articulacao","texto":"Você tem problema nos ossos, articulações ou músculos que pode piorar com atividade física?","tipo":"sim_nao","obrigatoria":true,"parq":true},
  {"codigo":"parq_supervisao","texto":"Algum médico já disse que você só deve fazer atividade física com supervisão médica?","tipo":"sim_nao","obrigatoria":true,"parq":true}
]'::jsonb),
('padrao', 'Anamnese padrão', 'padrao', '[
  {"codigo":"contato_emergencia","texto":"Contato de emergência (nome e telefone)","tipo":"texto_curto","obrigatoria":true,"secao":"Identificação"},
  {"codigo":"objetivo","texto":"Objetivo principal","tipo":"escolha","obrigatoria":true,"secao":"Objetivo","opcoes":["Emagrecimento","Hipertrofia","Condicionamento","Performance esportiva","Saúde","Reabilitação liberada pelo médico"]},
  {"codigo":"modalidade","texto":"Modalidade que você pratica","tipo":"texto_curto","secao":"Objetivo"},
  {"codigo":"nivel_treino","texto":"Nível de treino","tipo":"escolha","obrigatoria":true,"secao":"Treino","opcoes":["Nunca treinei","Iniciante (menos de 6 meses)","Intermediário (6 meses a 2 anos)","Avançado (mais de 2 anos)"]},
  {"codigo":"experiencia_treino","texto":"Você treina musculação com regularidade há pelo menos 6 meses?","tipo":"sim_nao","obrigatoria":true,"secao":"Treino"},
  {"codigo":"historico_treino","texto":"Conte brevemente seu histórico de treino","tipo":"texto_longo","secao":"Treino"},
  {"codigo":"dias_horarios","texto":"Dias e horários disponíveis para treinar","tipo":"texto_curto","secao":"Treino"},
  {"codigo":"local_treino","texto":"Onde você vai treinar","tipo":"multipla","secao":"Treino","opcoes":["Academia","Casa","Ar livre"]},
  {"codigo":"equipamentos","texto":"Equipamentos disponíveis","tipo":"texto_curto","secao":"Treino"},
  {"codigo":"parq_coracao","texto":"Algum médico já disse que você tem problema de coração ou pressão alta?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_dor_peito","texto":"Você sente dor no peito em repouso, nas atividades do dia a dia ou durante atividade física?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_tontura","texto":"Você perdeu o equilíbrio por tontura ou perdeu a consciência nos últimos 12 meses?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_doenca_cronica","texto":"Você tem diagnóstico de outra doença crônica além de doença do coração ou pressão alta?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_remedio","texto":"Você toma remédio para alguma doença crônica?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_osso_articulacao","texto":"Você tem problema nos ossos, articulações ou músculos que pode piorar com atividade física?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"parq_supervisao","texto":"Algum médico já disse que você só deve fazer atividade física com supervisão médica?","tipo":"sim_nao","obrigatoria":true,"parq":true,"secao":"PAR-Q (minuta)"},
  {"codigo":"termo_avaliacao","texto":"Concordo em realizar a avaliação física e sei que posso interromper qualquer teste a qualquer momento.","tipo":"sim_nao","obrigatoria":true,"secao":"Termo"}
]'::jsonb);

-- Recompensas de exemplo (fictícias; o admin ajusta). Custo de referência:
-- 1 coin = R$ 0,05, então 300 coins = R$ 15,00.
insert into loja.recompensa (nome, descricao, tipo, valor, custo_coins, estoque, validade_cupom_dias) values
  ('R$ 15 de desconto em suplementos', 'Vale em uma compra de qualquer valor na loja.', 'valor_fixo', 1500, 300, null, 30),
  ('Coqueteleira SHAPE', 'Retirada na loja.', 'brinde', null, 400, 50, 30),
  ('Pré-venda de lançamentos', 'Acesso aos lançamentos antes da venda aberta.', 'acesso_antecipado', null, 150, null, 60);
