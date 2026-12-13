// Sessão do técnico e seu armazenamento protegido (sessão, PIN e entrada pela biometria).
import { deBase64, deUtf8, paraBase64, pinConfere, resumoPin, VOLTAS_PIN } from '@agrointegra/mobile-comum';

import type { Cofre } from '../plataforma';

export interface Organizacao {
  id: string;
  name: string;
  role: string;
}

/** O token vale 8 h na API e não há renovação (lacuna registrada no backend). */
export interface Sessao {
  accessToken: string;
  expiresAt: string;
  userId: string;
  name: string;
  email: string;
  organizations: Organizacao[];
  /** Organização ativa. null quando há várias e ainda não escolheu. */
  organizationId: string | null;
  role: string | null;
}

export const temOrganizacao = (s: Sessao): boolean => s.organizationId != null;

/** Expirou: o app ainda abre sem internet, mas precisa entrar de novo para enviar dados. */
export const expirou = (s: Sessao, agora = new Date()): boolean => agora.getTime() >= Date.parse(s.expiresAt);

export function comOrganizacao(s: Sessao, id: string): Sessao {
  const org = s.organizations.find((o) => o.id === id);
  if (!org) return s;
  return { ...s, organizationId: org.id, role: org.role };
}

/** Lê o "exp" (segundos) de um JWT, sem conferir a assinatura. */
export function validadeDoToken(token: string): Date | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  try {
    const exp = JSON.parse(deUtf8(deBase64(partes[1].replace(/-/g, '+').replace(/_/g, '/')))).exp;
    return typeof exp === 'number' ? new Date(exp * 1000) : null;
  } catch {
    return null;
  }
}

export type ResultadoPin = { ok: true } | { ok: false; restantes: number } | { bloqueado: true };

export interface LoginBiometria {
  email: string;
  password: string;
}

const CHAVE_SESSAO = 'agrointegra.session.v1';
const CHAVE_PIN = 'agrointegra.pin.v1';
const CHAVE_TENTATIVAS = 'agrointegra.pin_attempts.v1';
const CHAVE_BIOMETRIA = 'agrointegra.biometric_login.v1';
export const MAX_TENTATIVAS_PIN = 5;

/** Sessão e PIN no armazenamento protegido. Nada disso vai para arquivo comum ou registro de erros. */
export class CofreSessao {
  constructor(private cofre: Cofre, private aleatorio: (n: number) => Uint8Array, private voltas = VOLTAS_PIN) {}

  async lerSessao(): Promise<Sessao | null> {
    const bruto = await this.cofre.ler(CHAVE_SESSAO);
    if (!bruto) return null;
    try {
      return JSON.parse(bruto) as Sessao;
    } catch {
      // Dado corrompido: trata como sem sessão e pede login de novo.
      await this.cofre.apagar(CHAVE_SESSAO);
      return null;
    }
  }

  gravarSessao(s: Sessao) {
    return this.cofre.gravar(CHAVE_SESSAO, JSON.stringify(s));
  }

  async temPin(): Promise<boolean> {
    return (await this.cofre.ler(CHAVE_PIN)) != null;
  }

  async salvarPin(pin: string) {
    const sal = paraBase64(this.aleatorio(16));
    await this.cofre.gravar(CHAVE_PIN, JSON.stringify({ salt: sal, hash: resumoPin(pin, sal, this.voltas) }));
    await this.cofre.gravar(CHAVE_TENTATIVAS, '0');
  }

  /** Confere o PIN. Depois de 5 erros, apaga o PIN e pede a senha. */
  async conferirPin(pin: string): Promise<ResultadoPin> {
    const bruto = await this.cofre.ler(CHAVE_PIN);
    if (!bruto) return { bloqueado: true };
    const guardado = JSON.parse(bruto) as { salt: string; hash: string };
    if (pinConfere(pin, guardado.salt, guardado.hash, this.voltas)) {
      await this.cofre.gravar(CHAVE_TENTATIVAS, '0');
      return { ok: true };
    }
    const tentativas = (Number(await this.cofre.ler(CHAVE_TENTATIVAS)) || 0) + 1;
    if (tentativas >= MAX_TENTATIVAS_PIN) {
      await this.cofre.apagar(CHAVE_PIN);
      await this.cofre.apagar(CHAVE_TENTATIVAS);
      return { bloqueado: true };
    }
    await this.cofre.gravar(CHAVE_TENTATIVAS, String(tentativas));
    return { ok: false, restantes: MAX_TENTATIVAS_PIN - tentativas };
  }

  /** Entrada pela digital ou pelo rosto: e-mail e senha ficam no Keystore e só são usados
   *  depois que o celular confirma a biometria. Só existe se o técnico ativou. */
  async lerLoginBiometria(): Promise<LoginBiometria | null> {
    const bruto = await this.cofre.ler(CHAVE_BIOMETRIA);
    if (!bruto) return null;
    try {
      return JSON.parse(bruto) as LoginBiometria;
    } catch {
      await this.cofre.apagar(CHAVE_BIOMETRIA);
      return null;
    }
  }

  async temLoginBiometria(): Promise<boolean> {
    return (await this.lerLoginBiometria()) != null;
  }

  salvarLoginBiometria(email: string, password: string) {
    return this.cofre.gravar(CHAVE_BIOMETRIA, JSON.stringify({ email, password }));
  }

  apagarLoginBiometria() {
    return this.cofre.apagar(CHAVE_BIOMETRIA);
  }

  /** Sair: apaga sessão e PIN. A entrada pela biometria continua (é do aparelho). */
  async apagarEntrada() {
    await this.cofre.apagar(CHAVE_SESSAO);
    await this.cofre.apagar(CHAVE_PIN);
    await this.cofre.apagar(CHAVE_TENTATIVAS);
  }
}
