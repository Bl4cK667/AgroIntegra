// Ciclo de envio: fila (lotes de 50) → solicitações → fotos das visitas aceitas → recebimento paginado.
import type { OperacaoEnvio, ResultadoEnvio } from '@agrointegra/mobile-comum';

import { Banco, ItemFila, Registro } from '../dados/banco';
import { isoUtc } from '../dados/texto';
import { ErroHttp, Remoto, SemConexao } from './remoto';

const CHAVE_CURSOR = 'sync.cursor';
const CHAVE_AVISO = 'aviso.pendencias.'; // + id do técnico: quando o servidor foi avisado
const UM_DIA = 24 * 60 * 60 * 1000;
export const LOTE_ENVIO = 50;
export const LIMITE_PAGINA = 200;

/** Ordem de aplicação no recebimento: pais antes dos filhos. Nome no pull → nome local. */
const ORDEM: [string, string][] = [
  ['producers', 'producer'],
  ['properties', 'property'],
  ['requests', 'request'],
  ['visits', 'visit'],
  ['features', 'feature'],
];

export interface Relatorio {
  aplicadas: number;
  descartadas: string[];
  falhas: number;
  fotos: number;
  recebidos: number;
  solicitacoes: number;
  precisaEntrar?: boolean;
  semConexao?: boolean;
  ocupado?: boolean;
  erro?: string;
}

const vazio = (): Relatorio => ({ aplicadas: 0, descartadas: [], falhas: 0, fotos: 0, recebidos: 0, solicitacoes: 0 });

/** Espera antes de tentar de novo: 5 s, 10 s, 20 s... até 15 min, com até 20% de folga. */
export function espera(tentativas: number, sorte: () => number = Math.random): number {
  const passo = Math.min(Math.max(tentativas - 1, 0), 10);
  const bruto = 5000 * 2 ** passo;
  const teto = Math.min(bruto, 15 * 60 * 1000);
  return teto + Math.round(teto * 0.2 * sorte());
}

/** Relógio do aparelho corrigido pelo horário do servidor (ele recusa horários mais de 5 min no futuro). */
export class RelogioSync {
  private diferenca = 0;
  agora(): Date {
    return new Date(Date.now() + this.diferenca);
  }
  ajustar(servidor: string) {
    const t = Date.parse(servidor);
    if (Number.isFinite(t)) this.diferenca = t - Date.now();
  }
}

export class Motor {
  private rodando = false;

  constructor(
    private remoto: Remoto,
    private banco: Banco,
    private relogio: RelogioSync,
    private podeEnviar: () => boolean,
    private lerFoto: (caminho: string) => Promise<string>,
    private sorte: () => number = Math.random,
  ) {}

  async rodar(): Promise<Relatorio> {
    if (this.rodando) return { ...vazio(), ocupado: true };
    // Sem sessão válida não há o que enviar nem receber: o técnico precisa entrar de novo.
    if (!this.podeEnviar()) return { ...vazio(), precisaEntrar: true };
    this.rodando = true;
    const r = vazio();
    try {
      await this.enviarFila(r);
      await this.enviarSolicitacoes(r);
      await this.enviarFotos(r);
      await this.receberTudo(r);
      await this.avisarOutrosDonos();
      return r;
    } catch (e) {
      if (e instanceof ErroHttp && e.status === 401) return { ...vazio(), precisaEntrar: true };
      if (e instanceof ErroHttp) return { ...vazio(), erro: e.message };
      if (e instanceof SemConexao) return { ...vazio(), semConexao: true };
      return { ...vazio(), erro: e instanceof Error ? e.message : String(e) };
    } finally {
      this.rodando = false;
    }
  }

  private agora() {
    return isoUtc(this.relogio.agora());
  }

  private depois(tentativas: number) {
    return isoUtc(new Date(this.relogio.agora().getTime() + espera(tentativas, this.sorte)));
  }

