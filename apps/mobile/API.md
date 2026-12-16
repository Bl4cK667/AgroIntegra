# API.md: o que os apps enviam e recebem

Os dois apps (técnico e agricultor) conversam com a **plataforma do PC** (API do AgroIntegra) do mesmo jeito,
com os **mesmos nomes de dados** (`producer`, `property`, `visit`, `request`...).
Os nomes e as situações ficam num lugar só: `comum/src/contrato.ts` (pacote `@agrointegra/mobile-comum`, usado pelos dois apps).

| App | Único arquivo que fala com o servidor | Situação hoje |
| --- | --- | --- |
| Técnico | `tecnico/src/envio/remoto.ts` (+ login em `src/entrada/entrada.ts`) | **Funciona com a API de verdade** (ou modo demonstração com `EXPO_PUBLIC_DEMO=true`). |
| Agricultor | `agricultor/src/dados/regras.ts` (`apiHttp` e `apiDemo`) | **Só dados de exemplo.** A API ainda não tem entrada para o agricultor (ver "O que falta na API"). |

> ⚠️ **Dados de exemplo:** o app do agricultor sai sem endereço de API. Ele usa `apiDemo`, que aceita tudo e não
> envia nada para fora do celular. Os dados que aparecem (José da Silva, Sítio Boa Esperança...) são fictícios
> (`agricultor/src/dados/demo.ts`). Para ligar a uma API, gere o APK com `EXPO_PUBLIC_API_URL=http://endereco:3001`.

---

## 1. Formato comum (os dois apps)

Todo registro tem `id` (texto, criado no celular), `createdAt`, `updatedAt` e `deletedAt` (data e hora em UTC, formato ISO 8601).
Campos que só existem no celular (`syncStatus` no agricultor) **nunca** são enviados.

### Enviar mudanças: `POST /sync/push`

```json
{
  "operations": [
    {
      "entity": "request",
      "op": "upsert",
      "id": "7f1c…",
      "updatedAt": "2026-12-12T13:00:00.000Z",
      "baseUpdatedAt": "2026-12-10T09:00:00.000Z",
      "data": { "subject": "Praga ou doença na lavoura", "description": "…" }
    }
  ]
}
```

- `op`: `upsert` (criar ou alterar) ou `delete` (apagar; vai sem `data`).
- `baseUpdatedAt` (opcional, só o técnico usa hoje): a versão que o celular tinha, para o servidor perceber conflito.

Resposta, uma linha para cada operação, na mesma ordem:

```json
{ "results": [ { "index": 0, "status": "applied", "message": null, "retry": false, "record": { } } ] }
```

`status`: `applied` ou `duplicate` = deu certo; `rejected` = o servidor recusou (o app mostra "Erro no envio");
`error` = tentar de novo depois.

### Receber novidades: `GET /sync/pull?since=<cursor>&limit=200`

```json
{
  "cursor": "…",
  "hasMore": false,
  "serverTime": "2026-12-12T13:00:00.000Z",
  "changes": { "producer": [ ], "property": [ ], "request": [ ], "visit": [ ] }
}
```

Sem internet ou servidor fora do ar: os dois apps guardam no celular e enviam sozinhos quando a conexão volta.

---

## 2. App do técnico (já existe na API)

Entrada: `POST /auth/login` `{ email, password }` → `{ accessToken, user: { organizations: [...] } }`.
Depois, todas as chamadas levam `Authorization: Bearer <accessToken>`.

| Entidade | Envia | Recebe | Campos principais |
| --- | --- | --- | --- |
| `producer` | sim | sim | `name`, `cpf`, `phone`, `community`, `consentAt` |
| `property` | sim | sim | `producerId`, `name`, `areaHa`, `locality`, `mainActivity`, `city`, `state`, `latitude`, `longitude` |
| `visit` | sim | sim | `propertyId`, `visitedOn`, `diagnosis`, `actionPlan`, `returnOn`, `impact`, `location` |
| `request` | sim | sim | `producerId`, `subject`, `description`, `priority` (HIGH/MEDIUM/LOW), `status`, `scheduledFor`, `completedAt` |

Chamadas fora do `/sync`: `POST /requests`, `PATCH /requests/:id/status`, `PATCH /requests/:id/priority`
e fotos da visita em `PUT /sync/visits/:visitId/photos/:photoId`.

`POST /requests` aceita `id` (UUID v4, opcional) gerado no aparelho. O app manda sempre o mesmo `id` em cada
tentativa: se a resposta se perder, o reenvio devolve a solicitação já criada (sem nova auditoria nem novo aviso).
Mesmo `id` com produtor, propriedade, assunto ou descrição diferentes, ou de outra organização: `409`.
O painel web não manda `id` e o servidor gera.

