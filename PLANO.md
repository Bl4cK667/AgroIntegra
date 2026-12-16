# PLANO — pendências do piloto AgroIntegra

Fase 0 (diagnóstico), feita em 2026-12-16 sobre a `main` 4c32b84 (igual à `origin/main`).
Nenhum código foi alterado. Tamanho: **P** = até meio dia · **M** = 1 a 3 dias · **G** = mais de 3 dias.

---

## 1. Estado das verificações

| Verificação | Resultado |
|---|---|
| Lint | **Não existe** script de lint em nenhuma parte do projeto. |
| Tipos (`tsc --noEmit`) — apps de celular | OK (técnico e agricultor). |
| Tipos — API (código e testes) | OK. |
| Tipos — web | Não há script próprio; o `next build` confere os tipos. |
| Testes — apps de celular | **81 passando** (técnico 46, agricultor 35). `comum` não tem testes. |
| Testes — API | **422 passando, 35 suítes.** Na 1ª rodada, `sync.e2e` e `geo-api.e2e` falharam por tempo esgotado na preparação (`app` indefinido): instabilidade desta máquina (4 GB de RAM), não defeito. Na 2ª rodada inteira, tudo passou. |
| Build — API (`nest build`) | OK. |
| Build — web (`next build`, inclui tipos) | OK, todas as rotas geradas. |
| Build — desktop (Tauri) | Não rodado: precisa de Rust, que não está nesta máquina. |

**Conclusão:** nada está quebrado hoje. O ponto de partida é verde.

---

## 2. A fila conferida no código

| # | Item | Situação | Evidência |
|---|---|---|---|
| 1 | Demarcação no celular | **NÃO FEITO** | `apps/mobile/comum/src/mapa.tsx:54` só exibe (arrastar + zoom); não cria ponto. A propriedade guarda só um ponto de GPS (`apps/mobile/tecnico/src/telas/propriedades.tsx:115`). O app não envia `feature` (só recebe: `tecnico/src/envio/motor.ts:18`). **Já pronto no servidor:** `/sync/push` aceita `feature` (`api/src/sync/sync-push.service.ts:323`) e calcula a área geodésica com PostGIS (`api/src/geo/geo-features.service.ts:199`), que é a referência para comparar com o QGIS. O painel web já tem editor (`web/src/components/geo/GeometryEditor.tsx`). |
| 2 | Mapa offline | **NÃO FEITO** | Imagens direto da Esri, sem cache (`mapa.tsx:11`). **A licença da Esri não permite**: uso offline só pelo serviço "World Imagery (for Export)", em pacotes Esri, dentro de software Esri e com conta. Precisa de outro provedor (decisão sua, ver seção 5). |
| 3 | API em produção | **PARCIAL** | Há `render.yaml`, `docs/deploy-api.md` e `GET /health` (`api/src/health.controller.ts`). Nada publicado. **Contradição com o prompt:** o desktop abre o **painel web** (`docs/desktop.md:22`), não a API; o roteiro do Render só sobe a API. O painel também precisa de endereço HTTPS público. |
| 4 | Teste do piloto | **PARCIAL** | Base sólida: ids gerados no aparelho, reenvio sem duplicar, conflito "mais recente vence" com auditoria (`sync-push.service.ts:162`), testes em `api/test/sync.e2e.spec.ts`. Falta o roteiro de ponta a ponta e há 4 riscos que o quebram (R1–R4). |
| 5 | Contorno no PDF | **NÃO FEITO** | `api/src/reports/report.pdf.ts:141` só escreve a área em texto. O PDF é gerado **só no servidor**; "gerado offline" exigiria gerar no celular (dúvida D3). |
| 6 | App do agricultor (login por telefone) | **NÃO FEITO** | A API só tem `COORDINATION` e `TECHNICIAN` (`api/prisma/schema.prisma:10`). O que falta está em `apps/mobile/API.md:133`. O app roda só com dados de exemplo. |
| 7 | Alertas de clima | **NÃO FEITO** | Existe previsão (`api/src/clima/`), sem rotina automática nem alerta. Módulo do **João** (pedir autorização). |
| 8 | `packages/calculos` | **NÃO EXISTE** | — |
| 9 | Fotos para S3 | **NÃO FEITO** | Fotos em `bytea` na tabela `VisitPhoto` (`schema.prisma:212`); troca concentrada em `api/src/visits/photo-store.ts`. |
| 10 | Cotação do leite | **BLOQUEADO** | O código **já assume R$/kg** (`api/src/cotacoes/products.ts:19`), com nota de 0,97 L/kg. Feito pelo João. |
| 11 | Visual de usuários | **NÃO FEITO** | `web/src/app/(app)/configuracoes/usuarios/page.tsx` não usa `Pager` nem `.table-actions` como as telas refeitas. Última mudança: **Abner**. |
| 12 | KML com cores do map-styles | **PARCIAL** | Cores copiadas em `api/src/geo/formats/kml.ts:16` (o próprio comentário diz que deviam ir para `packages/map-styles`). |
| 13 | Filtro por associação | **NÃO EXISTE** | Nenhum campo de associação no banco nem nas telas. |
| 14 | Desktop: atualização e assinatura | **NÃO FEITO** | Caminho e custos descritos em `docs/desktop.md:117-145`. App do **Abner**. Nunca testado em Windows 10 nem Mac Intel (`docs/desktop.md:152`). |

