# 🥊 Rinq.app

Plataforma mobile de apostas com **moeda virtual fictícia** e **temporadas sazonais**: o mesmo
backend consulta a ESPN para MMA e usa PostgreSQL para galos, contas, apostas e palpites. O usuário escolhe a
temporada no app, que troca paleta, tipografia e vocabulário na hora. Atualizações de tema podem ser publicadas via
**EAS Update (OTA)**, sem gerar APK novo.

| Temporada | `seasonType` | Interface | Vocabulário |
|---|---|---|---|
| 1 — MMA | `HUMAN_MMA` | escura / vermelha | Lutador, Academia, Categoria, Cartel, Round |
| 2 — Galos | `ROBOT_ROOSTER` | terra / âmbar | Galo, Cocheira, Porte, Espora, Rodada |

Destaques:

- **Simulador 2D animado** de cada luta (octógono no MMA, terreiro nos galos) movido pelas estatísticas reais da ESPN.
- **Previsão Monte Carlo** (2.000 lutas simuladas) com chance de vitória, método, round e odd justa.
- **Backtest público**: o próprio app mostra quanto o simulador acerta em lutas reais já encerradas.
- **Você vs máquina**: o usuário palpita antes de ver a simulação e entra num ranking de precisão.

```
rinq-app/
├── backend/    API REST MVC — Fastify + Prisma 7 + PostgreSQL
├── mobile/     App React Native — Expo SDK 58 + expo-updates
├── admin/      Painel web React + Vite para administradores
└── docker-compose.yml
```

---

## ✅ Pré-requisitos

- **Node.js 20.19+** (testado no 24)
- **Docker** (para o PostgreSQL) — ou um Postgres próprio
- App **Expo Go** no celular, ou emulador Android / simulador iOS

---

## 🚀 Rodando o projeto (4 passos)

### 1. Suba o banco

Na raiz do projeto:

```bash
docker compose up -d
```

Isso cria um PostgreSQL em `localhost:5432` (usuário `rinq`, senha `rinq`, banco `rinq`).

### 2. Prepare o backend

```bash
cd backend
npm install
cp .env.example .env        # já vem apontando para o banco do docker
npx prisma migrate dev      # cria as tabelas
npm run db:generate         # gera o cliente Prisma usado pela API
npm run db:seed             # contas demo, 14 galos, 8 rinhas abertas e 5 encerradas
npm run dev                 # API em http://localhost:3333
```

Deve aparecer no terminal: `Rinq API no ar — temporada ativa: HUMAN_MMA`.
Teste rápido: <http://localhost:3333/health>

### 3. Rode o app

Em **outro terminal**:

```bash
cd mobile
npm install
npm start                   # abre o Expo — escaneie o QR Code com o Expo Go
```

> **Não precisa configurar IP.** O app descobre o endereço do backend a partir do
> host do Metro. Se precisar forçar, crie `mobile/.env` com:
> `EXPO_PUBLIC_API_URL=http://192.168.0.10:3333`

### 4. Use o app

1. Crie uma conta `PLAYER` ou entre com `demo@rinq.app` / `player123`.
2. Escolha a temporada no seletor **MMA | Galos** do topo. O app troca de cara e de vocabulário
   na hora e lembra a escolha no aparelho. Na primeira abertura vale a temporada padrão de `GET /season`.
3. Toque em uma **odd** para abrir a folha de aposta, escolha o valor e confirme.
   O saldo desconta na hora (débito atômico no backend).
4. Toque em **Palpitar e simular** em um card: faça seu palpite e assista à luta simulada.
5. Acompanhe seus palpites, o ranking de precisão e a confiabilidade do simulador na aba **Palpites**.

### 5. Rode o painel administrativo

Com o backend rodando, em outro terminal:

```bash
cd admin
npm install
npm run dev
```

Acesse <http://localhost:5173/> e entre com a conta `ADMIN` criada pelo seed:

```text
E-mail: admin@rinq.app
Senha: admin12345
```

