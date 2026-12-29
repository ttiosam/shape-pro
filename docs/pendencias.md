# Pendências que dependem da SHAPE ou de revisão jurídica

Nenhuma trava o desenvolvimento; todas precisam estar resolvidas antes do lançamento.

- [ ] Nomear o responsável técnico (profissional com CREF) que confere fórmulas e aprova protocolos e tabelas.
- [ ] Responsável técnico: conferir cada fórmula com os exemplos resolvidos das publicações
      originais. Os testes atuais usam valores calculados de forma independente a partir das equações.
- [ ] Cadastrar a equação de Penroe, Nelson & Fisher (1985), que não veio no documento.
- [ ] Conferir coeficientes de Faulkner, Durnin & Womersley, Yuhasz, Guedes e Weltman com as publicações.
- [ ] Constantes de Lohman (1986) por idade e sexo: fornecer a tabela para cadastro.
- [ ] Mobilidade de ombro: definir o método e a unidade (hoje: distância entre punhos, em cm).
- [ ] Pressão arterial: conferir os estágios 2 e 3 no texto da Diretriz Brasileira 2025.
- [ ] Reunir as tabelas normativas (ACSM, Pollock & Wilmore, CELAFISCS etc.) com a fonte de cada uma.
- [ ] Confirmar o uso da versão brasileira validada do PAR-Q+ e sua licença.
- [ ] Revisão jurídica dos textos em `core.documento_legal` (hoje são minutas `0.1-minuta`): termos de uso,
      política de privacidade, consentimento de dados de saúde, consentimento de fotos, marketing e
      autorização de imagem.
- [ ] Indicar o encarregado de dados (DPO).
- [ ] Regulamento das Shape Coins (validade, teto, ausência de valor em dinheiro) à luz do CDC.
- [ ] Contrato com a clínica parceira: preço preferencial, plataforma de teleconsulta, sem comissão.
- [ ] Processo de conferência do CREF (manual pelo admin no MVP).
- [ ] Regra para nutricionistas parceiros (exigir CRN?).
- [ ] Conta no Asaas em nome da SHAPE, com chave de API de sandbox.
- [ ] Provedor de SMS para login por código (Twilio, MessageBird ou similar, configurado no Supabase).
- [ ] Confirmar o desconto de membro (sugestão: Evolução 5%, Performance 10%).
- [ ] Validar pontos, teto e custo de referência da coin após 2 ou 3 meses de uso.
- [ ] Identidade visual (logo, cores, fontes) para a etapa de acabamento.
- [ ] Substituir as perguntas do PAR-Q (hoje minuta própria) pelo texto licenciado do PAR-Q+ ou por questionário revisado pelo RT.
- [ ] Criar o bucket privado `saude` no projeto da nuvem caso a migração de storage não rode (ela verifica se o schema storage existe).
- [ ] Revisar com o RT a lista de achados posturais sugeridos e a regra de 10% de diferença entre lados.
- [ ] Anexar o laudo do VO2 de ergoespirometria (fica para a etapa 4, junto com anexos).
- [ ] Dados guardados no aparelho enquanto offline ficam no navegador do profissional até sincronizar; orientar o uso de aparelho com bloqueio de tela.
- [ ] Revisão jurídica do compartilhamento por link (dados de saúde fora do app) e do texto que acompanha o link.
- [ ] Layout do PDF com a identidade visual (hoje tema neutro).
- [ ] Definir com o RT o intervalo padrão de reavaliação por plano (hoje 90 dias para todos).
- [ ] Gravar a mídia própria da SHAPE (imagem ou vídeo) para os 41 exercícios genéricos da biblioteca; hoje estão sem mídia.
- [ ] Revisão do RT nos nomes, descrições e instruções dos métodos de série e dos exercícios de exemplo.
- [ ] Validar com o RT os critérios iniciais de retenção (janela de 14 dias, meta de 3 treinos por semana, risco com 10 dias parado, abandono com 21) e ajustar em `/admin/acompanhamento`.
- [ ] Definir se o plano Evolução terá chat (hoje só o Performance tem; basta marcar `inclui_chat` no plano).
- [ ] Gerar as chaves VAPID de produção, cadastrar o contato (`VAPID_SUBJECT`) e agendar o despacho de push.
- [ ] Ícone do app (manifest e notificações) junto com a identidade visual.
- [ ] Cadastrar a clínica parceira e o link de agendamento; contrato com a clínica (já listado) antes de liberar a teleconsulta.
- [ ] Revisão jurídica do texto de concessão de acesso ao nutricionista e do aviso no chat sobre dor forte ou mal-estar.
- [ ] Testar no sandbox do Asaas: pagamento da primeira fatura de assinatura com cartão e confirmação de que as próximas cobranças caem no mesmo cartão; oferta de Pix Automático (exige conta aprovada e chave Pix).
- [ ] Regra de cancelamento do plano anual (cobrança única por ano): reembolso proporcional ou não. Revisão jurídica à luz do CDC, incluindo o direito de arrependimento de 7 dias em compra on-line.
- [ ] Texto da nota de serviço e configuração de emissão automática de NFS-e no Asaas.
- [ ] Definir se o crédito da avaliação avulsa vale também quando o cliente assina na loja (ativação manual); hoje só vale no checkout on-line.
- [ ] Regulamento das Shape Coins publicado no app (o texto, já listado acima, precisa da revisão jurídica antes de abrir a loja de recompensas).
- [ ] Definir o catálogo real de recompensas e o estoque por loja (o seed traz 3 exemplos fictícios).
- [ ] Treinar os atendentes no caixa: consulta do código, baixa do cupom, aplicação do desconto de membro no PDV atual (a integração com o PDV fica para a fase 2).
- [ ] Desafios: criar o primeiro calendário (sugestão: um por mês, meta de 12 treinos).
- [ ] Testar a leitura de QR pela câmera nos aparelhos do caixa (usa `BarcodeDetector`, disponível no Chrome do Android; no iPhone o atendente digita o código).
- [ ] Revisão jurídica do fluxo de exclusão: o que fica retido (pagamentos por 5 anos, logs) e o texto mostrado ao titular. Definir se avaliações assinadas precisam ser guardadas por algum prazo profissional antes de apagar.
- [ ] Nomear o encarregado de dados (DPO) e publicar o contato na política de privacidade.
- [ ] Rotina para apagar de vez, após 5 anos, os registros financeiros de titulares excluídos.
- [ ] Confirmar no Asaas as taxas reais da conta e a alíquota de impostos para preencher o simulador de margem (os valores iniciais são estimativas).
- [ ] Definir o horário do profissional usado no simulador e o tempo médio de acompanhamento por plano.
- [ ] Checklist de produção: projeto Supabase em São Paulo, chaves de produção, domínio, pg_cron ativo (coins, retenção, lembretes), despacho de push agendado, backups do banco e do storage.
- [ ] Avaliação Física: o RT precisa aprovar de novo Petroski (v2), Yuhasz (v2) e Faulkner (v2). A v2 corrige a soma de dobras de
      Petroski feminino (subescapular, tríceps, supra-ilíaca e panturrilha medial, conferida em Rev Bras Cineantropom Desempenho Hum)
      e troca a supra-ilíaca pela supraespinhal em Yuhasz (forma de Carter, 1982). Faulkner passou a avisar que a equação vem de dados masculinos.
