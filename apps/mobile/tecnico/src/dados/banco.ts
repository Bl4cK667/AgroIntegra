// Banco local do técnico: cópia dos registros, filas de envio, fotos, rascunhos e metadados.
// Fica todo na memória para a tela ler rápido e é gravado no aparelho a cada mudança
// (no celular, num banco SQLite criptografado; nos testes, na memória).
//
// Regras para não perder dado:
// - tudo o que muda no mesmo clique (ex.: o registro e a fila dele) vai ao disco numa
//   transação só: ou grava tudo, ou nada;
// - falha ao gravar não é escondida: fica em `problemaGravacao`, `esperarGravacao()` rejeita
//   e as tabelas continuam pendentes para a próxima tentativa;
// - tabela danificada nunca é descartada: o texto original é guardado à parte.

export type Registro = Record<string, any>;

/** Onde as tabelas são gravadas. Cada tabela é um texto JSON. */
export interface Disco {
  ler(chave: string): Promise<string | null>;
  /** Grava várias chaves numa transação: todas ou nenhuma. */
  gravarJuntos(pares: [string, string][]): Promise<void>;
}

export class DiscoNaMemoria implements Disco {
  dados = new Map<string, string>();
  async ler(chave: string) {
    return this.dados.get(chave) ?? null;
  }
  async gravarJuntos(pares: [string, string][]) {
    for (const [k, v] of pares) this.dados.set(k, v);
  }
}

/** O aparelho não conseguiu gravar (ex.: memória cheia). Os dados seguem só na memória do app. */
export class ErroGravacao extends Error {
  constructor(public causa: unknown) {
    super('Não foi possível gravar no aparelho.');
  }
}

export type SituacaoFila = 'pending' | 'failed';

/** Técnico que salvou o item. Só ele envia (dois técnicos podem usar o mesmo celular). */
export interface Dono {
  id: string;
  nome: string;
}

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
  /** null só em itens de antes desta versão, até alguém entrar (ver definirDono). */
  dono?: Dono | null;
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
  dono?: Dono | null;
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
  dono?: Dono | null;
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

/** Ids de cadastros que o item usa (produtor, propriedade, visita), para esperar quem ainda não subiu. */
const dependencias = (p: Registro): string[] =>
  [p.producerId, p.propertyId, p.visitId].filter((x): x is string => typeof x === 'string');

export class Banco {
  private t: Tabelas = { meta: {}, registros: {}, fila: [], fotos: [], rest: [], rascunhos: {}, seq: 0 };
  private ouvintes = new Set<() => void>();
  /** Tabelas mudadas na memória que ainda não estão no disco. */
  private sujas = new Set<NomeTabela>();
  private agendado = false;
  private gravando: Promise<void> = Promise.resolve();
  /** Muda a cada alteração: as telas usam para saber quando reler. */
  versao = 0;
  /** Última falha ao gravar no aparelho; volta a null quando tudo é gravado. */
  problemaGravacao: string | null = null;
  /** Tabelas que estavam danificadas ao abrir (o texto original foi guardado à parte). */
  tabelasDanificadas: NomeTabela[] = [];

  /** Técnico logado agora. Sem ninguém logado, nada é enviado. */
  private dono: Dono | null = null;

  constructor(private disco: Disco, private novoId: () => string) {}

  /**
   * Muda o técnico logado (null ao sair). Itens de antes desta versão, sem dono, ficam com o
   * primeiro técnico que entrar: na prática, quem já estava logado no aparelho.
   */
  definirDono(dono: Dono | null) {
    this.dono = dono;
    if (!dono) {
      this.versao++;
      this.avisar();
      return;
    }
    const semDono = (x: { dono?: Dono | null }) => !x.dono;
    if (this.t.fila.some(semDono) || this.t.fotos.some(semDono) || this.t.rest.some(semDono)) {
      this.t.fila = this.t.fila.map((x) => (x.dono ? x : { ...x, dono }));
      this.t.fotos = this.t.fotos.map((x) => (x.dono ? x : { ...x, dono }));
      this.t.rest = this.t.rest.map((x) => (x.dono ? x : { ...x, dono }));
      this.mudou('fila', 'fotos', 'rest');
    } else {
      this.versao++;
      this.avisar();
    }
  }

  donoAtualId(): string | null {
    return this.dono?.id ?? null;
  }

  private doDono(x: { dono?: Dono | null }): boolean {
    return this.dono != null && x.dono?.id === this.dono.id;
  }

  /** Itens do técnico logado ainda no aparelho (fila, fotos e solicitações). */
  pendentesDoDono(): number {
    return this.t.fila.filter((x) => this.doDono(x)).length + this.t.fotos.filter((x) => this.doDono(x)).length + this.t.rest.filter((x) => this.doDono(x)).length;
  }