O painel permite acompanhar o card e as apostas das duas temporadas (o seletor da barra lateral só
escolhe qual temporada você está gerenciando). Na temporada de galos, a administração cadastra competidores,
cria lutas e registra resultados. O card de MMA é gerenciado pela ESPN.

---

## 🍎 Rodando no simulador do iPhone (Mac)

Requer o **Xcode** instalado. Com o banco e a API rodando:

```bash
cd mobile
npm run ios
```

O comando abre o simulador, instala o Expo Go e carrega o app.

---

## 🔁 Temporadas

### Escolha do usuário

Cada usuário alterna entre **MMA** e **Galos** no seletor do topo do app, a qualquer momento. A escolha
fica salva no aparelho (`mobile/src/lib/seasonPreference.ts`). Nem o painel nem a API trocam a temporada
de ninguém.

### Temporada padrão (servidor)

`ACTIVE_SEASON` no `backend/.env` define só a temporada em que o app abre na primeira vez
(e o padrão das rotas quando `?season=` não é enviado). Reinicie a API depois de mudar:

```env
ACTIVE_SEASON=ROBOT_ROOSTER
SEASON_LABEL="Temporada 2 — Circuito Galos"
EAS_CHANNEL=season-robot
```

### No app publicado (OTA de verdade)

Uma vez só, para ligar o projeto ao EAS:

```bash
cd mobile
npm install -g eas-cli
eas login
eas init                    # cria o projeto e grava extra.eas.projectId
eas update:configure        # grava updates.url no app.json
eas build --profile production --platform android   # gera o APK/AAB (uma vez)
```

Depois, a cada temporada — só JavaScript, sem build nova:

```bash
npm run ota:publish:robot   # eas update --branch season-robot
npm run ota:switch:robot    # aponta o canal production para essa branch
```

Para voltar: `npm run ota:switch:mma`.
O app checa atualização no boot e ao voltar do background (`src/hooks/useOtaUpdates.ts`)
e mostra um banner "Nova temporada disponível" com o botão **Aplicar**.

---
## 👤 Usuários de demonstração (criados pelo seed)

| Papel | E-mail | Senha |
|---|---|---|
| Admin | `admin@rinq.app` | `admin12345` |
| Player | `demo@rinq.app` | `player123` |

## 📡 Endpoints

### 📚 Documentação interativa (Swagger)

O backend publica a especificação OpenAPI e a interface Swagger UI:

- Interface: <http://localhost:3333/docs>
- Documento JSON: <http://localhost:3333/docs.json>

Para configurar e executar o Swagger do zero:

```bash
cd backend
npm install
cp .env.example .env
npx prisma migrate dev
npm run db:generate
npm run db:seed
npm run dev
```

Com a API em execução, abra `http://localhost:3333/docs` no navegador. Para testar
rotas protegidas, use **Authorize**, informe `Bearer SEU_TOKEN_JWT` e clique em **Authorize**.
O token é obtido em `POST /auth/login`. A documentação é gerada a partir da configuração
em `backend/src/config/swagger.ts` e acompanha as rotas atuais da API.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Status da API |
| GET | `/season` | Temporada padrão do primeiro acesso (o usuário troca no app) — RF06 |
| POST | `/auth/register` | Cadastro público; sempre cria `PLAYER` |
| POST | `/auth/login` | Login de `PLAYER` ou `ADMIN`; devolve JWT |
| GET | `/auth/me` | Usuário autenticado |
| GET | `/users/me/bets` | Apostas do player autenticado |
| POST | `/users/me/daily-bonus` | Resgata o bônus diário |
| GET | `/users/me/predictions?season=` | Meus palpites e desempenho contra a máquina |
| GET | `/admin/bets` | Todas as apostas; somente `ADMIN` |
| GET | `/competitors?season=` | Catálogo de competidores — RF02 |
| GET | `/competitors/:id` | Detalhe do competidor |
| POST | `/competitors` | Cadastro de galos por `ADMIN` |
| GET | `/fights?season=&includeFinished=&take=` | Card de lutas — RF03 |
| GET | `/fights/:id` | Detalhe da luta |
| GET | `/fights/:id/simulation?seed=` | Previsão Monte Carlo, fatores e uma luta simulada evento a evento |
| GET | `/fights/backtest?season=` | Desempenho do simulador em lutas já encerradas |
| GET | `/fights/odds/preview?competitorAId=&competitorBId=` | Simulação de odds — RF04 |
| POST | `/fights` | Cria confronto de galos por `ADMIN` |
| POST | `/fights/:id/finish` | Encerra e liquida uma luta de galos por `ADMIN` |
| POST | `/bets` | Efetiva aposta; somente `PLAYER` — RF05 |
| GET | `/bets/:id` | Detalhe da própria aposta ou acesso `ADMIN` |
| POST | `/predictions` | Registra um palpite (antes da luta); somente `PLAYER` |
| GET | `/predictions/leaderboard?season=` | Ranking por precisão dos palpites |

