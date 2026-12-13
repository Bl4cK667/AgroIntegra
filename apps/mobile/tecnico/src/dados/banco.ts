// Banco local do técnico: cópia dos registros, filas de envio, fotos, rascunhos e metadados.
// Fica todo na memória para a tela ler rápido e é gravado no aparelho a cada mudança
// (no celular, num banco SQLite criptografado; nos testes, na memória).

export type Registro = Record<string, any>;

/** Onde as tabelas são gravadas. Cada tabela é um texto JSON. */
export interface Disco {
  ler(chave: string): Promise<string | null>;
  gravar(chave: string, valor: string): Promise<void>;
}

export class DiscoNaMemoria implements Disco {
  dados = new Map<string, string>();
  async ler(chave: string) {
    return this.dados.get(chave) ?? null;
  }
  async gravar(chave: string, valor: string) {
    this.dados.set(chave, valor);
  }
}

export type SituacaoFila = 'pending' | 'failed';

/** Operação pendente de envio pelo /sync/push, na ordem em que foi criada. */
export interface ItemFila {
  seq: number;
  opId: string;
  entity: string;
  entityId: string;
  op: 'upsert' | 'delete';
  payload: Registro;
  updatedAt: string;
  baseUpdatedAt: string | null;
  status: SituacaoFila;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
}

/** Foto de visita a enviar depois que a visita for aceita pelo servidor. */
export interface ItemFoto {
  seq: number;
  photoId: string;
  visitId: string;
  filePath: string;
  status: SituacaoFila;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
}

export type TipoRest = 'createRequest' | 'requestStatus' | 'requestPriority';

/** Chamada REST que não passa pelo sync (solicitações). */
export interface ItemRest {
  seq: number;
  kind: TipoRest | string;
  targetId: string;
  payload: Registro;
  status: SituacaoFila;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
}

export interface Rascunho {
  data: Registro;
  updatedAt: string;
}

interface Tabelas {
  meta: Record<string, string>;
  registros: Record<string, Record<string, Registro>>;
  fila: ItemFila[];
  fotos: ItemFoto[];
  rest: ItemRest[];
  rascunhos: Record<string, Rascunho>;
  seq: number;
}

type NomeTabela = keyof Tabelas;
const NOMES: NomeTabela[] = ['meta', 'registros', 'fila', 'fotos', 'rest', 'rascunhos', 'seq'];
const PREFIXO = 'agrointegra.v1.';

const vence = (n: string | null, agora: string) => n == null || n <= agora;

export class Banco {
  private t: Tabelas = { meta: {}, registros: {}, fila: [], fotos: [], rest: [], rascunhos: {}, seq: 0 };
  private ouvintes = new Set<() => void>();
  private gravando: Promise<void> = Promise.resolve();
  /** Muda a cada alteração: as telas usam para saber quando reler. */
  versao = 0;

  constructor(private disco: Disco, private novoId: () => string) {}

  async abrir(): Promise<void> {
    for (const nome of NOMES) {
      const bruto = await this.disco.ler(PREFIXO + nome);
      if (bruto == null) continue;
      try {
        (this.t as any)[nome] = JSON.parse(bruto);
      } catch {
        // Tabela corrompida: começa vazia (os dados voltam no próximo recebimento).
      }
    }
  }

