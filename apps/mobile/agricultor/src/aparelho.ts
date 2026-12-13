// O que o app do agricultor usa do celular. No celular: aparelho-celular.ts. Nos testes: um falso.

export type TipoBiometria = 'none' | 'fingerprint' | 'face' | 'both';

export interface LeituraGps {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface Aparelho {
  tipoBiometria(): Promise<TipoBiometria>;
  /** Pede a digital ou o rosto. O app não guarda nada: quem confere é o celular. */
  confirmar(motivo: string): Promise<boolean>;
  lerGps(): Promise<LeituraGps | null>;
  /** Tira ou escolhe uma foto e devolve o caminho do arquivo guardado no app. */
  escolherFoto(camera: boolean): Promise<string | null>;
  comecarGravacao(): Promise<boolean>;
  pararGravacao(): Promise<string | null>;
  tocar(caminho: string): Promise<void>;
  pararDeTocar(): Promise<void>;
  falar(texto: string): Promise<void>;
  pararDeFalar(): Promise<void>;
  abrirLink(url: string): Promise<boolean>;
  compartilharTexto(assunto: string, texto: string): Promise<void>;
  compartilharArquivo(nome: string, conteudo: string): Promise<void>;
  temRede(): Promise<boolean>;
  aoMudarRede(fn: (ligada: boolean) => void): () => void;
  buscar: typeof fetch;
  novoId(): string;
}

export const textoBotaoBiometria = (t: TipoBiometria) =>
  t === 'fingerprint' ? 'Entrar com a digital' : t === 'face' ? 'Entrar com o rosto' : 'Entrar com digital ou rosto';

export const nomeBiometria = (t: TipoBiometria) =>
  t === 'fingerprint' ? 'a digital' : t === 'face' ? 'o rosto' : 'a digital ou o rosto';

/** Endereço da API, só quando o APK é gerado para um servidor de verdade. Vazio = demonstração. */
export const API_URL: string = process.env.EXPO_PUBLIC_API_URL ?? '';