### Papéis e permissões

- `PLAYER`: consultar temporada, competidores e lutas; simular lutas; criar apostas e palpites; consultar apenas os seus.
- `ADMIN`: gerenciar os galos e suas lutas, consultar apostas e operar o painel administrativo.
- O cadastro público nunca aceita `role`; uma conta só pode virar `ADMIN` por seed ou operação administrativa protegida.
- O `userId` não é aceito para efetivar aposta: ele é obtido do JWT autenticado.

Exemplos:

```bash
# apostar
curl -X POST localhost:3333/bets -H 'Content-Type: application/json' -d '{
  "fightId": "<id>", "chosenWinnerId": "<id>", "amount": 200
}'

# encerrar a luta (sem winnerId = empate, estorna tudo)
curl -X POST localhost:3333/fights/<id>/finish \
  -H 'Content-Type: application/json' -d '{"winnerId":"<id>"}'
```

---

## 🧮 Como as odds são calculadas (`OddsService`)

```
força   = (V + 0,5·E + 1) / (total + 2)      ← suavização de Laplace
prob.   = força_A / (força_A + força_B)      ← normalização, clamp em [5%, 95%]
odd     = 1 / (prob · 1,10)                  ← margem da casa de 10%
piso    = 1,05                               ← odd mínima
```

As odds das lutas de galos são congeladas na criação do card. Para MMA, o Rinq calcula
a cotação com os cartéis publicados pela ESPN e a confirma ao aceitar a aposta. O app envia
`expectedOdd` para pedir uma nova confirmação se a cotação exibida tiver mudado. O valor
gravado em `oddAtPlacement` determina o pagamento de cada bilhete.

---

## 🎮 Simulador de lutas

`GET /fights/:id/simulation` roda o motor de `backend/src/services/FightSimulationService.ts` (regras puras,
sem Prisma nem HTTP) e o app anima o resultado em 2D (`mobile/src/components/simulator/`).

1. **Atributos (0–100)** em seis eixos: trocação, potência, quedas, finalização, defesa e cardio.
   - **MMA:** vêm das estatísticas de carreira da ESPN (golpes significativos por minuto e precisão,
     quedas a cada 15 min, vitórias por nocaute e por finalização, derrotas) e do estilo de luta.
   - **Galos:** vêm do porte em kg, da especialidade (espora, lâmina, couraça, voo…) e do cartel.
2. **Luta:** 3 rounds de trocas sorteadas conforme atributos e cansaço. Termina em nocaute,
   finalização ou decisão dos juízes (10-9 por round). O gerador é determinístico por `seed`.
3. **Previsão Monte Carlo:** a mesma luta roda 2.000 vezes. A resposta traz a chance de vitória,
   o método, o round em que a luta acaba, a odd justa (`1 ÷ chance`) e os três atributos que mais pesaram,
   com o dado real por trás de cada um.
4. **Calibração:** a frequência bruta das simulações é confiante demais. A chance exibida encolhe pela
   metade a distância até 50% (`CALIBRATION_SHRINK`). O app mostra as duas.

### Backtest: o simulador é confiável?