Dois técnicos no mesmo celular: cada um só envia o que salvou. Com internet, o app chama
`POST /aparelho/pendencias` `{ owners: [{ userId, count }] }` para os itens parados de outros técnicos (no máximo
1 vez por dia por pessoa). O dono recebe aviso no painel e e-mail (Brevo), só com a quantidade de itens.

---

## 3. App do agricultor

### 3.1 O que ele **envia** (`/sync/push`)

| Entidade | Quando | `data` enviado |
| --- | --- | --- |
| `request` | Pedir visita, cancelar, avaliar o atendimento | `producerId`, `propertyId`, `subject`, `description`, `priority`, `status` (NEW ou CANCELED), `protocol`, `photos`, `audio`, `location` {latitude, longitude, accuracy}, `history`, `rating` {score, comment} |
| `visit` | Marcar "já fiz" numa recomendação do técnico | a visita, com `recommendations` [{id, text, done}] marcadas (o resto não muda) |
| `enrollment` | "Quero participar" num programa | `programId`, `producerId`, `status` (ENROLLED ou PENDING_DOCUMENTS), `requiredDocuments` [{name, sent}] |
| `document` | Foto de documento (pessoal, terreno ou programa) | `name`, `category`, `status` (SENT), `photo` |
| `notification` | Marcar aviso como lido / não lido | `readAt` |
| `event` | Ligar ou desligar o lembrete da agenda | `reminder` |

O **caderno** (gastos e vendas, animais, lavoura) fica **só no celular** e não é enviado.

### 3.2 O que ele **recebe** (`/sync/pull`), só os dados do próprio agricultor

| Entidade | Para quê |
| --- | --- |
| `producer` | Nome, comunidade e telefone na tela "Mais" |
| `property` | Lista e mapa da propriedade (precisa também do contorno `boundary`: lista de [latitude, longitude]) |
| `visit` | Histórico de visitas: `visitedOn`, `technicianName`, `subject`, `diagnosis`, `recommendations`, `location`, `attachments` |
| `request` | Andamento das solicitações: `status`, `scheduledFor`, `scheduledTime`, `technicianName`, `technicianMessage` |
| `program` | Programas da prefeitura: `name`, `description`, `eligibility`, `requiredDocuments`, `enrollment` |
| `document` | Situação dos documentos: `status` (SENT, APPROVED ou REDO) e `reason` |
| `notification` | Avisos da secretaria: `type`, `title`, `body`, `readAt` |
| `event` | Agenda: `title`, `date`, `time`, `type` (visit, meeting ou deadline), `place` |

### 3.3 Situações (iguais nos dois apps)

| Solicitação (`status`) | Na tela | Já existe na API? |
| --- | --- | --- |
| `NEW` | Nova | sim |
| `IN_REVIEW` | Em análise | sim |
| `SCHEDULED` | Agendada | sim |
| `EN_ROUTE` | Técnico a caminho | **proposta** |
| `DONE` | Concluída | sim |
| `CANCELED` | Cancelada | **proposta** |

| Inscrição (`enrollment.status`) | Na tela | Já existe na API? |
| --- | --- | --- |
| (nenhuma) | Posso pedir | — |
| `ENROLLED` | Em análise | sim |
| `APPROVED` | Aprovado | sim |
| `REJECTED` | Não aprovado | sim |
| `PENDING_DOCUMENTS` | Faltam documentos | **proposta** |

---

## 4. O que falta na API para ligar o app do agricultor

Hoje a API só tem usuários **coordenação** e **técnico**. Para o agricultor funcionar de verdade, falta:

1. **Entrada do agricultor** pelo telefone: por exemplo `POST /auth/producer/code` `{ phone }` (manda um código por SMS)
   e `POST /auth/producer/login` `{ phone, code }` → `{ accessToken, producer }`.
   O token deve deixar ver e mudar **só os dados daquele agricultor**.
2. **`/sync/push` e `/sync/pull` para o agricultor**, aceitando as entidades da tabela 3.1 e devolvendo as da 3.2.
3. **Entidades novas** (propostas): `program`/`enrollment` no sync, `document`, `event`, os campos
   `recommendations`, `technicianName`, `attachments` em `visit` e `protocol`, `photos`, `audio`, `history`, `rating`
   em `request`, e o contorno `boundary` em `property`.
4. **Situações novas** (propostas): `EN_ROUTE` e `CANCELED` na solicitação, `PENDING_DOCUMENTS` na inscrição.
5. **Envio de arquivos** (fotos, áudio e documentos), no mesmo jeito das fotos da visita do técnico.

Enquanto isso não existir, o app do agricultor funciona inteiro com dados de exemplo.
