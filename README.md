# Meu Shape (antigo SHAPE PRO)

App da SHAPE Suplementos para avaliação física, treino prescrito por profissional com CREF,
acompanhamento e gamificação. Documento de arquitetura e plano de entregas:
https://claude.ai/artifact/718Mfbdy8EPg6XgtP9vHcg

## Estado atual: MVP completo (etapas 0 a 9)

### Avaliação Física (módulo em 7 etapas)

- Área `/pro/avaliacao-fisica`: nova avaliação por aluno, "continuar de onde parou" e acesso ao histórico.
- Assistente em `/pro/avaliacoes/[id]/etapas` para celular e tablet: 1. dados básicos (data e hora, idade calculada
  na data, sexo do protocolo, altura e peso), 2. protocolo (o profissional escolhe, em cada avaliação, entre Pollock 7,
  Pollock 3, Faulkner 4, Petroski 4 e Yuhasz 6, além dos demais aprovados; os que aguardam o RT aparecem desabilitados),
  3. dobras cutâneas só nos pontos do protocolo escolhido (pontos anatômicos, 3 medidas por ponto, equação e versão),
  4. circunferências em grupos (tronco, membros superiores e inferiores, com direito e esquerdo), 5. composição corporal
  (IMC, RCQ, RCE, massa de gordura, massa livre de gordura; massa muscular só da bioimpedância), 6. fotos frontal,
  lateral e posterior com orientação de enquadramento, 7. revisão, observações e assinatura.
- Salvamento automático (também sem internet, pela fila do aparelho), indicadores de preenchimento e validação de faixa.
- Comparação de duas avaliações em `/pro/alunos/[id]/comparar` e `/app/avaliacoes/comparar`: diferenças com ▲ ▼ =,
  sem julgar melhora ou piora; fotos lado a lado e linha do tempo.
- PDF com a identidade visual, identificação completa, protocolo e versão, comparação com a avaliação anterior,
  fotos (com autorização) e observações do profissional.
- Quem avalia: profissional com CREF, CRM, CREFITO ou CRN ativo (conferido pelo admin), ou alguém que o admin
  liberou manualmente com um motivo (`core.liberar_acesso_profissional`, fica na auditoria). Só CREF prescreve treino
  e usa o chat; os demais entram como avaliadores do aluno (`core.vinculo_avaliador`), sem trocar o profissional
  principal. A assinatura e o PDF mostram o registro do conselho certo.

### Avaliação física viva e loja de referência (plano dos 9 diferenciais, M1 e M2)

- Cada avaliação presencial (ou ficha personalizada) abre um **ciclo**: metas, treino ligado e reavaliação marcada. A avaliação
  online fica para o meio do ciclo: não muda a data da reavaliação e não pontua.
- Metas do ciclo (`saude.meta_ciclo`, até 3): o profissional escolhe indicadores medidos na avaliação (peso, IMC, relações,
  composição por protocolo, circunferências), alvo e prazo, em `/pro/alunos/[id]`. Metas nunca geram pontos. O aluno vê partida,
  alvo, prazo e a última medida em texto neutro.
- Cartão "Seu ciclo" em `/app/avaliacoes` e resumo no Início: treinos desde a avaliação, dias até a reavaliação, metas e treino
  atual. Lembrete 15 dias antes da reavaliação, citando a loja de referência.
- O programa de treino guarda a avaliação que o originou (`programa_treino.avaliacao_id`, gravada ao criar e ao publicar). Nova
  avaliação de quem já tem treino publicado avisa o profissional principal e entra em "Treinos para revisar" no `/pro`.
- Loja de referência (`core.usuario.loja_referencia_id`): o aluno escolhe no perfil (troca a cada 30 dias); o profissional registra
  quando ainda não há. Base para ranking, eventos e desafios locais.
- `/app/privacidade` abre com "O que você compartilha": feed, perfil na comunidade, nutricionista, loja de referência e o que ainda
  vai chegar (ranking e integrações), sempre desligado até a pessoa autorizar.