  // ---------- fila ----------
  private async enviarFila(r: Relatorio) {
    for (;;) {
      const lote = this.banco.operacoesProntas(this.agora(), LOTE_ENVIO);
      if (!lote.length) break;
      const ops: OperacaoEnvio[] = lote.map((e) => {
        const o: OperacaoEnvio = { entity: e.entity, op: e.op, id: e.entityId, updatedAt: e.updatedAt, data: e.payload };
        if (e.baseUpdatedAt) o.baseUpdatedAt = e.baseUpdatedAt;
        return o;
      });
      const resultados = await this.remoto.enviar(ops);
      const porIndice = new Map<number, ResultadoEnvio>(resultados.map((x) => [x.index, x]));
      lote.forEach((item, i) => {
        const res = porIndice.get(i);
        if (!res) {
          this.reagendar(item, 'Resposta incompleta do servidor.');
          r.falhas++;
          return;
        }
        switch (res.status) {
          case 'applied':
          case 'duplicate':
            this.banco.removerOperacao(item.seq);
            this.aplicarDoServidor(item, res.record ?? null);
            r.aplicadas++;
            break;
          case 'rejected':
            // O servidor ficou com a versão dele: descarta a do aparelho e avisa.
            this.banco.removerOperacao(item.seq);
            this.aplicarDoServidor(item, res.record ?? null);
            r.descartadas.push(res.message ?? 'Uma alteração foi descartada porque o servidor tem uma versão mais recente.');
            break;
          case 'error':
            if (res.retry) this.reagendar(item, res.message ?? null);
            else
              this.banco.atualizarOperacao(item.seq, {
                status: 'failed',
                attempts: item.attempts + 1,
                lastError: res.message ?? 'O servidor recusou esta alteração.',
              });
            r.falhas++;
            break;
          default:
            this.reagendar(item, 'Resposta inesperada do servidor.');
            r.falhas++;
        }
      });
    }
  }

  private aplicarDoServidor(item: ItemFila, registro: Registro | null) {
    if (!registro) return;
    this.aplicar(item.entity, registro);
    if (typeof registro.updatedAt === 'string') this.banco.rebasearOperacoes(item.entity, item.entityId, registro.updatedAt);
  }

  private reagendar(item: ItemFila, mensagem: string | null) {
    const tentativas = item.attempts + 1;
    this.banco.atualizarOperacao(item.seq, {
      status: 'pending',
      attempts: tentativas,
      lastError: mensagem,
      nextAttemptAt: this.depois(tentativas),
    });
  }

  // ---------- solicitações (REST) ----------
  private async enviarSolicitacoes(r: Relatorio) {
    for (;;) {
      const lote = this.banco.restPronto(this.agora());
      if (!lote.length) break;
      for (const item of lote) {
        const corpo = item.payload;
        // Solicitação de um produtor que ainda não subiu: espera o produtor.
        if (item.kind === 'createRequest' && corpo.producerId && this.banco.temPendente('producer', corpo.producerId)) {
          this.banco.atualizarRest(item.seq, {
            status: 'pending',
            attempts: item.attempts,
            lastError: 'Aguardando o produtor ser enviado.',
            nextAttemptAt: isoUtc(new Date(this.relogio.agora().getTime() + 30000)),
          });
          continue;
        }
        let metodo: string;
        let caminho: string;
        switch (item.kind) {
          case 'createRequest':
            metodo = 'POST';
            caminho = '/requests';
            break;
          case 'requestStatus':
            metodo = 'PATCH';
            caminho = `/requests/${item.targetId}/status`;
            break;
          case 'requestPriority':
            metodo = 'PATCH';
            caminho = `/requests/${item.targetId}/priority`;
            break;
          default:
            this.banco.removerRest(item.seq);
            continue;
        }
        try {
          const resposta = await this.remoto.rest(metodo, caminho, corpo);
          this.banco.removerRest(item.seq);
          if (item.kind === 'createRequest') {
            // O id do servidor substitui o temporário; a versão completa chega no próximo recebimento.
            this.banco.apagarRegistro('request', item.targetId);
            if (typeof resposta.id === 'string') this.banco.trocarAlvoRest(item.targetId, resposta.id);
          }
          r.solicitacoes++;
        } catch (e) {
          if (!(e instanceof ErroHttp) || e.status === 401) throw e;
          const tentativas = item.attempts + 1;
          if (e.tentarDeNovo) {
            this.banco.atualizarRest(item.seq, {
              status: 'pending',
              attempts: tentativas,
              lastError: e.message,
              nextAttemptAt: this.depois(tentativas),
            });
          } else {
            // Recusada (ex.: dados inválidos): fica para o técnico ver nas pendências.
            this.banco.atualizarRest(item.seq, { status: 'failed', attempts: tentativas, lastError: e.message });
            r.falhas++;
          }
        }
      }
    }
  }

