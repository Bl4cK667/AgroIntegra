// "Celular de mentira" para os testes do agricultor.
import type { Aparelho, TipoBiometria } from '../src/aparelho';
import { ArquivoNaMemoria } from '../src/dados/loja';
import { ApiProdutor, apiDemo } from '../src/dados/regras';
import { montarApp } from '../src/estado';

export interface Falsos {
  biometria: TipoBiometria;
  confirma: boolean;
  rede: boolean;
  aoMudarRede: ((v: boolean) => void)[];
  links: string[];
  falas: string[];
  compartilhados: { assunto: string; texto: string }[];
  arquivos: { nome: string; conteudo: string }[];
  fotos: number;
  gravando: boolean;
  tocados: string[];
  clima: any;
}

let n = 0;
export const idFalso = () => `id-${++n}`;

export function aparelhoFalso(): { a: Aparelho; f: Falsos } {
  const f: Falsos = {
    biometria: 'none',
    confirma: true,
    rede: true,
    aoMudarRede: [],
    links: [],
    falas: [],
    compartilhados: [],
    arquivos: [],
    fotos: 0,
    gravando: false,
    tocados: [],
    clima: null,
  };
  const a: Aparelho = {
    tipoBiometria: async () => f.biometria,
    confirmar: async () => f.confirma,
    lerGps: async () => ({ latitude: -10.5291, longitude: -55.2268, accuracy: 9 }),
    escolherFoto: async () => `file:///fotos/foto-${++f.fotos}.jpg`,
    comecarGravacao: async () => (f.gravando = true),
    pararGravacao: async () => {
      f.gravando = false;
      return 'file:///audios/audio-1.m4a';
    },
    tocar: async (c) => void f.tocados.push(c),
    pararDeTocar: async () => undefined,
    falar: async (t) => void f.falas.push(t),
    pararDeFalar: async () => undefined,
    abrirLink: async (u) => {
      f.links.push(u);
      return true;
    },
    compartilharTexto: async (assunto, texto) => void f.compartilhados.push({ assunto, texto }),
    compartilharArquivo: async (nome, conteudo) => void f.arquivos.push({ nome, conteudo }),
    temRede: async () => f.rede,
    aoMudarRede: (fn) => {
      f.aoMudarRede.push(fn);
      return () => undefined;
    },
    buscar: (async () => {
      if (!f.clima) throw new Error('sem rede nos testes');
      return { ok: true, status: 200, json: async () => f.clima } as Response;
    }) as unknown as typeof fetch,
    novoId: idFalso,
  };
  return { a, f };
}

export async function appDeTeste(api: ApiProdutor = apiDemo) {
  const { a, f } = aparelhoFalso();
  const arquivo = new ArquivoNaMemoria();
  const app = await montarApp(a, arquivo, api);
  return { app, f, arquivo };
}

/** Já entrou, aceitou a privacidade e viu os primeiros passos. */
export async function appPronto(api?: ApiProdutor) {
  const t = await appDeTeste(api);
  t.app.loja.setConfig('logged', true);
  t.app.loja.setConfig('consentAt', '2026-12-01T10:00:00.000Z');
  t.app.loja.setConfig('tutorial', true);
  t.app.sessao.setDesbloqueado(true);
  return t;
}