- Pontos: treino concluído passou a valer 8 coins (XP continua 10), para missões, eventos e reavaliações caberem no teto de 300.

### Antes e depois nas comunidades

- O admin liga ou desliga a opção em cada comunidade, em `/admin/comunidades` (nasce desligada). Desligar impede novas imagens e mantém as publicadas.
- Com a opção ligada, o membro monta a imagem em `/app/comunidade/[id]/antes-depois`: duas fotos com enquadramento, peso antes e depois
  (a diferença vira o título), período e descrição, nos formatos Feed (1080 × 1350) e Stories (1080 × 1920), com logo e cores da marca.
- As fotos originais não saem do aparelho. Publicar exige autorização marcada na hora e envia só a imagem pronta para o bucket
  privado `comunidade`, aberta apenas a quem pode ver o post. Apagar o post apaga o arquivo; admin e moderadores também podem apagar.
- Resultado de quem não tem conta: o admin publica em `/app/comunidade/[id]/antes-depois?cliente=1`. O post sai como "Postado pelo moderador da
  comunidade", com uma coroa no lugar da foto; o nome do cliente e a data da autorização declarada ficam em `engajamento.post_cliente`, que só o admin lê.
- Depois de publicado, só quem publicou (ou, no resultado de cliente, quem modera a comunidade) vê, no menu de três pontinhos do post, "Postar nos Stories" (a imagem do feed completada para 1080 × 1920, no menu de compartilhar
  do celular) e "Baixar imagem". Um site não consegue abrir o editor de Stories direto: o Instagram só aceita isso de app nativo.

### Etapa 0: fundação

- Monorepo pnpm com o app web (Next.js, PWA) e o pacote do motor de protocolos (etapa 1).
- Banco Supabase com os schemas `core` (usuários, profissionais, lojas, planos, assinaturas,
  documentos legais, consentimentos, auditoria) e `saude` (log de acesso; tabelas a partir da etapa 2).
- Row Level Security em todas as tabelas, com testes automatizados de permissão.
- Cadastro com bloqueio de menores de 18 anos (no banco e na tela), aceite dos termos e
  consentimento destacado de dados de saúde, registrados com versão, data e hora.
- Login por e-mail e senha ou por código SMS, com "Esqueci a senha" por e-mail (na nuvem, exige SMTP próprio no Supabase: o envio padrão só atende e-mails da equipe do projeto).
- Área do cliente com plano ativo, desconto de membro e gestão de consentimentos (revogar e autorizar).
- Solicitação de cadastro de profissional com CREF (nasce pendente).
- Painel do admin: ativação manual de planos, cancelamento, papéis, conferência de CREF,
  limite de alunos, vínculo aluno–profissional e edição de preços.

### Etapa 1: motor de protocolos

- Pacote `@shape/protocolos` com uma linguagem de fórmulas própria (sem `eval`): as equações
  ficam gravadas no banco como texto e o mesmo código calcula no navegador (offline) e no servidor.
- Fórmulas do Anexo A.5: IMC, RCQ, RCE, Jackson & Pollock 3 e 7 dobras, Siri, Brozek, massa
  gorda e magra, peso para meta, Cooper, Rockport, Brzycki, Epley, Tanaka, Karvonen (zonas),
  Sayers e calculadora de pace.
- Biblioteca do A.10: J&P 3 e 7, Faulkner, Durnin & Womersley, Yuhasz, Petroski, Guedes,
  Penroe-Nelson-Fisher (equação a cadastrar) e Weltman. Vários protocolos na mesma avaliação,
  com medidas comuns digitadas uma vez e resultados lado a lado; aviso quando o aluno está fora
  da população do protocolo.
- 32 testes dos blocos 2 a 9 e do Senior Fitness Test, com faixa válida, tentativas, regra do
  resultado (melhor, média, mediana) e fórmulas derivadas; as 5 baterias do A.6.