  ouvir(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  /** Espera as gravações pendentes terminarem (usado nos testes e antes de fechar). */
  esperarGravacao(): Promise<void> {
    return this.gravando;
  }

  private mudou(...tabelas: NomeTabela[]) {
    this.versao++;
    for (const nome of tabelas) {
      const valor = JSON.stringify(this.t[nome]);
      this.gravando = this.gravando.then(() => this.disco.gravar(PREFIXO + nome, valor)).catch(() => undefined);
    }
    for (const fn of this.ouvintes) fn();
  }

  private proximoSeq(): number {
    this.t.seq += 1;
    return this.t.seq;
  }

  // ---------- metadados ----------
  meta(chave: string): string | null {
    return this.t.meta[chave] ?? null;
  }
  setMeta(chave: string, valor: string) {
    this.t.meta[chave] = valor;
    this.mudou('meta');
  }

  // ---------- registros ----------
  registros(entidade: string): Registro[] {
    return Object.values(this.t.registros[entidade] ?? {});
  }
  registro(entidade: string, id: string): Registro | null {
    return this.t.registros[entidade]?.[id] ?? null;
  }
  gravarRegistro(entidade: string, r: Registro) {
    this.t.registros[entidade] = { ...(this.t.registros[entidade] ?? {}), [r.id]: r };
    this.mudou('registros');
  }
  apagarRegistro(entidade: string, id: string) {
    const atual = { ...(this.t.registros[entidade] ?? {}) };
    delete atual[id];
    this.t.registros[entidade] = atual;
    this.mudou('registros');
  }

  // ---------- fila de operações (push) ----------
  enfileirar(p: { entity: string; entityId: string; op: 'upsert' | 'delete'; payload: Registro; updatedAt: string; baseUpdatedAt?: string | null }) {
    this.t.fila = [
      ...this.t.fila,
      {
        seq: this.proximoSeq(),
        opId: this.novoId(),
        entity: p.entity,
        entityId: p.entityId,
        op: p.op,
        payload: p.payload,
        updatedAt: p.updatedAt,
        baseUpdatedAt: p.baseUpdatedAt ?? null,
        status: 'pending',
        attempts: 0,
        lastError: null,
        nextAttemptAt: null,
      },
    ];
    this.mudou('fila', 'seq');
  }
  operacoesProntas(agora: string, limite = 50): ItemFila[] {
    return this.t.fila.filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora)).slice(0, limite);
  }
  removerOperacao(seq: number) {
    this.t.fila = this.t.fila.filter((f) => f.seq !== seq);
    this.mudou('fila');
  }
  atualizarOperacao(seq: number, m: Pick<ItemFila, 'status' | 'attempts'> & { lastError?: string | null; nextAttemptAt?: string | null }) {
    this.t.fila = this.t.fila.map((f) =>
      f.seq === seq ? { ...f, status: m.status, attempts: m.attempts, lastError: m.lastError ?? null, nextAttemptAt: m.nextAttemptAt ?? null } : f,
    );
    this.mudou('fila');
  }
  /** Depois de um registro ser gravado no servidor, as operações pendentes dele usam essa versão como base. */
  rebasearOperacoes(entity: string, entityId: string, updatedAt: string) {
    this.t.fila = this.t.fila.map((f) =>
      f.entity === entity && f.entityId === entityId && f.status === 'pending' ? { ...f, baseUpdatedAt: updatedAt } : f,
    );
    this.mudou('fila');
  }
  operacoes(): ItemFila[] {
    return this.t.fila;
  }
  temPendente(entity: string, id: string): boolean {
    return this.t.fila.some((f) => f.entity === entity && f.entityId === id);
  }

  // ---------- fotos ----------
  enfileirarFoto(p: { photoId: string; visitId: string; filePath: string }) {
    this.t.fotos = [
      ...this.t.fotos,
      { seq: this.proximoSeq(), ...p, status: 'pending', attempts: 0, lastError: null, nextAttemptAt: null },
    ];
    this.mudou('fotos', 'seq');
  }
  /** Fotos prontas: a visita já foi aceita pelo servidor (não está mais na fila). */
  fotosProntas(agora: string, limite = 10): ItemFoto[] {
    return this.t.fotos
      .filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora))
      .slice(0, limite)
      .filter((f) => !this.temPendente('visit', f.visitId));
  }
  removerFoto(seq: number) {
    this.t.fotos = this.t.fotos.filter((f) => f.seq !== seq);
    this.mudou('fotos');
  }
  atualizarFoto(seq: number, m: Pick<ItemFoto, 'status' | 'attempts'> & { lastError?: string | null; nextAttemptAt?: string | null }) {
    this.t.fotos = this.t.fotos.map((f) =>
      f.seq === seq ? { ...f, status: m.status, attempts: m.attempts, lastError: m.lastError ?? null, nextAttemptAt: m.nextAttemptAt ?? null } : f,
    );
    this.mudou('fotos');
  }
  fotos(): ItemFoto[] {
    return this.t.fotos;
  }

  // ---------- fila REST (solicitações) ----------
  enfileirarRest(p: { kind: TipoRest; targetId: string; payload: Registro; agora: string }) {
    this.t.rest = [
      ...this.t.rest,
      {
        seq: this.proximoSeq(),
        kind: p.kind,
        targetId: p.targetId,
        payload: p.payload,
        status: 'pending',
        attempts: 0,
        lastError: null,
        nextAttemptAt: null,
        createdAt: p.agora,
      },
    ];
    this.mudou('rest', 'seq');
  }
  restPronto(agora: string, limite = 20): ItemRest[] {
    return this.t.rest.filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora)).slice(0, limite);
  }
  removerRest(seq: number) {
    this.t.rest = this.t.rest.filter((f) => f.seq !== seq);
    this.mudou('rest');
  }
  atualizarRest(seq: number, m: Pick<ItemRest, 'status' | 'attempts'> & { lastError?: string | null; nextAttemptAt?: string | null }) {
    this.t.rest = this.t.rest.map((f) =>
      f.seq === seq ? { ...f, status: m.status, attempts: m.attempts, lastError: m.lastError ?? null, nextAttemptAt: m.nextAttemptAt ?? null } : f,
    );
    this.mudou('rest');
  }
  /** A solicitação criada sem internet ganhou o id do servidor: as chamadas pendentes usam o novo id. */
  trocarAlvoRest(antigo: string, novo: string) {
    this.t.rest = this.t.rest.map((f) => (f.targetId === antigo ? { ...f, targetId: novo } : f));
    this.mudou('rest');
  }
  rest(): ItemRest[] {
    return this.t.rest;
  }

  // ---------- rascunhos da visita ----------
  salvarRascunho(id: string, data: Registro, agora: string) {
    this.t.rascunhos = { ...this.t.rascunhos, [id]: { data, updatedAt: agora } };
    this.mudou('rascunhos');
  }
  rascunho(id: string): Registro | null {
    return this.t.rascunhos[id]?.data ?? null;
  }
  apagarRascunho(id: string) {
    const r = { ...this.t.rascunhos };
    delete r[id];
    this.t.rascunhos = r;
    this.mudou('rascunhos');
  }
}
