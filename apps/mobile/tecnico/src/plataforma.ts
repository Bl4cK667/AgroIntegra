// O que o app pede ao celular. No aparelho, `plataforma-celular.ts` responde com os
// recursos do Android; nos testes, uma versão de mentira responde na memória.
import type { Disco } from './dados/banco';

/** Armazenamento protegido do aparelho (Keystore). Sessão, PIN e chave do banco. */
export interface Cofre {
  ler(chave: string): Promise<string | null>;
  gravar(chave: string, valor: string): Promise<void>;
  apagar(chave: string): Promise<void>;
}

export type TipoBiometria = 'none' | 'fingerprint' | 'face' | 'both';

/** Digital ou rosto. O app nunca vê a digital nem o rosto: o celular só responde se é o dono. */
export interface Biometria {
  tipo(): Promise<TipoBiometria>;
  confirmar(motivo: string): Promise<boolean>;
}

export interface LeituraGps {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface Gps {
  /** null quando não há permissão ou o GPS está desligado. */
  ler(): Promise<LeituraGps | null>;
}

export interface Fotos {
  /** Escolhe (ou tira), comprime e guarda a foto dentro do app. null se cancelou. */
  escolher(origem: 'galeria' | 'camera'): Promise<string | null>;
  apagar(caminho: string): Promise<void>;
  /** "data:image/jpeg;base64,...", para enviar. Falha se o arquivo sumiu. */
  lerDataUrl(caminho: string): Promise<string>;
}

export interface Plataforma {
  cofre: Cofre;
  /** Abre o banco do aparelho (criptografado com a chave do cofre). */
  abrirDisco(cofre: Cofre): Promise<Disco>;
  biometria: Biometria;
  gps: Gps;
  fotos: Fotos;
  buscar: typeof fetch;
  novoId(): string;
  bytesAleatorios(n: number): Uint8Array;
  /** Avisa quando a internet volta. Devolve a função para parar de ouvir. */
  aoVoltarInternet(fn: () => void): () => void;
}

/** Máximo de fotos por visita (regra da API). */
export const MAX_FOTOS = 3;
/** Limite por foto depois de comprimir (regra da API: 2 MB). */
export const MAX_BYTES_FOTO = 2 * 1024 * 1024;