- Dobras: mediana de 3 medidas e aviso acima de 2 mm. Valores fora da faixa fisiológica pedem confirmação.
- Travas de segurança (A.4): PAR-Q+ positivo, dor no peito ou pressão na faixa de hipertensão
  bloqueiam testes máximos até o registro de liberação médica. 1RM exige experiência de treino.
- Aviso de ordem da sessão quando o profissional volta para medidas de repouso após testes de esforço.
- Classificação só com tabela normativa aprovada e com a fonte citada.
- Banco: catálogo em `saude.*`, versionado. Só o responsável técnico aprova e ativa; mudar uma
  equação cria nova versão e exige nova aprovação. Tudo nasce inativo.
- Tela `/tecnico/protocolos` para admin e responsável técnico: aprovar, desativar, editar equações
  e importar tabelas normativas.

O seed `supabase/seed_protocolos.sql` é gerado a partir do catálogo em TypeScript:

```bash
pnpm --filter @shape/protocolos gerar-seed
```

### Etapa 2: anamnese e sessão guiada (blocos 1 a 4)

- Modelos de anamnese (PAR-Q em minuta e anamnese padrão) como dados, enviados pelo profissional e respondidos pelo aluno em `/app/anamneses`, com orientações de preparo.
- Área do profissional em `/pro`: alunos vinculados, envio e revisão de anamnese, nova avaliação a partir de uma bateria.
- Sessão guiada em `/pro/avaliacoes/[id]`: blocos 1 a 4 (anamnese e dor, medidas, pressão e frequência, composição corporal com vários protocolos lado a lado). Lados, tentativas, mediana de dobras, confirmação de valor fora da faixa.
- Travas de segurança no banco: PAR-Q com "sim", dor no peito ou pressão elevada abrem alerta e bloqueiam testes máximos até liberação médica registrada (com documento no bucket privado `saude`). Interrupção de teste com motivo.
- Assinatura com nome e CREF trava a avaliação; correção cria nova versão com motivo e mantém a anterior.
- Dados pessoais de saúde só passam por funções do banco que checam vínculo e registram cada acesso.

### Etapa 3: blocos 5 a 9, fotos e uso offline

- Bloco 5 (postural): fotos por vista (anterior, posterior, laterais) com grade de alinhamento e achados descritivos por região, com grau. Fotos só com o consentimento de fotos do aluno, que é separado do de saúde; o banco e o Storage checam isso.
- Blocos 6 a 9: mobilidade, FMS, força, 1RM estimado, potência, velocidade, agilidade e cardiorrespiratório. Testes máximos ficam bloqueados com alerta aberto; 1RM exige experiência de treino na anamnese (também checado no banco).
- Cronômetro regressivo nos testes com duração fixa (1 min, 6 min, 12 min, 30 s) com som e vibração no fim; progressivo nos demais, lançando o tempo no campo.
- Borg (0 a 10) ao final dos testes de esforço; diferença entre lados D/E nos testes bilaterais.
- Zonas de treino por Karvonen com a FC de repouso do bloco 2 e a FC máxima medida ou estimada por Tanaka.
- Offline: sem internet, cada alteração vai para uma fila no aparelho (IndexedDB) e é enviada na ordem quando a conexão volta. Fotos também. A página da avaliação fica guardada pelo service worker para reabrir sem internet; o cache é apagado ao sair da conta. Assinar exige internet e fila vazia.

### Etapa 4: resultados, PDF e evolução