---

## 3. Riscos fora da fila

Do mais grave para o menos grave. **R1 a R4 impedem o critério do piloto** ("sem perda nem duplicação"), por isso proponho tratá-los antes do item 4.

| # | Risco | Onde | Efeito |
|---|---|---|---|
| R1 | **Falha de gravação ignorada** | `tecnico/src/dados/banco.ts:124` (`.catch(() => undefined)`) | Celular cheio ou erro no SQLite: a tela diz "salvo", o dado some ao fechar o app. **Perda silenciosa.** |
| R2 | **Tabela corrompida vira tabela vazia** | `banco.ts:104` | Se a fila de envio corromper, tudo o que não subiu é perdido. O comentário diz que "os dados voltam", mas isso só vale para o que já estava no servidor. |
| R3 | **Gravação em partes, sem transação** | `banco.ts:121-125` | Registro e fila são gravados separados. App morto entre os dois = registro sem fila (nunca sobe) ou o contrário. O piloto manda "matar o app". |
| R4 | **Solicitação duplicada** | `tecnico/src/envio/motor.ts:203` | A criação de solicitação é um POST comum, sem identificador fixo. Se a rede cai depois que o servidor gravou, o app reenvia e cria outra. |
| R5 | **Fila de um técnico enviada por outro** | `tecnico/src/entrada/entrada.ts:185` | Sair não limpa nem separa a fila; outro técnico que entrar no mesmo aparelho envia em nome dele (a confirmar com teste). |
| R6 | **Sessão de 8 h sem renovação** | `api/src/auth/auth.module.ts:16` | Dia longo de campo obriga a entrar de novo (com internet). A fila é mantida: atrapalha, mas não perde. |
| R7 | **Plano gratuito do Render dorme** | `render.yaml:8` | Acordar leva ~1 min; o app desiste em 30 s (`tecnico/src/envio/remoto.ts:31`). Primeiro envio do dia tende a falhar e reagendar. |
| R8 | **Backup do banco** | Supabase (`docs/deploy-api.md`) | No plano gratuito não há backup que a gente consiga restaurar com garantia, e o projeto pausa sem uso. Precisa de rotina própria (`pg_dump`) ou plano pago. |
| R9 | **Sem lint** | projeto todo | Erros simples passam sem aviso. Fora da fila: só anoto. |

---

## 4. Ordem proposta

```
Bloco A (antes de tudo)       Bloco B (P0)                         Bloco C (P1)            Bloco D (P2)
A1 Banco local seguro (R1–R3) ─┐
A2 Solicitação idempotente (R4)├─► 4 Teste do piloto ◄─ 1 Demarcação
A3 Fila por usuário (R5)      ─┘          ▲            ◄─ 2 Mapa offline (decisão provedor)
                                           └────────────── 3 API + painel em produção (suas contas)
                                                        5 PDF ◄─ 1     6 Agricultor   7 Clima   9 S3      11 12 13 14
```