  /** Itens de outros técnicos esperando o dono entrar neste aparelho, por nome. */
  outrosDonos(): { id: string; nome: string; quantidade: number }[] {
    const conta = new Map<string, { id: string; nome: string; quantidade: number }>();
    for (const x of [...this.t.fila, ...this.t.fotos, ...this.t.rest]) {
      if (!x.dono || this.doDono(x)) continue;
      const atual = conta.get(x.dono.id) ?? { id: x.dono.id, nome: x.dono.nome, quantidade: 0 };
      atual.quantidade++;
      conta.set(x.dono.id, atual);
    }
    return [...conta.values()];
  }

  /** O item usa um cadastro que outro técnico criou/alterou e ainda não subiu: espera. */
  private esperaOutroDono(payload: Registro): boolean {
    const deps = dependencias(payload);
    return deps.length > 0 && this.t.fila.some((f) => !this.doDono(f) && deps.includes(f.entityId));
  }

  async abrir(): Promise<void> {
    for (const nome of NOMES) {
      const bruto = await this.disco.ler(PREFIXO + nome);
      if (bruto == null) continue;
      try {
        (this.t as any)[nome] = JSON.parse(bruto);
      } catch {
        // Tabela danificada: guarda o texto original antes de qualquer gravação por cima.
        // Se nem isso der certo, o erro sobe e o app não abre (melhor do que apagar a fila).
        await this.disco.gravarJuntos([[`${PREFIXO}danificada.${nome}.${this.novoId()}`, bruto]]);
        this.tabelasDanificadas.push(nome);
      }
    }
  }

  ouvir(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private avisar() {
    for (const fn of this.ouvintes) fn();
  }

  /**
   * Espera tudo o que mudou estar gravado no aparelho. Rejeita com ErroGravacao se a última
   * tentativa falhou; chamar de novo tenta gravar outra vez o que ficou pendente.
   */
  esperarGravacao(): Promise<void> {
    if (this.sujas.size && !this.agendado) this.agendar();
    return this.gravando;
  }

  private mudou(...tabelas: NomeTabela[]) {
    this.versao++;
    for (const nome of tabelas) this.sujas.add(nome);
    this.agendar();
    this.avisar();
  }

  /** Junta as mudanças do mesmo momento (mesmo clique) numa gravação só, depois da anterior. */
  private agendar() {
    if (this.agendado) return;
    this.agendado = true;
    this.gravando = this.gravando.catch(() => undefined).then(() => this.gravarSujas());
    // Quem não espera a gravação não deve ver "rejeição não tratada"; o problema fica em problemaGravacao.
    this.gravando.catch(() => undefined);
  }

  private async gravarSujas(): Promise<void> {
    this.agendado = false;
    // O retrato é tirado agora (não quando a mudança aconteceu): inclui o que falhou antes.
    const nomes = [...this.sujas];
    this.sujas.clear();
    if (!nomes.length) return;
    const pares = nomes.map((n): [string, string] => [PREFIXO + n, JSON.stringify(this.t[n])]);
    try {
      await this.disco.gravarJuntos(pares);
    } catch (e) {
      for (const n of nomes) this.sujas.add(n);
      this.problemaGravacao = e instanceof Error ? e.message : String(e);
      this.versao++;
      this.avisar();
      throw new ErroGravacao(e);
    }
    if (this.problemaGravacao && !this.sujas.size) {
      this.problemaGravacao = null;
      this.versao++;
      this.avisar();
    }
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
        dono: this.dono,
      },
    ];
    this.mudou('fila', 'seq');
  }
  operacoesProntas(agora: string, limite = 50): ItemFila[] {
    return this.t.fila
      .filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora) && this.doDono(f) && !this.esperaOutroDono(f.payload))
      .slice(0, limite);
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
      { seq: this.proximoSeq(), ...p, status: 'pending', attempts: 0, lastError: null, nextAttemptAt: null, dono: this.dono },
    ];
    this.mudou('fotos', 'seq');
  }
  /** Fotos prontas: a visita já foi aceita pelo servidor (não está mais na fila). */
  fotosProntas(agora: string, limite = 10): ItemFoto[] {
    return this.t.fotos
      .filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora) && this.doDono(f))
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
        dono: this.dono,
      },
    ];
    this.mudou('rest', 'seq');
  }
  restPronto(agora: string, limite = 20): ItemRest[] {
    return this.t.rest
      .filter((f) => f.status === 'pending' && vence(f.nextAttemptAt, agora) && this.doDono(f) && !this.esperaOutroDono(f.payload))
      .slice(0, limite);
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