- Resumo da avaliação por bloco, com melhor tentativa por lado, Borg, composição por protocolo lado a lado, zonas de Karvonen, achados posturais e a lista de referências de toda fórmula e tabela usada. Classificação só com tabela normativa aprovada pelo RT.
- PDF gerado no servidor (`/app/avaliacoes/[id]/pdf`), com registro de exportação no log de acesso.
- Link de compartilhamento temporário (1 hora a 7 dias, cancelável, com contagem de acessos), com atalho para WhatsApp e e-mail. O link mostra resultados e medidas, sem fotos, anexos ou anamnese.
- Evolução: um gráfico por indicador (massa, IMC, % de gordura por protocolo, perímetros, testes) e antes e depois das fotos com controle deslizante.
- Reavaliação: intervalo definido na avaliação (padrão 90 dias); a data da próxima aparece para o aluno e o profissional.
- Anexos (laudo de VO2 e exames) na avaliação, travados na assinatura e copiados nas correções.
- Avaliação personalizada (A.9): o profissional cria modelos de campos e usa na sessão; o modelo fica copiado na avaliação.
- Avaliação online (A.11): o profissional pede, o aluno envia massa, perímetros e fotos pelo app, o profissional converte em avaliação, revisa e assina.
- Telas do aluno: Minhas avaliações, resultado, PDF, compartilhamento e Minha evolução.

### Etapa 5: treino

- Biblioteca de exercícios (`/pro/exercicios`): 41 exercícios genéricos de exemplo (`supabase/seed_treino.sql`), mais os criados pelo profissional com imagem ou vídeo próprio (bucket `exercicios`). O profissional pode compartilhar o seu com a equipe.
- Métodos de série como dados (normal, bi-set, tri-set, drop-set, rest-pause, pirâmides e outros), sem texto fixo no código.
- Editor de programa (`/pro/programas/[id]`): treinos A, B, C com dias da semana, exercício alternativo, método, agrupamento em bi-set e tri-set, séries, repetições (faixa, tempo ou até a falha), carga, descanso e cadência; planilha aeróbica com distância, tempo e pace (calcula o que faltar) e zona.
- Publicar grava nome e CREF do profissional no programa e o trava; para mudar, cria-se uma nova versão. O programa publicado anterior é arquivado.
- Modelos de treino (sem cargas, que são individuais) e cópia de programa para outro aluno.
- Aluno (`/app/treino`): programa com CREF, treino sugerido para o dia, plano aeróbico e histórico. A execução (`/app/treino/[id]`) registra repetições e carga por série, sugere a última carga usada, troca para o alternativo, conta o descanso com som e vibração e funciona sem internet (fila no aparelho, enviada quando a conexão volta).

### Etapa 6: acompanhamento

- Feedback ao fim do treino (esforço pela escala de Borg, dor com local e intensidade, exercícios não feitos, comentário), também sem internet. O profissional recebe aviso e lê o relatório do treino com séries, cargas, trocas e feedback.
- Painel de retenção na lista de alunos: Engajado, Oscilando, Em risco, Abandono e Recuperado, com o motivo e filtro por status. Os critérios ficam em `/admin/acompanhamento`. O profissional é avisado quando um aluno entra em risco. O aluno não vê o próprio status.
- Agenda de avaliações, reavaliações e atendimentos (`/pro/agenda` e `/app/agenda`), com as reavaliações previstas aparecendo para marcar horário e lembrete 24 horas antes.
- Notificações no app (`/app/notificacoes`) e por push no navegador. O texto nunca leva dado de saúde.
- Chat entre aluno e profissional, liberado pelo plano (`inclui_chat`, hoje só o Performance). O admin não lê as conversas.
- Nutricionista parceiro (papel `nutricionista`): o aluno concede ou aceita a sugestão do profissional, pode revogar a qualquer momento, e o nutricionista só lê avaliações assinadas, evolução e treinos publicados (`/nutri`). Todo acesso vai para o log.
- Teleconsulta (planos com `inclui_teleconsulta`): o aluno abre o link de agendamento da clínica parceira e registra data e link da sala na agenda. Nada de prontuário no app, e o profissional de Educação Física não vê consultas médicas.

#### Tarefas agendadas

No Supabase, a migração agenda pelo `pg_cron` os lembretes (a cada 10 minutos) e o recálculo da retenção (de hora em hora). O envio do push é uma rota do app; agende uma chamada a cada 5 minutos, por exemplo pelo Supabase Cron com `pg_net`:

```sql
select cron.schedule('shape-push', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://SEU-DOMINIO/api/notificacoes/despachar',
    headers := jsonb_build_object('Authorization', 'Bearer ' || 'VALOR_DO_CRON_SECRET')
  )
$$);
```

### Etapa 7: pagamentos

- Checkout em `/app/planos`: avaliação avulsa, mensal ou anual (cobrança única por ano), em Pix, cartão ou boleto. O pagamento acontece na fatura do Asaas; nenhum dado de cartão passa pelo app. Assinaturas em Pix recebem a oferta de Pix Automático do próprio Asaas.
- Comparação "avulso × plano" com o custo de 12 meses de cada opção, só com números.
- Crédito da avaliação: o valor pago na avulsa vira crédito por 30 dias e é descontado das primeiras cobranças do plano (cada cobrança fica com pelo menos R$ 5, o mínimo do gateway).
- Webhook `/api/pagamentos/asaas` (token no cabeçalho `asaas-access-token`): confirma o pagamento e libera o plano, estende o acesso a cada renovação (mais 5 dias de tolerância), avisa quando a cobrança vence, corta no estorno e registra o cancelamento. Eventos repetidos ou fora de ordem não causam efeito duplicado.
- `/app/pagamentos`: plano atual, cobranças com link para pagar e cancelamento da renovação (o acesso continua até o fim do período pago).
- A interface `GatewayPagamento` (`apps/web/src/lib/pagamentos/gateway.ts`) isola o Asaas; o banco só recebe eventos normalizados.
- A ativação manual pelo admin continua funcionando para vendas na loja.

#### Configurar o Asaas

