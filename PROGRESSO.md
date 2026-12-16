# PROGRESSO — pendências do piloto

Plano e ordem: ver `PLANO.md`.

## Feito

### A1 — Banco local seguro (riscos R1, R2, R3) · 2026-12-16 · branch `bloco-a1-banco-seguro`

- **Gravação em transação:** tudo o que muda no mesmo clique (registro + fila + contador) vai ao disco numa gravação só, dentro de uma transação SQLite (`gravarJuntos`). Ou grava tudo, ou nada.
- **Falha não é escondida:** `esperarGravacao()` rejeita com `ErroGravacao`; as tabelas continuam pendentes e são gravadas na próxima tentativa; `problemaGravacao` alimenta uma faixa vermelha na agenda.
- **Formulários só fecham depois de gravado no aparelho** (produtor, propriedade, solicitação, visita e mudanças de situação/prioridade). Tocar Salvar de novo após a falha só regrava, sem duplicar o cadastro.
- **Tabela danificada nunca é descartada:** o texto original vai para `agrointegra.v1.danificada.<tabela>.<id>` antes de qualquer gravação; aviso na agenda.
- Formato das tabelas igual ao anterior: **sem migração** para quem já tem o app.
- Testes novos: 4 em `test/regras.test.ts` (banco do aparelho) e 1 em `test/telas.test.tsx` (disco cheio ao salvar). Técnico 51 ✓, agricultor 35 ✓, tipos ✓. API não foi alterada.

**Não testado:** transação real do SQLite criptografado (só existe no celular; os testes usam disco simulado) e a faixa de aviso na tela (o texto existe; o teste de tela cobre só o formulário).

**Limitação conhecida:** se a gravação falhar e o técnico mudar um campo antes de tocar Salvar de novo, a segunda tentativa grava os valores da primeira (para não duplicar). A mensagem pede para liberar espaço e tocar Salvar.

### A2 — Solicitação sem duplicar (risco R4) · 2026-12-16 · branch `bloco-a2-solicitacao-idempotente` (sobre a do A1)

- **App:** a solicitação ganha um id (UUID) na hora de salvar, guardado na fila; toda tentativa de envio manda o mesmo id. Na tela continua `local-<id>` até subir.
- **API (`POST /requests`):** `id` opcional (só UUID v4). Reenvio do mesmo id devolve a solicitação já criada, **sem nova auditoria nem novo aviso**. Dois envios ao mesmo tempo: o banco barra o segundo, que devolve o primeiro. Mesmo id com produtor/propriedade/assunto/descrição diferentes, já excluída ou de outra organização: `409`, sem mostrar nada da outra. A prioridade não é conferida (a coordenação pode ter mudado). Painel web sem mudança (não manda id).
- `apps/mobile/API.md` documenta o campo.
- Testes novos: 6 na API (`test/requests.e2e.spec.ts`; suíte inteira 428 ✓), 2 no app (técnico 52 ✓, agricultor 35 ✓) (`test/regras.test.ts`). O teste do app achou um bug no meio do caminho (o id do corpo apagava o id temporário do registro local), corrigido.

**Ordem de publicação:** a API nova precisa ir ao ar **antes** do app novo (a API antiga recusa o campo `id`). Entra no roteiro do item 3.

**Não testado:** queda de rede real no celular (simulada no teste do motor).

### A3a — Fila de cada técnico (risco R5) · 2026-12-16 · branch `bloco-a3-fila-por-usuario` (sobre a do A2)

- Cada item da fila (cadastros, fotos e solicitações) guarda o **dono**: o técnico logado ao salvar. Só o dono envia; com outro técnico logado, os itens esperam.
- Item que usa um cadastro ainda não enviado de **outro** técnico (ex.: propriedade num produtor da Ana) espera esse cadastro subir.
- Itens de antes desta versão (sem dono) ficam com o primeiro técnico que entrar (na prática, quem já estava logado).
- Avisos: ao **sair** com itens não enviados, a confirmação diz quantos e que só sobem quando ele voltar; na **agenda** de quem está logado, faixa "N itens de Fulano aguardam Fulano entrar neste celular". Contador de pendências e situação do envio contam só os do técnico logado.
- Testes novos: 3 em `test/regras.test.ts`, 2 em `test/telas.test.tsx`; 2 testes antigos ganharam um técnico logado na preparação (regra nova: sem ninguém logado, nada é enviado). Técnico 57 ✓, agricultor 35 ✓, tipos ✓. API sem mudança.

**Não testado:** troca real de usuário num aparelho (login com dois e-mails de verdade).

**Limitação:** se o item de outro técnico falhar de vez (recusado pelo servidor), o item dependente continua esperando; aparece nas pendências de quem falhou.

### A3b — Aviso no painel e e-mail (Brevo) para dados parados de outro técnico · 2026-12-16 · mesma branch do A3a

- **App:** depois de um envio que deu certo (com internet), se há itens de outros técnicos no aparelho, chama `POST /aparelho/pendencias` com quem e quantos. No máximo 1 vez por dia por pessoa; se falhar, tenta no próximo envio sem atrapalhar o resto.
- **API:** módulo novo `src/aparelho/` (fora do `sync`, que é do João). Para cada dono: ignora a própria pessoa e quem não é ativo na organização (mesma resposta, não revela se existe); se já avisou nas últimas 24 h, responde `recent`; senão grava na auditoria (`DEVICE_PENDING_NOTICE`), cria aviso no sino do painel e manda e-mail.
- **E-mail:** módulo `src/mail/` com `BrevoMailer` (API transacional, sem biblioteca nova: `fetch`) e `LogMailer` (sem chave: não envia, só registra no log). Liga com `BREVO_API_KEY` + `MAIL_FROM_EMAIL` (em `.env.example` e `render.yaml`). Falha no Brevo não derruba o aviso do painel.
- **LGPD:** e-mail e aviso dizem só a quantidade de itens; nada de produtor. Log sem endereço, nome nem texto.
- Testes novos: 8 na API (`test/pendencias.e2e.spec.ts`: 6 da rota, 2 do Brevo com `fetch` falso), 3 no app. API 436 ✓ (1ª rodada inteira teve 3 suítes com tempo esgotado por memória; passaram sozinhas, juntas e na 2ª rodada inteira), técnico 60 ✓, agricultor 35 ✓.

**Para ligar o e-mail de verdade (você):** criar conta no Brevo, verificar o remetente/domínio e pôr a chave no painel do Render. Sem isso, nada sai.

**Não testado:** envio real pelo Brevo (sem conta ainda; testado com servidor falso).

**Limitação:** dois avisos exatamente ao mesmo tempo (dois celulares no mesmo segundo) podem gerar 2 e-mails no mesmo dia.

## Anotado para depois (fora do item atual, não corrigido)

- O app do agricultor (`apps/mobile/agricultor`) tem banco próprio; hoje só usa dados de exemplo. Quando ligar na API (item 6), aplicar as mesmas regras do A1.
- `src/envio/segundo-plano.ts` cria um segundo `Banco` sobre o mesmo arquivo quando o app não está aberto. Se um dia o app e a tarefa de fundo rodarem juntos sem o `appAberto`, um sobrescreveria as tabelas do outro. Hoje parece coberto pelo `appAberto`; vale conferir no item 4.
- Projeto sem lint (R9).
