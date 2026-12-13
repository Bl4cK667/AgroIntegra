// Os dados do agricultor no celular: listas de registros + configurações, guardadas
// num arquivo só (gravado 300 ms depois da última mudança). Cada registro tem
// syncStatus "pending" até chegar à secretaria.
import { Entidade } from '@agrointegra/mobile-comum';

export type Registro = Record<string, any>;

/** Nomes das listas guardadas no celular. */
export const Col = {
  producer: 'producer',
  properties: 'properties',
  visits: 'visits',
  requests: 'requests',
  programs: 'programs',
  notifications: 'notifications',
  events: 'events',
  documents: 'documents',
  // Caderno: fica só no celular (não vai para o servidor).
  financeEntries: 'financeEntries',
  animals: 'animals',
  animalEvents: 'animalEvents',
  cropNotes: 'cropNotes',
} as const;

/** O que o app envia ao servidor e com qual nome de entidade (ver API.md). */
export const enviaveis: Record<string, string> = {
  [Col.requests]: Entidade.request,
  [Col.visits]: Entidade.visit,
  [Col.programs]: Entidade.enrollment,
  [Col.notifications]: Entidade.notification,
  [Col.events]: Entidade.event,
  [Col.documents]: Entidade.document,
};

/** Nome de cada lista em "Meus dados". */
export const nomesDasListas: [string, string][] = [
  [Col.properties, 'Propriedades'],
  [Col.visits, 'Visitas do técnico'],
  [Col.requests, 'Solicitações'],
  [Col.programs, 'Programas'],
  [Col.notifications, 'Avisos'],
  [Col.events, 'Agenda'],
  [Col.financeEntries, 'Gastos e vendas'],
  [Col.animals, 'Tipos de animais'],
  [Col.animalEvents, 'Lançamentos de animais'],
  [Col.cropNotes, 'Anotações da lavoura'],
  [Col.documents, 'Documentos'],
];

/** Onde o arquivo é guardado (no celular: arquivo do app; nos testes: memória). */
export interface Arquivo {
  ler(): Promise<string | null>;
  gravar(texto: string): Promise<void>;
}

export class ArquivoNaMemoria implements Arquivo {
  texto: string | null = null;
  async ler() {
    return this.texto;
  }
  async gravar(t: string) {
    this.texto = t;
  }
}

export const agora = (): string => new Date().toISOString();

export class Loja {
  private dados: Record<string, Registro[]> = {};
  private conf: Record<string, unknown> = {};
  private ouvintes = new Set<() => void>();
  private relogio: ReturnType<typeof setTimeout> | null = null;
  private gravando: Promise<void> = Promise.resolve();
  /** Muda a cada alteração (as telas usam para saber que precisam redesenhar). */
  versao = 0;
  /** Tem internet de verdade e não está em "Simular sem internet". */
  temRede = true;

  constructor(
    private arquivo: Arquivo | null,
    readonly novoId: () => string,
  ) {}

  online(): boolean {
    return this.temRede && !this.config('simOffline', false);
  }

  setRede(v: boolean) {
    if (this.temRede === v) return;
    this.temRede = v;
    this.avisar(false);
  }

  ouvir = (fn: () => void) => {
    this.ouvintes.add(fn);
    return () => {
      this.ouvintes.delete(fn);
    };
  };

  /** Sem os apagados. */
  todos(col: string): Registro[] {
    return (this.dados[col] ?? []).filter((r) => r.deletedAt == null);
  }

  bruto(col: string): Registro[] {
    return [...(this.dados[col] ?? [])];
  }

  porId(col: string, id: string | null | undefined): Registro | null {
    if (id == null) return null;
    return (this.dados[col] ?? []).find((r) => r.id === id) ?? null;
  }

  criar(col: string, dados: Registro): Registro {
    const t = agora();
    const r: Registro = { id: this.novoId(), createdAt: t, updatedAt: t, deletedAt: null, ...dados, syncStatus: 'pending' };
    this.dados[col] = [r, ...(this.dados[col] ?? [])];
    this.avisar();
    return r;
  }

  atualizar(col: string, id: string, mudancas: Registro): Registro | null {
    const lista = this.dados[col] ?? [];
    const i = lista.findIndex((r) => r.id === id);
    if (i < 0) return null;
    lista[i] = { ...lista[i], ...mudancas, updatedAt: agora(), syncStatus: 'pending' };
    this.dados[col] = [...lista];
    this.avisar();
    return lista[i];
  }

  apagar(col: string, id: string) {
    this.atualizar(col, id, { deletedAt: agora() });
  }

  trocar(col: string, lista: Registro[]) {
    this.dados[col] = lista;
    this.avisar();
  }

  trocarTudo(tudo: Record<string, Registro[]>) {
    this.dados = Object.fromEntries(Object.entries(tudo).map(([k, v]) => [k, [...v]]));
    this.avisar();
  }

  pendentes(cols: string[]): number {
    return cols.reduce((n, c) => n + (this.dados[c] ?? []).filter((r) => r.syncStatus === 'pending').length, 0);
  }

  config<T>(chave: string, padrao: T): T {
    const v = this.conf[chave];
    return v === undefined || v === null ? padrao : (v as T);
  }

  setConfig(chave: string, valor: unknown) {
    if (valor === null || valor === undefined) delete this.conf[chave];
    else this.conf[chave] = valor;
    this.avisar();
  }

  async carregar() {
    if (!this.arquivo) return;
    try {
      const texto = await this.arquivo.ler();
      if (!texto) return;
      const j = JSON.parse(texto);
      this.dados = j.data ?? {};
      this.conf = j.config ?? {};
    } catch {
      // Arquivo estragado: começa do zero (os exemplos voltam).
    }
  }

  async gravarAgora() {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
    if (!this.arquivo) return;
    const texto = JSON.stringify({ data: this.dados, config: this.conf });
    this.gravando = this.gravando.then(() => this.arquivo!.gravar(texto)).catch(() => undefined);
    await this.gravando;
  }

  async limpar() {
    this.dados = {};
    this.conf = {};
    this.avisar();
    await this.gravarAgora();
  }

  exportar() {
    return { data: this.dados };
  }

  private avisar(gravar = true) {
    this.versao++;
    this.ouvintes.forEach((f) => f());
    if (!gravar || !this.arquivo) return;
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = setTimeout(() => void this.gravarAgora(), 300);
  }
}

/** Sessão aberta (só na memória). */
export class SessaoApp {
  /** Passou pela digital/rosto nesta abertura do app. */
  desbloqueado = false;
  /** Escolheu "Entrar com código": não oferece a digital de novo nesta abertura. */
  pularBiometria = false;
  private ouvintes = new Set<() => void>();
  versao = 0;

  ouvir = (fn: () => void) => {
    this.ouvintes.add(fn);
    return () => {
      this.ouvintes.delete(fn);
    };
  };

  setDesbloqueado(v: boolean) {
    this.desbloqueado = v;
    this.versao++;
    this.ouvintes.forEach((f) => f());
  }
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0];
