# AgroIntegra — demo

Versão de demonstração do sistema de assistência técnica rural. Veja [o plano do MVP](docs/plano_mvp_agrointegra.md).

O [cadastro fechado por convite](docs/cadastro-por-convite.md) está implementado com área administrativa, vínculo de organização e integração server-only com Supabase Auth. O documento explica ativação, segurança e testes. Supabase Auth/cadastro remoto permanecem desativados até configurar e homologar o projeto. O [plano anterior de preparação](docs/preparacao-supabase.md) registra a arquitetura de partida.

## Como rodar

Requisitos: Node.js 22 ou mais novo e **Docker** (Docker Desktop no Windows/macOS). O Docker é obrigatório: o banco usa PostgreSQL + PostGIS para os mapas e a demarcação de propriedades.

```bash
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
npm run setup        # sobe o banco, gera o Prisma Client, aplica as migrações e cria os usuários da demo
npm run demo:reset   # carrega os dados fictícios da demonstração (apaga os atendimentos atuais) + demarcação no mapa
npm run dev          # API (http://localhost:3001) e painel (http://localhost:3000) juntos; Ctrl+C encerra os dois
```

Usuários da demo (fictícios), senha `demo1234`:

- `coordenacao@agrointegra.demo`: perfil Coordenação
- `tecnico@agrointegra.demo`: perfil Técnico
- `admin@agrointegra.demo`, senha `admin`: perfil Coordenação, só para uso local

## App desktop (macOS, Tauri)

`apps/desktop` abre o painel numa janela própria do macOS, com barra de título integrada, ícone redondo e instalador `.dmg` de arrastar para Aplicativos. Detalhes, distribuição e limites: [docs/desktop.md](docs/desktop.md).

**O app não leva servidor dentro:** ele abre o painel AgroIntegra hospedado (Next.js + API + banco). Na primeira abertura, o app pede o endereço `https://` do painel da organização. Em desenvolvimento, usa `http://localhost:3000`.

```bash
npm run desktop:dev            # sobe API + painel (npm run dev) e abre a janela; o banco precisa estar no ar
npm run desktop:dmg            # instalador para o processador deste Mac (apps/desktop/src-tauri/target/release/bundle/dmg/)
npm run desktop:dmg:universal  # instalador para Apple Silicon + Intel (precisa do alvo x86_64-apple-darwin no rustup)
npm run desktop:verify -- <arquivo.dmg> [--universal] [--production]
```