1. Crie a conta (sandbox primeiro) e gere a chave da API.
2. Em Integrações > Webhooks, cadastre `https://SEU-DOMINIO/api/pagamentos/asaas`, com um token de autenticação, e marque os eventos de cobrança e de assinatura.
3. Preencha `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `ASAAS_AMBIENTE` e `SUPABASE_SERVICE_ROLE_KEY`.

### Etapa 8: gamificação e loja

- XP (define o nível: Iniciante, Consistente, Performance, Elite; nunca vence) e Shape Coins (trocadas por recompensas; valem 12 meses, teto de 300 por mês, indicação fora do teto). Os dois ficam em extratos que só aceitam inserção; o saldo é a soma do extrato e correções são estornos.
- Pontos automáticos só por constância: treino concluído (1 por dia, com pelo menos 15 minutos e lançado até 3 dias depois), semana com a meta de treinos, avaliação inicial, reavaliação no prazo (até 7 dias depois da data prevista), desafio concluído e indicação que virou assinante. Nenhum resultado corporal ou dado médico pontua, e só clientes pontuam.
- Antifraude: limite diário por ação, chave única por evento (o mesmo treino ou dia não pontua duas vezes), revisão em `/admin/gamificacao` (clientes no teto, com muitos treinos curtos ou muitos resgates), estorno de lançamento com motivo e bloqueio de pontuação, tudo no log de auditoria.
- `/app/conquistas`: nível e progresso, saldo, coins a vencer em 30 dias, uso do teto do mês, tabela de pontos, desafios, código de indicação e extrato.
- `/app/loja`: catálogo, resgate (exige plano ativo), cupons de uso único com QR e código, cancelamento com devolução dos coins, e cartão de membro com QR para o preço de membro.
- `/atendente`: o caixa digita o código ou lê o QR pela câmera, vê primeiro nome, plano, desconto de membro e a recompensa, e dá baixa no cupom. Cada consulta fica no log; nenhum dado de saúde aparece.
- `/admin/gamificacao`: regras gerais e pontos por ação, desafios, recompensas (com custo de referência em reais), lojas e atendentes, coins emitidos, resgatados e vencidos por mês.
- Tarefa diária `engajamento.expirar_coins()` (pg_cron): lança o vencimento, avisa quem tem coins vencendo em 30 dias e vence cupons.

### Etapa 9: painéis e LGPD

- `/admin`: receita recorrente por plano, recebido no mês, valores em aberto, novos e encerrados, renovações canceladas, conversão da avaliação avulsa em plano (90 dias), avaliações e treinos do mês, profissionais ativos, assinantes sem profissional, cupons usados e retenção. Só contagens e valores; nenhum dado de saúde individual.
- `/admin/simulador`: margem por cliente e por mês de cada plano (gateway, impostos, horas do profissional, app, coins resgatados, desconto de membro), mistura mensal/anual, margem da avulsa e ponto de equilíbrio. Preços, assinantes e o comportamento real de coins vêm do banco; o resto são estimativas editáveis, nada é salvo.
- `/admin/auditoria`: ações administrativas e acessos a dados de saúde, com filtro por período, ação e pessoa.
- `/pro`: indicadores da carteira (alunos, avaliações do mês, reavaliações atrasadas e próximas, rascunhos, anamneses para revisar, alunos sem treino publicado).
- `/app/privacidade`: quem acessou meus dados de saúde, download dos meus dados (JSON) e pedido de exclusão.
- `/admin/usuarios/[id]`, bloco "Acesso à conta": gera um link de uso único para a pessoa criar outra senha (`/nova-senha`) e exclui contas sem movimento. O que conta como movimento está em `core.movimento_da_conta`. Precisa de `SUPABASE_SERVICE_ROLE_KEY`.
- `/admin/lgpd`: pedidos de exclusão com prazo de 15 dias. A execução cancela a renovação no gateway, apaga saúde, treino, mensagens, agenda, notificações, coins e cupons, apaga os arquivos do storage, anonimiza o cadastro e desativa o login. Ficam, sem nome ou contato, assinaturas e pagamentos (obrigação fiscal) e os logs. Precisa de `SUPABASE_SERVICE_ROLE_KEY`.

## Estrutura

```
apps/web               App Next.js (cliente, profissional, atendente, admin)
packages/protocolos    Motor de cálculo da avaliação física (etapa 1)
supabase/migrations    Migrações SQL (tabelas, funções, políticas de acesso)
supabase/seed.sql      Dados FICTÍCIOS de exemplo (planos, lojas, minutas legais)
supabase/seed_treino.sql  Métodos de série e exercícios genéricos de exemplo
supabase/tests         Testes do banco: migrações, RLS e regras de negócio
docs/pendencias.md     Decisões e revisões que dependem da SHAPE ou do jurídico
```

## Rodando localmente

Pré-requisitos: Node 22, pnpm 10, Docker (para o Supabase CLI).

```bash
pnpm install
npx supabase start              # sobe Postgres, Auth e API locais e aplica migrações + seed
cp .env.example apps/web/.env.local
# preencha NEXT_PUBLIC_SUPABASE_ANON_KEY com o valor mostrado por `npx supabase status`
pnpm dev                        # http://localhost:3000
```

### Primeiro administrador e responsável técnico

Crie uma conta pelo app e depois, no SQL editor do Supabase (Studio local em
http://localhost:54323), rode:

```sql
update core.usuario set papel = 'admin' where email = 'seu-email@exemplo.com';
```

Os demais papéis são definidos pelo próprio admin no painel. O responsável técnico é um
profissional com CREF ativo marcado como RT em Admin > Profissionais.

### Projeto Supabase na nuvem

1. Crie um projeto na região São Paulo e guarde a senha do banco.
2. Em GitHub > Settings > Secrets and variables > Actions, crie o segredo `SUPABASE_DB_URL` com a string do botão Connect > Session pooler (com a senha no lugar de `[YOUR-PASSWORD]`).
3. Rode a ação "Publicar banco" (aba Actions). Ela aplica as migrações que faltam e, na primeira vez, os dados iniciais. Também roda sozinha a cada mudança em `supabase/` na `main`. Para tornar administradora a primeira conta criada no app, rode de novo marcando "promover_primeiro_admin".
4. Em Settings > Data API, inclua `core`, `saude`, `treino`, `engajamento` e `loja` em "Exposed schemas".
5. Em Authentication > URL Configuration, cadastre a URL do app como Site URL e `<url>/auth/callback` em Redirect URLs.
6. Para login por SMS, configure um provedor de SMS em Authentication > Providers > Phone.

### Publicar o app (Vercel)

Importe o repositório na Vercel com Root Directory `apps/web` e as variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (chave publishable) e `SUPABASE_SERVICE_ROLE_KEY` (chave secret). As do Asaas, push e `CRON_SECRET` são opcionais.

## Testes

```bash
pnpm db:test      # 177 testes do banco; precisa de um Postgres 15+ em TEST_DATABASE_ADMIN_URL
pnpm test         # 121 testes unitários (fórmulas, travas, regras, telas)
pnpm typecheck
```

Os testes do banco criam e apagam o banco `shape_test` e simulam o schema `auth` do
Supabase (`supabase/tests/auth_stub.sql`), então rodam em qualquer Postgres, inclusive no CI.

## Variáveis de ambiente

| Variável | Onde | Uso |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | app | URL da API do Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | app | Chave pública (anon); o acesso é limitado pelas políticas RLS |
| `TEST_DATABASE_ADMIN_URL` | testes | Postgres onde os testes podem criar o banco `shape_test` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | app | Chave pública do push (gere com `npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | servidor | Chave privada do push |
| `VAPID_SUBJECT` | servidor | Contato do remetente do push (`mailto:...` da SHAPE) |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor | Só para a rota que despacha push (`/api/notificacoes/despachar`) |
| `CRON_SECRET` | servidor | Senha que a tarefa agendada envia para despachar o push |
| `ASAAS_API_KEY` | servidor | Chave da API do Asaas (sandbox ou produção) |
| `ASAAS_WEBHOOK_TOKEN` | servidor | Token do webhook, o mesmo cadastrado no painel do Asaas |
| `ASAAS_AMBIENTE` | servidor | `sandbox` ou `producao` |