`GET /fights/backtest` roda o simulador nas lutas de MMA encerradas nos últimos 90 dias e compara com o
resultado real. Antes de avaliar, o cartel de cada luta é recalculado **sem o resultado dela** (a ESPN
mostra o cartel atual, que já inclui a luta). A calibração foi ajustada em 100 lutas mais antigas e avaliada
em 100 lutas mais recentes:

| Modelo | Acerto do vencedor | Brier (menor = melhor) |
|---|---|---|
| Cara ou coroa | 50% | 0,250 |
| Só o cartel (odds do app) | 61% | 0,241 |
| Simulador sem calibração | 57% | 0,258 |
| **Simulador calibrado** | 57% | **0,237** |

O simulador estima probabilidades melhor que o acaso e que o cartel, mas acerta o vencedor com menos
frequência que o cartel. Limitação conhecida: as estatísticas de golpes e quedas são da carreira atual e ainda
incluem a luta avaliada. Na temporada de galos (fictícia), o backtest usa as rinhas encerradas pelo admin.

### Palpites: você vs máquina

O usuário palpita **antes** de ver os números da simulação (vencedor, método, round e certeza de 50% a 95%).
O backend guarda a chance que a máquina dava ao mesmo vencedor. Quando a luta termina, o palpite é pontuado
(`backend/src/services/PredictionService.ts`, consultado no máximo uma vez por minuto):

- **Pontos:** 10 pelo vencedor, +5 pelo método e +5 pelo round (este só em nocaute ou finalização).
- **Precisão:** erro quadrático (Brier) entre a certeza e o resultado, convertido para 0–100
  (50 = chutar sempre 50%; 100 = perfeito). O mesmo cálculo vale para a máquina, e o app mostra quem chegou mais perto.
- **Ranking:** ordenado por precisão, não por moedas. Palpites não movimentam moedas.
- **Galos:** o resultado oficial só registra o vencedor, então método e round não são pontuados.
- *No contest* e lutas canceladas anulam o palpite.

---

## MMA com dados da ESPN

