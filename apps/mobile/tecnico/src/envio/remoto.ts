// Conversa com a API (apps/api): /sync/push, /sync/pull, fotos e chamadas REST das solicitações.
// O motor de envio depende só da interface `Remoto`, o que permite testar sem rede.
import type { OperacaoEnvio, PaginaRecebida, ResultadoEnvio } from '@agrointegra/mobile-comum';

/** Falha de HTTP. `tentarDeNovo` vale para 5xx, 429 e falha sem resposta. */
export class ErroHttp extends Error {
  constructor(public status: number | null, mensagem: string, public tentarDeNovo: boolean) {
    super(mensagem);
  }
}

/** Sem conexão: não é erro do técnico, só espera a próxima tentativa. */
export class SemConexao extends Error {
  constructor() {
    super('Sem conexão');
  }
}

export interface Remoto {
  rest(metodo: string, caminho: string, corpo?: Record<string, unknown>): Promise<Record<string, any>>;
  enviar(ops: OperacaoEnvio[]): Promise<ResultadoEnvio[]>;
  receber(desde: string | null, limite: number): Promise<PaginaRecebida>;
  enviarFoto(visitId: string, photoId: string, dataUrl: string): Promise<void>;
}

export interface Cabecalhos {
  token: string | null;
  organizacao: string | null;
}

const TEMPO_LIMITE = 30000;

/** Chamada HTTP com tempo-limite, cabeçalhos da sessão e mensagens em português. */
export async function chamar(
  base: string,
  metodo: string,
  caminho: string,
  corpo: unknown,
  sessao: Cabecalhos | null,
  buscar: typeof fetch = fetch,
): Promise<Record<string, any>> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE);
  const cab: Record<string, string> = { Accept: 'application/json' };
  if (corpo !== undefined) cab['Content-Type'] = 'application/json';
  if (sessao?.token) {
    cab.Authorization = `Bearer ${sessao.token}`;
    if (sessao.organizacao) cab['X-Organization-Id'] = sessao.organizacao;
  }
  let resposta: Response;
  try {
    resposta = await buscar(base + caminho, {
      method: metodo,
      headers: cab,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: controle.signal,
    });
  } catch {
    throw new SemConexao();
  } finally {
    clearTimeout(relogio);
  }
  let dados: any = {};
  try {
    const texto = await resposta.text();
    dados = texto ? JSON.parse(texto) : {};
  } catch {
    dados = {};
  }
  if (!resposta.ok) {
    const bruto = dados?.message;
    const mensagem = Array.isArray(bruto) ? bruto.join(' ') : bruto ? String(bruto) : 'Não foi possível sincronizar agora.';
    const s = resposta.status;
    throw new ErroHttp(s, mensagem, s >= 500 || s === 429);
  }
  return dados ?? {};
}

export class RemotoHttp implements Remoto {
  constructor(private base: string, private sessao: () => Cabecalhos | null, private buscar: typeof fetch = fetch) {}

  rest(metodo: string, caminho: string, corpo?: Record<string, unknown>) {
    return chamar(this.base, metodo, caminho, corpo ?? {}, this.sessao(), this.buscar);
  }

  async enviar(ops: OperacaoEnvio[]): Promise<ResultadoEnvio[]> {
    const r = await chamar(this.base, 'POST', '/sync/push', { operations: ops }, this.sessao(), this.buscar);
    return (r.results ?? []) as ResultadoEnvio[];
  }

  async receber(desde: string | null, limite: number): Promise<PaginaRecebida> {
    const q = `?since=${encodeURIComponent(desde ?? '')}&limit=${limite}`;
    return (await chamar(this.base, 'GET', '/sync/pull' + q, undefined, this.sessao(), this.buscar)) as PaginaRecebida;
  }

  async enviarFoto(visitId: string, photoId: string, dataUrl: string) {
    await chamar(this.base, 'PUT', `/sync/visits/${visitId}/photos/${photoId}`, { image: dataUrl }, this.sessao(), this.buscar);
  }
}