A chave `service_role` nunca vai para o app do navegador: só o servidor a usa, no despacho de push e nas funções de pagamento (registrar o checkout e processar o webhook).

## Regras que o banco garante

- Menores de 18 anos não conseguem se cadastrar.
- Sem aceite dos termos, da política e do consentimento de saúde vigentes, o cadastro falha.
- Consentimentos são imutáveis; revogar marca a data e mantém o registro.
- Só o admin ativa assinaturas manualmente, define papéis e confere CREF; tudo vai para o log de auditoria.
- Uma assinatura ativa por pessoa; um profissional responsável ativo por aluno.
- Profissional só é vinculado com CREF ativo e dentro do limite de alunos.
- Cada pessoa só vê os próprios dados; o profissional vê só os alunos vinculados.
- Dados de saúde só são lidos por funções que registram o acesso; o titular vê esse registro e o admin também.
- Extratos de coins e XP, avaliações assinadas e treinos publicados não podem ser alterados; a única exceção é a rotina de exclusão LGPD executada pelo admin.
- Pontos só por constância; nenhum resultado corporal ou dado médico pontua.

### Temporadas temáticas

- Campanhas de cerca de 3 meses, como eventos: banner oficial no Início (trecho do vídeo em loop, sem som, ou imagem, à escolha do admin), página da temporada, vídeo de lançamento (arquivo ou YouTube), conteúdos livres, missões de constância com selo e, se houver, produtos.
- `/admin/temporadas` cria e configura tudo, com a medida em pixels de cada arte. A temporada nasce em rascunho, tem prévia para o admin e só aparece para os clientes depois de publicada.
- Produto é opcional. Com produto: pré-save grátis, abertura antecipada por plano, reserva com QR (prazo configurável) e pagamento na loja; o `/atendente` lê o mesmo QR e registra a retirada.
- Regras no schema `loja` (funções `ver_temporada`, `fazer_pre_save`, `reservar`, `entregar_reserva`); o cron `shape-temporadas` avisa a abertura, lembra do prazo e vence as reservas. Artes no bucket público `temporadas`.