- O card usa o [Scoreboard de MMA da ESPN](https://site.api.espn.com/apis/site/v2/sports/mma/all/scoreboard).
  A janela é de 120 dias para próximas lutas e, com `includeFinished=true`, inclui os últimos 90 dias.
  O catálogo lista os lutadores presentes nos cards futuros publicados.
- `GET /competitors/espn-<athleteId>` retorna o perfil, estatísticas, histórico e próximas lutas. No app,
  toque no nome de um lutador no card para abrir esse perfil. A cobertura histórica varia por atleta.
- `GET /fights/espn-<eventId>-<competitionId>` consulta um confronto. Para apostar, envie esse identificador
  e o `chosenWinnerId` no formato `espn-<athleteId>`. O backend valida a escalação e o status na ESPN antes do débito.
- O backend consulta o resultado das apostas pendentes a cada minuto, após concluir a rodada anterior.
  Vitória paga o retorno do bilhete. Empate, *no contest*, cancelamento confirmado ou troca de adversário
  estornam a aposta. Falhas de comunicação e resultados inconclusivos mantêm o bilhete pendente para nova consulta.
- Os endpoints da ESPN respondem sem chave e podem mudar. As consultas de leitura usam cache em memória
  de até um minuto. Se a ESPN estiver indisponível, as rotas afetadas respondem `503 ESPN_UNAVAILABLE`.

### Atualização de um banco existente

Pare a API e, em `backend/`, execute `npx prisma migrate deploy` e `npm run db:generate` antes de subir
a nova versão. As migrações `*_predictions` e `*_prediction_competitor_ids` criam a tabela de palpites. A migração remove o catálogo fictício de MMA, mantém os bilhetes antigos consultáveis
e estorna as apostas de MMA ainda pendentes. Os bilhetes retêm IDs, nomes, horário, seleção e odds para
consulta e liquidação, enquanto o perfil e as estatísticas vêm da ESPN. O seed recria os dados de demonstração.

---

## 🗂️ Arquitetura MVC (backend)

```
backend/src/
├── controllers/   ciclo HTTP: valida (zod), orquestra, responde
├── models/        persistência via Prisma + transações
├── views/         serializadores JSON (DTOs)
├── services/      odds, ESPN, simulador (puro), análise/backtest e pontuação de palpites
├── config/env.ts  temporada ativa e variáveis
├── config/swagger.ts especificação OpenAPI e Swagger UI
├── lib/           client Prisma, erros de domínio, validação
└── server.ts      rotas + tratamento de erros
```

Regras que valem a pena conhecer:

- **Atomicidade (RNF02):** apostar debita a carteira com a checagem de saldo dentro do
  `WHERE` (`updateMany`), dentro de `prisma.$transaction`. Testado com 10 apostas
  simultâneas de 200 moedas em um saldo de 1500 → 7 aceitas, 3 recusadas, saldo final 100.
- **Encerrar luta de galos** atualiza o cartel dos dois competidores **e** liquida todas as apostas na
  mesma transação. Empate (`winnerId` nulo) estorna todos os valores (`VOID`).
- O DTO de competidor é comum às duas temporadas. O tema define os rótulos de `specWeight` e `specStyle`.

## 🎨 Camada de tema (mobile)

```
mobile/src/
├── theme/            types.ts · mmaTheme.ts · roosterTheme.ts · index.tsx (ThemeProvider + selectSeason)
├── api/client.ts     fetch tipado + DTOs espelhando as Views
├── hooks/            useOtaUpdates.ts (EAS Update) · useBacktest.ts
├── lib/              sessionStorage.ts (JWT) · seasonPreference.ts (temporada escolhida)
├── components/       FightCard · BetSheet · FighterDetails · Icon · UpdateBanner
│   └── simulator/    FightSimulator (arena + HUD + previsão) · Sprites (SVG) · PredictionForm
├── screens/          Home · Predictions · MyBets · Profile · Auth · MainNavigator
└── App.tsx
```

Os componentes não fixam cor nem vocabulário de temporada: tudo vem de `useSeasonTheme()`
(`theme.palette`, `theme.typography`, `theme.dictionary`), inclusive a narração do simulador
(`dictionary.simulation`). Ícones vêm de `components/Icon.tsx` (lucide); o app não usa emojis.

---

## 🛠️ Scripts úteis

**backend/**

| Comando | O que faz |
|---|---|
| `npm run dev` | API com reload |
| `npm run typecheck` | TypeScript estrito |
| `npm run db:seed` | **Apaga o banco** e recria contas demo, 14 galos e 13 rinhas |
| `npm run db:reset` | Zera o banco e roda migrações + seed |
| `npm run db:studio` | Prisma Studio (GUI do banco) |

**mobile/**

| Comando | O que faz |
|---|---|
| `npm start` | Expo dev server |
| `npm run typecheck` | TypeScript estrito |
| `npm run ota:publish:mma` \| `:robot` | Publica bundle da temporada |
| `npm run ota:switch:mma` \| `:robot` | Aponta o canal para a temporada |

---

## 🧯 Problemas comuns

| Sintoma | Solução |
|---|---|
| App mostra "Não foi possível falar com a API" | O backend está rodando? Celular na mesma Wi-Fi? Use `EXPO_PUBLIC_API_URL` |
| `Can't reach database server` | `docker compose up -d` e confira o `DATABASE_URL` do `.env` |
| `Usuário demo (rode o seed)` | Rode `npm run db:seed` no backend |
| Temporada padrão não mudou após editar `ACTIVE_SEASON` | Reinicie a API (o `.env` é lido no boot). Quem já escolheu uma temporada no app continua nela |
| Backtest demora na primeira abertura | Normal: busca as estatísticas de ~200 lutadores na ESPN e fica em cache por 6 h |
| OTA não faz nada em dev | Esperado: `expo-updates` só opera em build de release (`Updates.isEnabled === false` no Expo Go) |

> ⚠️ As moedas são **fictícias**. Não há dinheiro real, depósito ou saque em nenhum ponto do sistema.
