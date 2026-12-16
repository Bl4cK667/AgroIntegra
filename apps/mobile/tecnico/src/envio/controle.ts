// Dispara o envio (ao desbloquear, ao voltar a internet e pelo botão) e guarda a situação para a tela.
import type { Banco } from '../dados/banco';
import type { Motor, Relatorio } from './motor';

export type Fase = 'idle' | 'syncing' | 'upToDate' | 'pending' | 'offline' | 'needsLogin' | 'error';

export interface SituacaoEnvio {
  fase: Fase;
  pendentes: number;
  ultimoEnvio: Date | null;
  mensagem: string | null;
}

export function faseDe(r: Relatorio, pendentes: number): Fase {
  if (r.ocupado) return 'syncing';
  if (r.precisaEntrar) return 'needsLogin';
  if (r.semConexao) return 'offline';
  if (r.erro) return 'error';
  return pendentes > 0 ? 'pending' : 'upToDate';
}

export class ControleEnvio {
  situacao: SituacaoEnvio = { fase: 'idle', pendentes: 0, ultimoEnvio: null, mensagem: null };
  private ouvintes = new Set<() => void>();

  constructor(private motor: Motor, private banco: Banco) {}

  ouvir(fn: () => void) {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private mudar(s: SituacaoEnvio) {
    this.situacao = s;
    for (const fn of this.ouvintes) fn();
  }

  async enviarAgora() {
    if (this.situacao.fase === 'syncing') return;
    this.mudar({ ...this.situacao, fase: 'syncing' });
    const r = await this.motor.rodar();
    // Só o que este técnico pode enviar; o de outros técnicos aparece à parte na agenda.
    const pendentes = this.banco.pendentesDoDono();
    const falhou = r.ocupado || r.erro || r.semConexao || r.precisaEntrar;
    this.mudar({
      fase: faseDe(r, pendentes),
      pendentes,
      ultimoEnvio: falhou ? this.situacao.ultimoEnvio : new Date(),
      mensagem: r.erro ?? (r.descartadas.length ? r.descartadas.join('\n') : null),
    });
  }
}