- [ ] Avaliação Física: confirmar com o RT os limites de "estável" na comparação (0,2 kg, 0,5 cm, 0,5 ponto de %, 0,1 de IMC, 0,01 nas relações).
- [ ] Profissionais de outros conselhos (CRM, CREFITO, CRN) e liberados pelo administrador já avaliam, mas não prescrevem treino nem usam o chat. Revisar com o jurídico se a avaliação feita por eles precisa de outro texto no PDF.
- [ ] Usuários com papel "Médico parceiro" ou "Nutricionista parceiro" não viram avaliadores: para avaliar, o admin precisa mudar o papel para cliente e liberar o acesso.
- [ ] O avaliador (não CREF) consegue ler os treinos e o status de retenção do aluno que avalia. Confirmar se é o desejado.
      (o nutricionista vê avaliações assinadas com a autorização do aluno). Definir as regras (CRM, CRN, CREFITO) antes de abrir.
- [ ] Revisão jurídica: fotos no PDF do aluno/profissional (só com a autorização de fotos; o link compartilhado continua sem fotos).
- [ ] Avaliação viva: o RT valida a lista de indicadores que podem virar meta do ciclo (hoje: peso, IMC, RCQ, RCE, composição por
      protocolo, bioimpedância e circunferências; testes de força e cardio ainda não entram).
- [ ] Clientes de cidades sem loja Shape: decidir se ficam na loja mais próxima ou num grupo "online" (afeta ranking e eventos).
- [ ] Revisar o teto de 300 coins depois de 2 ou 3 meses com o treino a 8 coins e as missões e eventos no ar.
- [ ] Temporada "Em Movimento": enviar artes, vídeo, foto, preço, data do lançamento e quantidade por tamanho em `/admin/temporadas` antes de publicar.
- [ ] Temporadas: a missão "ir a um evento" depende do módulo de eventos com check-in (M4).
- [ ] Temporadas: o estoque é um total somando as lojas. Confirmar se é preciso separar por loja.
- [ ] Antes e depois: revisão jurídica antes de ligar em comunidade com nome de suplemento. A Anvisa lista "ganho de massa muscular" e
      "perda de peso" entre as alegações proibidas para suplementos. Reusar a imagem de um cliente em propaganda exige autorização própria.
