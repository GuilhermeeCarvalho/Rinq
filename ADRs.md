# Registros de Decisões de Arquitetura (ADRs)

Este arquivo registra as decisões arquiteturais observadas no Rinq e adotadas para orientar sua evolução. As ADRs refletem a implementação revisada em 27/11/2026.

## ADR-001 — Backend como monólito modular

- **Status:** Adotada
- **Contexto:** O app móvel e o painel administrativo precisam compartilhar regras de negócio, autenticação e acesso aos dados.
- **Decisão:** Manter uma única API REST em Node.js, Fastify e TypeScript, organizada em controllers, models, services e views.
- **Consequências:** A operação e as transações ficam centralizadas. Os módulos devem continuar separados por responsabilidade para evitar acoplamento conforme o backend crescer.

## ADR-002 — PostgreSQL e Prisma para persistência

- **Status:** Adotada
- **Contexto:** Contas, saldos, apostas, galos, lutas e palpites precisam persistir e manter relações consistentes.
- **Decisão:** Usar PostgreSQL como banco relacional, Prisma como acesso a dados e migrações versionadas para evoluir o schema. O Compose disponibiliza o banco no ambiente local.
- **Consequências:** O banco é dependência central do backend; mudanças de schema devem ser feitas por migrações e acompanhadas da geração do cliente Prisma.

## ADR-003 — Fonte de dados própria para cada modalidade

- **Status:** Adotada
- **Contexto:** O card de MMA é obtido de uma fonte esportiva externa, enquanto os galos e suas lutas são cadastrados pela administração.
- **Decisão:** Consultar a ESPN para atletas, cards, estatísticas e resultados de MMA; persistir no PostgreSQL os galos, lutas, resultados e palpites da modalidade de galos.
- **Consequências:** O MMA depende da disponibilidade e do formato da ESPN. A modalidade de galos permanece sob controle local e não depende da ESPN.

## ADR-004 — Clientes separados sobre uma API compartilhada

- **Status:** Adotada
- **Contexto:** Apostadores usam um app móvel, enquanto administradores precisam de uma interface própria para gerir cards, usuários e apostas.
- **Decisão:** Desenvolver o app móvel com React Native e Expo e o painel com React, Vite e TypeScript. Ambos consomem a mesma API; nenhum cliente acessa o PostgreSQL diretamente.
- **Consequências:** Cada interface pode evoluir separadamente, mas alterações nos contratos da API precisam considerar os dois clientes.

## ADR-005 — Escopo da seleção de temporada

- **Status:** Adotada
- **Contexto:** O app oferece MMA e Galos. A configuração do servidor fornece um padrão inicial, e o painel precisa alternar entre temporadas para administrá-las.
- **Decisão:** `ACTIVE_SEASON` define o padrão informado por `GET /season` e usado quando uma requisição não informa `season`. No app, a escolha do usuário é local e persistida no aparelho. No painel, o seletor apenas troca a temporada exibida e gerenciada; não altera a configuração global do servidor. As rotas de listagem recebem a temporada desejada como parâmetro.
- **Consequências:** A escolha do painel não muda a temporada inicial dos usuários nem exige uma rota `PUT /season`. O backend mantém `/season` somente para leitura; a configuração padrão é alterada por ambiente e requer reinício da API.

## ADR-006 — Autenticação por token e autorização por papel

- **Status:** Adotada
- **Contexto:** O cadastro público, as operações de apostador e a administração têm permissões diferentes.
- **Decisão:** Usar JWT Bearer na API, papéis `PLAYER` e `ADMIN` para autorização no servidor e hash de senha com salt usando `scrypt`. No app nativo, guardar o token no SecureStore.
- **Consequências:** As permissões são aplicadas no backend, não apenas escondidas na interface. Em produção, `JWT_SECRET` precisa ser configurado com um segredo seguro; o valor padrão existente é destinado ao desenvolvimento.

## ADR-007 — Saldo fictício e apostas transacionais

- **Status:** Adotada
- **Contexto:** O produto usa moedas virtuais e precisa evitar saldo negativo ou apostas parcialmente gravadas quando há falha.
- **Decisão:** Debitar o saldo, registrar a aposta e liquidar pagamentos dentro de transações no banco. Registrar na aposta a odd e o retorno potencial calculados no momento da confirmação; para lutas externas de MMA, guardar também um snapshot do bilhete.
- **Consequências:** A aposta não depende de dinheiro ou de um gateway de pagamento. O histórico preserva os valores usados mesmo se dados externos ou odds futuras mudarem.

## ADR-008 — Odds determinísticas baseadas no cartel

- **Status:** Adotada
- **Contexto:** O sistema precisa calcular odds para lutas próprias e para lutas de MMA sem depender de uma casa de apostas externa.
- **Decisão:** Calcular probabilidades a partir de vitórias, derrotas e empates, aplicar suavização e limites, e incluir margem da casa de 10%. Congelar a odd na efetivação da aposta.
- **Consequências:** O cálculo é reproduzível e igual nas temporadas, mas representa odds simuladas pelo Rinq, não cotações reais de mercado.

## ADR-009 — Simulação e palpites separados das apostas

- **Status:** Adotada
- **Contexto:** O app oferece uma previsão de luta e uma disputa de precisão entre usuário e modelo além das apostas com moedas.
- **Decisão:** Usar um simulador determinístico por semente, com previsão Monte Carlo (2.000 execuções por padrão) e calibração baseada em backtest. Persistir palpites e pontuações separadamente das apostas; palpites não movimentam saldo.
- **Consequências:** Uma simulação pode ser repetida para análise e depuração. Resultados de galos são fictícios e dependem dos atributos e resultados registrados; previsões não devem ser apresentadas como garantias.

## ADR-010 — Atualizações JavaScript via EAS Update

- **Status:** Adotada
- **Contexto:** Temas e conteúdo sazonal podem mudar sem exigir uma nova instalação para cada atualização de interface.
- **Decisão:** Usar Expo Updates/EAS Update para distribuir alterações compatíveis do bundle JavaScript e dos recursos do app.
- **Consequências:** Atualizações de código nativo ou de dependências nativas continuam exigindo uma nova build distribuída pelas plataformas.