| Ordem | Item | Tamanho | Depende de | Risco principal |
|---|---|---|---|---|
| A1 | Banco local seguro: gravar registro + fila numa transação SQLite, erro de gravação aparece na tela, tabela corrompida guardada à parte (nunca descartada) | M | — | Mudar o formato do banco do celular: precisa migrar os dados de quem já instalou sem perder nada. |
| A2 | Criação de solicitação com id gerado no aparelho (API aceita e devolve "duplicate") | M | — | Mexe na API (`requests`) e no app ao mesmo tempo. |
| A3 | Fila marcada com o usuário; outro usuário não envia | P | A1 | Decidir o que fazer com a fila "órfã" (D7). |
| 3 | API **e painel web** em produção, HTTPS, health, backup | M | suas contas (Render, Supabase, hospedagem do painel) | Custos; plano gratuito dorme (R7); deploy só com sua autorização. |
| 1 | Demarcação no celular (tocar, GPS, desfazer, mover, fechar, editar, hectares) + teste de área contra QGIS | G | — (A1 recomendado) | Linhas cruzadas e GPS impreciso; gestos de arrastar ponto × arrastar mapa. Sem biblioteca nova (o mapa atual já é próprio). |
| 2 | Mapa offline com progresso, tamanho e apagar | G | decisão do provedor (D1) | Licença; espaço no celular (região grande = centenas de MB). |
| 4 | Teste do piloto de ponta a ponta + casos-limite | M | A1, A2, A3, 1, 2, 3 | Precisa de aparelho real (não há emulador nesta máquina). |
| 5 | Contorno e área no PDF | M | 1 | Formato "offline" depende de D3. |
| 6 | App do agricultor: login por SMS + isolamento | G | 3 | Custo do SMS; segurança (é o maior risco de vazamento LGPD). |
| 7 | Alertas de clima | M | 3; seus limites (D4); autorização do João | Alerta duplicado; provedor fora do ar. |
| 9 | Fotos para S3 (lotes, retomável, checksum) | M | 3; conta S3 (D5) | Não apagar do banco sem sua autorização. |
| 8 | `packages/calculos` | ? | fórmulas e fontes da agrônoma | Bloqueado. |
| 10 | Leite | P | agrônoma: R$/kg ou R$/L | Bloqueado; o código já assume R$/kg. |
| 12 | KML com cores do map-styles | P | — | Baixo. |
| 11 | Visual de usuários | P | autorização do Abner | Baixo. |
| 13 | Modelagem de associação | M | sua aprovação | Só proposta antes. |
| 14 | Desktop: atualização + assinatura | M | custos (D6); autorização do Abner | Certificados pagos; sem Mac Intel nem Windows 10 aqui. |

---

## 5. Decisões que preciso de você

| # | Pergunta |
|---|---|
| D1 | **Provedor de satélite offline** no lugar da Esri. Opções: MapTiler ou Mapbox (permitem offline em plano pago), Sentinel-2 Cloudless (gratuito, mas só para uso não comercial e com menos detalhe), ou imagem da própria prefeitura/estado. |
| D2 | Onde hospedar o **painel web** (o desktop precisa dele): Render, Vercel ou outro? Plano gratuito ou pago (R7)? |
| D3 | "PDF gerado offline" significa gerar o PDF **no celular**? Hoje só o servidor gera. |
| D4 | Limites dos alertas de clima: chuva (mm/dia), vento (km/h), temperatura (mín./máx.). |
| D5 | Qual S3 (AWS, Cloudflare R2, Supabase Storage) e quem paga. |
| D6 | Desktop: aceita o custo de certificado Windows (Azure Trusted Signing ~US$ 10/mês, ou certificado OV a partir de ~US$ 200/ano) e da conta Apple Developer (US$ 99/ano)? Valores aproximados: confirmo antes do item 14. |
| D7 | Fila de outro técnico no mesmo aparelho (R5): bloquear a entrada de outro usuário até enviar, ou guardar à parte? |
| D8 | Posso incluir o bloco A (R1–R4) na fila antes do item 4? |

---

## 6. Não verificado nesta fase

- Execução real no celular (não há emulador nem aparelho ligado a esta máquina).
- Build do desktop (Tauri/Rust) — não é compilado aqui.
- Termos atuais de uso da Esri lidos direto no ArcGIS Online (a conclusão veio do resumo dos termos e de artigos da Esri).