  // ---------- fotos ----------
  private async enviarFotos(r: Relatorio) {
    for (;;) {
      const lote = this.banco.fotosProntas(this.agora());
      if (!lote.length) break;
      for (const foto of lote) {
        let dataUrl: string;
        try {
          dataUrl = await this.lerFoto(foto.filePath);
        } catch {
          // A foto sumiu do aparelho: não adianta tentar de novo.
          this.banco.atualizarFoto(foto.seq, { status: 'failed', attempts: foto.attempts + 1, lastError: 'A foto não está mais no aparelho.' });
          continue;
        }
        try {
          await this.remoto.enviarFoto(foto.visitId, foto.photoId, dataUrl);
          this.banco.removerFoto(foto.seq);
          r.fotos++;
        } catch (e) {
          if (!(e instanceof ErroHttp) || e.status === 401) throw e;
          const tentativas = foto.attempts + 1;
          if (e.tentarDeNovo)
            this.banco.atualizarFoto(foto.seq, { status: 'pending', attempts: tentativas, lastError: e.message, nextAttemptAt: this.depois(tentativas) });
          else this.banco.atualizarFoto(foto.seq, { status: 'failed', attempts: tentativas, lastError: e.message });
        }
      }
    }
  }

  // ---------- recebimento ----------
  private async receberTudo(r: Relatorio) {
    let cursor = this.banco.meta(CHAVE_CURSOR) ?? '';
    for (;;) {
      const pagina = await this.remoto.receber(cursor || null, LIMITE_PAGINA);
      this.relogio.ajustar(pagina.serverTime);
      for (const [nomePull, nomeLocal] of ORDEM) {
        for (const registro of pagina.changes?.[nomePull] ?? []) {
          this.aplicar(nomeLocal, registro as Registro);
          r.recebidos++;
        }
      }
      // O cursor só avança depois da página gravada: se cair no meio, a página se repete sem perda.
      cursor = pagina.cursor;
      this.banco.setMeta(CHAVE_CURSOR, cursor);
      if (!pagina.hasMore) break;
    }
  }

  // ---------- dados de outros técnicos parados aqui ----------
  /** Avisa o servidor (que manda aviso no painel e e-mail ao dono), no máximo 1 vez por dia por pessoa. */
  private async avisarOutrosDonos() {
    const agora = this.relogio.agora().getTime();
    const donos = this.banco.outrosDonos().filter((d) => {
      const ultimo = Date.parse(this.banco.meta(CHAVE_AVISO + d.id) ?? '');
      return !Number.isFinite(ultimo) || agora - ultimo >= UM_DIA;
    });
    if (!donos.length) return;
    try {
      await this.remoto.rest('POST', '/aparelho/pendencias', { owners: donos.map((d) => ({ userId: d.id, count: d.quantidade })) });
    } catch {
      // Aviso é reforço: se falhar, tenta no próximo envio, sem atrapalhar o resto.
      return;
    }
    for (const d of donos) this.banco.setMeta(CHAVE_AVISO + d.id, isoUtc(new Date(agora)));
  }

  private aplicar(entidade: string, registro: Registro) {
    if (registro.deletedAt != null) this.banco.apagarRegistro(entidade, registro.id);
    else this.banco.gravarRegistro(entidade, registro);
  }
}
