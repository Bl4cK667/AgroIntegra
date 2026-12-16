// Apoio dos testes: um "celular de mentira" na memória e o app já montado em modo demonstração.
import { Config } from '../src/config';
import { DiscoNaMemoria } from '../src/dados/banco';
import { App, montarApp } from '../src/estado';
import type { Remoto } from '../src/envio/remoto';
import type { Cofre, LeituraGps, Plataforma, TipoBiometria } from '../src/plataforma';

export class CofreNaMemoria implements Cofre {
  dados = new Map<string, string>();
  async ler(k: string) {
    return this.dados.get(k) ?? null;
  }
  async gravar(k: string, v: string) {
    this.dados.set(k, v);
  }
  async apagar(k: string) {
    this.dados.delete(k);
  }
}

export interface Falsos {
  biometria: TipoBiometria;
  biometriaConfirma: boolean;
  gps: LeituraGps | null;
  fotos: string[];
  apagadas: string[];
  pedidosBiometria: string[];
  internet: (() => void)[];
}

/** Disco que anota cada gravação e pode falhar de propósito (celular cheio, SQLite com erro). */
export class DiscoInstavel extends DiscoNaMemoria {
  falhar = false;
  gravacoes: string[][] = [];
  async gravarJuntos(pares: [string, string][]) {
    this.gravacoes.push(pares.map(([k]) => k));
    if (this.falhar) throw new Error('database or disk is full');
    return super.gravarJuntos(pares);
  }
}

let contador = 0;
export const idFalso = () => `id-${++contador}`;

export function plataformaFalsa(disco = new DiscoNaMemoria(), cofre = new CofreNaMemoria()): { p: Plataforma; f: Falsos; disco: DiscoNaMemoria; cofre: CofreNaMemoria } {
  const f: Falsos = {
    biometria: 'none',
    biometriaConfirma: true,
    gps: { latitude: -10.53, longitude: -55.22, accuracy: 6 },
    fotos: [],
    apagadas: [],
    pedidosBiometria: [],
    internet: [],
  };
  let n = 0;
  const p: Plataforma = {
    cofre,
    abrirDisco: async () => disco,
    biometria: {
      tipo: async () => f.biometria,
      confirmar: async (motivo) => {
        f.pedidosBiometria.push(motivo);
        return f.biometriaConfirma;
      },
    },
    gps: { ler: async () => f.gps },
    fotos: {
      escolher: async () => {
        const c = `file:///fotos/foto-${++n}.jpg`;
        f.fotos.push(c);
        return c;
      },
      apagar: async (c) => {
        f.apagadas.push(c);
      },
      lerDataUrl: async () => 'data:image/jpeg;base64,/9j/AA==',
    },
    buscar: (async () => {
      throw new Error('sem rede nos testes');
    }) as unknown as typeof fetch,
    novoId: idFalso,
    bytesAleatorios: (k) => Uint8Array.from({ length: k }, (_, i) => (i * 37) & 255),
    aoVoltarInternet: (fn) => {
      f.internet.push(fn);
      return () => undefined;
    },
  };
  return { p, f, disco, cofre };
}

export const configDemo: Config = { api: 'https://api.teste', demo: true, testeHttp: false };

/** App em modo demonstração, com PIN rápido (poucas voltas) para o teste não demorar. */
export async function appDeTeste(o: { remoto?: Remoto; cfg?: Config; disco?: DiscoNaMemoria } = {}) {
  const { p, f, disco, cofre } = plataformaFalsa(o.disco);
  const app: App = await montarApp(p, o.cfg ?? configDemo, { voltasPin: 3, remoto: o.remoto });
  return { app, f, disco, cofre, p };
}