Ainda **não está pronto para distribuição pública**: o instalador é assinado só ad-hoc, sem Developer ID nem notarização da Apple, e não há endereço de produção definido. Veja [docs/desktop.md](docs/desktop.md#distribuição).

## Demonstração

- Roteiro de 15 minutos: `docs/roteiro_demo.md`.
- Gravação de backup do ensaio: `docs/demo/ensaio-demo.mp4`.
- `npm run demo:reset` recria os dados fictícios com datas relativas a hoje: 140 produtores em 7 comunidades inventadas, visitas desde janeiro, solicitações em todas as colunas e 4 programas. Rode no dia da apresentação e depois de cada ensaio.
- Usuários extras (técnicos): `tecnico2@agrointegra.demo` e `tecnico3@agrointegra.demo`, mesma senha.

## Banco de dados

- `npm run db:up` sobe o PostgreSQL 16 + PostGIS 3.5 (`docker-compose.yml`, imagem `postgis/postgis:16-3.5-alpine`) na porta 5433 e cria os bancos `agrointegra` e `agrointegra_test`.
- `npm run db:down` para o banco.
- Sem Docker o comando para com uma mensagem explicando como instalar. Se a porta 5433 já estiver ocupada por outro PostgreSQL, ele precisa ter a extensão PostGIS.
- Use `127.0.0.1` (e não `localhost`) no `DATABASE_URL`: no Docker Desktop do Windows a porta pode não ser encaminhada em IPv6.

## Documentação da API (OpenAPI)

Com a API rodando: interface em http://localhost:3001/docs e especificação em http://localhost:3001/docs/openapi.json.
Para testar rotas protegidas na interface, faça login em `POST /auth/login` e use o `accessToken` em **Authorize**.

- `API_DOCS_ENABLED` (em `apps/api/.env`): `true` liga, `false` desliga. Sem valor, fica ligada fora de produção (`NODE_ENV` diferente de `production`).
- Em produção, deixe desligada ou restrinja o acesso.

## Módulo geo: mapa, demarcação, importação e exportação

O banco calcula área (ha), perímetro (m) e comprimento (m) sobre o elipsoide (PostGIS, `geography`). A área declarada da propriedade (documento do CAR) continua separada da calculada.

| Rota | Para quê |
| --- | --- |
| `GET /properties/geojson` | Mapa territorial: propriedade demarcada sai como polígono; sem demarcação, sai como ponto (lat/lng digitada). Filtros: `community`, `mainActivity`, `programId`, `technicianId`, `requestStatus` (`OPEN` = não concluída), `bbox`, `limit`. Sem CPF. |
| `GET /properties/geojson/filters` | Valores existentes para os filtros. |
| `GET /properties/near?lat&lng&radius` | Propriedades num raio em metros (máximo 50 km). |
| `GET`/`POST /properties/:id/features` | Feições da propriedade: perímetro, talhão, APP, reserva legal, sede, benfeitoria, água, estrada. |
| `GET`/`PATCH`/`DELETE /features/:id` | Uma feição. `PATCH` aceita `expectedVersion` (responde 409 se outra pessoa salvou antes). Excluir é da coordenação ou de quem desenhou. |
| `GET /features/:id/history` | Versões da demarcação, inclusive a exclusão. |
| `POST /features/validate` | Valida e, se inválida, propõe correção (`ST_MakeValid`) sem gravar. |
| `POST /properties/:id/features/import?dryRun=true` | Relatório por feição sem gravar. Sem `dryRun`, grava tudo ou nada (422 com o relatório se algo estiver errado). Recebe GeoJSON: KML/KMZ/Shapefile são convertidos no navegador. |
| `GET /properties/:id/features/export?format=` | `geojson`, `kml`, `kmz` ou `shp`. |

**No painel**

- **Cadastro do produtor:** a seção opcional "Primeira propriedade e demarcação" permite desenhar o perímetro sobre o satélite (ou importar o arquivo do CAR) já no cadastro. O mesmo campo aparece em "Adicionar/Editar propriedade" na página do produtor.
- **Mapa da propriedade** (`/propriedades/:id/mapa`): todas as feições, edição com histórico de versões, importação e exportação.
- **Mapa territorial** (`/mapa`, no menu): propriedades por comunidade, produção, programa, técnico e situação do atendimento.
- A área declarada (digitada) e a demarcada (calculada) aparecem lado a lado nas listas de propriedades.

**Configuração do mapa** (`apps/web/.env.local`, tudo opcional; ver `apps/web/.env.example`)

| Variável | Padrão |
| --- | --- |
| `NEXT_PUBLIC_MAP_SATELLITE_URL` | Esri World Imagery. Os termos da Esri restringem o uso do endereço público fora dos produtos dela: para produção, use conta Esri ou MapTiler. |
| `NEXT_PUBLIC_MAP_SATELLITE_ATTRIBUTION` | Atribuição da Esri (sempre visível no mapa). |
| `NEXT_PUBLIC_MAP_SATELLITE_MAXZOOM` | `17`. Acima disso o mapa amplia a última imagem (a Esri não tem zoom maior em boa parte do Pará). |
| `NEXT_PUBLIC_MAP_LABELS_URL` | Rótulos e limites municipais da Esri; `none` desliga. |
| `NEXT_PUBLIC_MAP_DEFAULT_CENTER` / `_ZOOM` | Canaã dos Carajás (PA), município do piloto: `-49.8786,-6.4966`, zoom `11`. |

O `npm run dev` e o `npm run build` do web copiam o worker do MapLibre para `apps/web/public/maplibre/` (arquivo gerado, fora do git). Sem ele, o mapa mostra o satélite mas nenhuma camada.

**Dados de demonstração:** `npm run demo:geo` (já incluído no `demo:reset`) desenha perímetros, talhões, sedes e córregos **fictícios** para as propriedades da demo, na zona rural a sudeste de Canaã dos Carajás. As formas são sorteadas com semente fixa e não representam imóveis reais.

**Compatibilidade com CAR/SICAR e SIGEF**

- `format=shp` gera um zip com um shapefile por tema (`AREA_IMOVEL`, `APP`, `RESERVA_LEGAL`, `TALHAO`, ...), em SIRGAS 2000 geográfico (EPSG:4674), com `.prj` e `.cpg` (UTF-8). No SICAR, cada tema é importado separadamente.
- As coordenadas são registradas em WGS 84 e exportadas sem transformação: a diferença para o SIRGAS 2000 é de centímetros.
- Para o SIGEF, o sistema importa a parcela baixada do próprio SIGEF ou do CAR (Shapefile/KML) e exporta o perímetro para o profissional credenciado. O envio oficial (planilha de vértices) continua fora do escopo.
- Os arquivos são apoio técnico: não substituem o cadastro no CAR nem a certificação no SIGEF. Validar com a agrônoma da secretaria antes do piloto.

## Clima (módulo clima)

Previsão do tempo por propriedade e por município (`apps/api/src/clima`). Aparece no mapa da propriedade (`/propriedades/:id/mapa`).

| Fonte | O que traz | Acesso e licença |
| --- | --- | --- |
| **INMET** (principal) | Por município (código IBGE), até 5 dias; os primeiros por manhã, tarde e noite. Mínima e máxima, umidade, vento e resumo. Sem chuva em mm. | Endpoint público `apiprevmet3.inmet.gov.br`, sem chave. Não tem documentação nem termos publicados: o formato foi conferido em 18/11/2026 e é validado no código. |
| **Open-Meteo** (reserva e previsão no ponto) | Por coordenada da propriedade (arredondada a 0,01°, cerca de 1 km), até 16 dias, com chuva em mm e probabilidade. | O plano grátis é **só para uso não comercial** (avaliação e protótipo). Em produção (`NODE_ENV=production`) só liga com `OPEN_METEO_API_KEY` do plano comercial. Dados CC BY 4.0: o crédito aparece na tela. |
| IBGE (localidades) | Converte cidade e UF do cadastro no código do município. | API pública. |

- `GET /clima/properties/:id`: INMET pelo município do cadastro (sem cidade/UF, usa `CLIMA_DEFAULT_IBGE`) e, se o Open-Meteo estiver ligado e a propriedade tiver localização, a previsão no ponto. Cada previsão traz fonte, local, data/hora do dado e crédito.
- `GET /clima/municipalities/:ibge`: previsão do INMET para um município.
- **Cache e reserva:** a última previsão válida fica na tabela `WeatherForecast`, por organização. Dentro da validade (`CLIMA_CACHE_MINUTES`, padrão 180) a fonte não é consultada. Se a fonte falhar, a tela mostra o último valor com aviso de desatualizado e a API espera `CLIMA_FAILURE_BACKOFF_MINUTES` antes de tentar de novo; sem nenhum valor guardado, responde 503 com mensagem em português.
- Toda chamada tem timeout (`CLIMA_TIMEOUT_MS`), até 2 novas tentativas com espera progressiva só para falha temporária (rede, 429, 5xx) e log estruturado em JSON (a chave do Open-Meteo não aparece no log).
- Variáveis em `apps/api/.env.example` (bloco "Módulo clima").

### Alertas de clima (avisos do INMET)

Avisos meteorológicos oficiais do INMET (os mesmos de alertas2.inmet.gov.br): tempestade, onda de calor, baixa umidade, chuvas intensas etc.

| Fonte | O que traz | Acesso e licença |
| --- | --- | --- |
| **INMET** `GET apiprevmet3.inmet.gov.br/avisos/ativos` | Avisos ativos e futuros do Brasil: evento, grau (Perigo Potencial, Perigo, Grande Perigo), início e fim (horário de Brasília), riscos, instruções, códigos IBGE dos municípios e polígono da área. | Público, sem chave. Pelo RSS do INMET, o conteúdo pode ser reproduzido desde que citada a fonte: o crédito aparece com os avisos. Sem documentação publicada: o formato foi conferido em 16/12/2026 e é validado no código (`src/clima/inmet-alerts.ts`). |

- **Consulta agendada** a cada 30 minutos (`CLIMA_ALERTS_CRON`) e ao subir a API, se a última tiver mais de 30 minutos. A coordenação pode mandar consultar agora (`POST /clima/alerts/refresh`).
- **Tabelas:** `WeatherAlert` e `WeatherAlertImport` são **globais** (aviso público, igual para todas as organizações; mesma exceção do `MarketPrice`). Por organização: `WeatherAlertProperty` (propriedades atingidas) e `WeatherAlertNotice` (notificação já enviada).
- **Reemissão:** o INMET mantém o número do aviso (`id_aviso`) e aumenta a sequência; a mais recente substitui a anterior. Aviso que some da lista antes do fim fica encerrado (`endedAt`). Encerrados há mais de `CLIMA_ALERTS_RETENTION_DAYS` (365) são apagados.
- **Propriedades atingidas** (recalculado a cada consulta, no PostGIS), da mais precisa para a menos precisa:
  1. perímetro demarcado cruza o polígono do aviso;
  2. sem perímetro, o ponto (lat/lng) da propriedade está dentro do polígono;
  3. sem localização, o município do cadastro (cidade/UF → IBGE) está na lista do aviso;
  4. sem localização nem cidade, o município padrão (`CLIMA_DEFAULT_IBGE`), como na previsão.
- **Notificação** (sino) para coordenação e técnicos da organização: uma por aviso que atinge propriedades dela, e de novo só se uma reemissão subir o grau. Grau mínimo em `CLIMA_ALERTS_NOTIFY_MIN_SEVERITY` (padrão: todos). O produtor ainda não recebe: a API não tem login do agricultor (ver `apps/mobile/API.md`, seção 4); a ligação aviso → propriedade já fica gravada para isso.
- **Falha do INMET** não apaga nada: as telas continuam com os últimos avisos e, sem consulta bem-sucedida há mais de `CLIMA_ALERTS_STALE_MINUTES` (90), mostram aviso de desatualizado.
- **Telas** (na interface, "Alertas de clima", porque "Avisos" é o sino de notificações): lista em `/clima/avisos` (menu Território), página do alerta em `/clima/avisos/:id` (destino da notificação: riscos, instruções, área no mapa, propriedades atingidas e aviso de "encerrado pelo INMET"), painel no mapa da propriedade e área dos alertas ativos no mapa territorial (com opção de esconder).
- Rotas: `GET /clima/alerts` (avisos que atingem a organização, com número de propriedades), `GET /clima/alerts/:id` (área em GeoJSON e propriedades atingidas, paginadas), `GET /clima/properties/:id/alerts`.

## Cotações (módulo cotacoes)

Preço recebido pelo produtor e preços locais (`apps/api/src/cotacoes`). Tela: `/cotacoes` (menu "Cotações").

| Fonte | O que traz | Acesso e licença |
| --- | --- | --- |
| **CONAB**, Portal de Informações Agropecuárias | Preço recebido pelo produtor, semanal, por UF e por município (`PrecosSemanalUF.txt` e `PrecosSemanalMunicipio.txt`). | Arquivos públicos para download, sem chave. Não há termos de uso publicados no portal (conferido em 18/11/2026). |
| **Preço local** | Lançado pela equipe (coordenação e técnicos): produto, praça, unidade, valor e data. | Dado da própria organização, com auditoria (`LOCAL_PRICE_CREATED` / `LOCAL_PRICE_DELETED`). |

Fora do piloto: CEPEA (licença CC BY-NC, uso comercial só com autorização), B3 (licença paga) e scraping de portais.

- **Importação:** uma vez por dia (`COTACOES_CRON`, padrão 10h30 de Belém) e ao subir a API se a última importação tiver mais de 7 dias. O download é condicional (`If-Modified-Since`): a CONAB atualiza às quartas. Só entra o nível "PREÇO RECEBIDO P/ PR" das UFs em `COTACOES_UFS` (padrão `PA`). Repetir não duplica (chave: fonte, escopo, praça, produto e semana). A coordenação pode forçar em `POST /cotacoes/import` (botão na tela).
- **Formato do arquivo:** `;` como separador, vírgula decimal e texto em Latin-1 (o servidor anuncia UTF-8, mas não é). Se as colunas mudarem, a importação falha com mensagem clara e os preços anteriores continuam.
- **Unidades:** a CONAB publica em `valor_produto_kg`, em R$/kg na maioria dos produtos (mas não em todos: ovos vêm por unidade). Por isso a tela mostra só uma lista conferida (`src/cotacoes/products.ts`), convertida para a unidade do campo: boi em R$/@ (×15), milho, soja e feijão em R$/sc 60 kg, arroz em casca em R$/sc 50 kg e mandioca em R$/t.
- **Praça:** no Pará, o preço recebido por município parou em janeiro de 2026; por UF está em dia. A tela mostra a média do Pará e as praças municipais só quando o dado tem até `COTACOES_STALE_DAYS` dias (padrão 21). Preço da UF mais antigo que isso aparece com aviso de desatualizado.
- **Rotas:** `GET /cotacoes` (painel), `GET /cotacoes/products/:key/history`, `GET|POST /cotacoes/local`, `DELETE /cotacoes/local/:id` (coordenação ou quem lançou) e `POST /cotacoes/import` (coordenação).
- Os preços da CONAB ficam em tabela global (`MarketPrice`), sem organização: são públicos e iguais para todos. Os preços locais (`LocalPrice`) são por organização.
- Variáveis em `apps/api/.env.example` (bloco "Módulo cotacoes").

## Sincronização offline (módulo sync)

Base para o app do técnico trabalhar sem sinal (`apps/api/src/sync`). As duas rotas exigem login e valem para os dois perfis.

**`POST /sync/push`**: até 50 operações por lote, aplicadas na ordem enviada, cada uma independente das outras.

```json
{ "operations": [
  { "entity": "producer", "op": "upsert", "id": "<uuid v4 do aparelho>", "updatedAt": "2026-11-18T13:05:00.000Z",
    "data": { "name": "Maria", "cpf": "123.456.789-09", "community": "Serra Dourada", "consent": true } },
  { "entity": "feature", "op": "upsert", "id": "<uuid>", "updatedAt": "...", "baseUpdatedAt": "<updatedAt recebido do servidor>",
    "data": { "geometry": { "type": "Polygon", "coordinates": [[...]] } } }
] }
```

| Entidade | Operações | `data` |
| --- | --- | --- |
| `producer` | upsert | criar: como `POST /producers`; alterar: só os campos que mudaram. O CPF não muda. |
| `property` | upsert | criar: `producerId` + campos de `POST /producers/:id/properties`; alterar: como `PATCH /properties/:id`. |
| `visit` | upsert (só cria) | como `POST /visits`, **sem `photos`**: as fotos vão depois, uma por vez (abaixo). |
| `feature` | upsert, delete | criar: `propertyId`, `type`, `name`, `geometry`; alterar: `name` e/ou `geometry`. |

Resultado de cada operação: `applied`, `duplicate` (reenvio ou dados iguais), `rejected` (conflito vencido pelo servidor; `record` traz a versão dele) ou `error` (`message` em português; `retry: true` só para falha temporária do servidor). Gravações passam pelos mesmos serviços das rotas do painel: mesmas validações, permissões, auditoria e notificações.

- **Idempotente:** o id é gerado no aparelho; reenviar o mesmo lote não duplica nada.
- **Conflito:** só existe se o servidor mudou depois da versão que o aparelho conhecia (`baseUpdatedAt`). Aí vence o `updatedAt` mais recente, e o conflito fica na auditoria (`SYNC_CONFLICT`, com os valores descartados). Data mais de 5 minutos no futuro é recusada (relógio do aparelho errado).
- **Contrato do app:** depois de cada resposta, gravar o `record` localmente e usar o `updatedAt` dele como `baseUpdatedAt` das operações pendentes do mesmo registro. Dentro de um mesmo lote o servidor já faz isso (criar e editar offline não vira conflito).

**`PUT /sync/visits/:visitId/photos/:photoId`** com `{ "image": "data:image/jpeg;base64,..." }`: uma foto por requisição, enviada depois que a visita já foi aceita pelo push. A foto deve ser comprimida no aparelho (JPEG, PNG ou WebP, até 2 MB, tipo conferido pelo conteúdo).

- `photoId` é o UUID v4 do aparelho: reenviar a mesma foto devolve `duplicate`.
- Só acrescenta, até 3 fotos por visita, e só o técnico que registrou a visita (403 para os demais). O restante da visita continua sem edição. A inclusão vai para a auditoria (`VISIT_PHOTO_ADDED`).
- O `updatedAt` da visita muda, então o próximo pull entrega a visita com a lista de fotos nova.
- Hoje os bytes ficam no banco (`bytea`), como na demo. A troca por storage compatível com S3 fica concentrada em `apps/api/src/visits/photo-store.ts`.

**`GET /sync/pull?since=<cursor>&limit=200`**: produtores (CPF mascarado), propriedades, solicitações, visitas (sem bytes de fotos e assinatura) e feições em GeoJSON, alterados desde o cursor. Registros excluídos vêm só com `id`, `updatedAt` e `deletedAt`, para o app apagar a cópia local. Repita com `since=cursor` enquanto `hasMore` for `true`; `since` vazio faz a sincronização completa.

- O pull entrega o que foi gravado até alguns segundos atrás (`SYNC_PULL_LAG_MS`, padrão 5000), para não perder gravação que termina fora de ordem. Os relógios da API e do banco precisam estar sincronizados (NTP).

## Testes

```bash
npm test             # testes e2e da API, no banco agrointegra_test
```
