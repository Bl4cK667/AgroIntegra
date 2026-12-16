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

## Anotado para depois (fora do item atual, não corrigido)

- O app do agricultor (`apps/mobile/agricultor`) tem banco próprio; hoje só usa dados de exemplo. Quando ligar na API (item 6), aplicar as mesmas regras do A1.
- `src/envio/segundo-plano.ts` cria um segundo `Banco` sobre o mesmo arquivo quando o app não está aberto. Se um dia o app e a tarefa de fundo rodarem juntos sem o `appAberto`, um sobrescreveria as tabelas do outro. Hoje parece coberto pelo `appAberto`; vale conferir no item 4.
- Projeto sem lint (R9).
