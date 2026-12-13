// Estado de entrada do app: login, organização, PIN e desbloqueio sem internet.
import { pinValido } from '@agrointegra/mobile-comum';

import { chamar, ErroHttp, SemConexao } from '../envio/remoto';
import { credenciaisDemo, sessaoDemo } from '../dados/demo';
import type { Biometria } from '../plataforma';
import { T } from '../textos';
import { CofreSessao, comOrganizacao, LoginBiometria, Organizacao, Sessao, temOrganizacao, validadeDoToken } from './sessao';

export type Situacao = 'loading' | 'signedOut' | 'chooseOrganization' | 'createPin' | 'locked' | 'unlocked';

export interface EstadoEntrada {
  situacao: Situacao;
  sessao: Sessao | null;
  ocupado: boolean;
  erro: string | null;
}

export class ErroEntrada extends Error {}

/** Faz o login na API (ou na demonstração) e monta a sessão. */
export async function entrarNaApi(
  cfg: { api: string; demo: boolean },
  email: string,
  senha: string,
  buscar: typeof fetch,
): Promise<Sessao> {
  if (cfg.demo) {
    if (!credenciaisDemo(email, senha)) throw new ErroEntrada(T.demoInvalidCredentials);
    return sessaoDemo(new Date());
  }
  let corpo: Record<string, any>;
  try {
    corpo = await chamar(cfg.api, 'POST', '/auth/login', { email: email.trim(), password: senha }, null, buscar);
  } catch (e) {
    if (e instanceof SemConexao) throw new ErroEntrada(T.loginNoConnection);
    if (e instanceof ErroHttp) {
      if (e.status === 401) throw new ErroEntrada(T.loginInvalidCredentials);
      // A API manda mensagens em português.
      if (e.message && e.message !== 'Não foi possível sincronizar agora.') throw new ErroEntrada(e.message);
    }
    throw new ErroEntrada(T.loginGenericError);
  }
  const token: string = corpo.accessToken;
  const user = corpo.user ?? {};
  const orgs: Organizacao[] = (user.organizations ?? []).map((o: any) => ({ id: o.id, name: o.name, role: o.role }));
  // Com uma organização ela já fica ativa; com várias, o técnico escolhe.
  const ativa = user.organizationId
    ? orgs.find((o) => o.id === user.organizationId) ?? null
    : orgs.length === 1 ? orgs[0] : null;
  const validade = validadeDoToken(token) ?? new Date(Date.now() + 8 * 3600 * 1000);
  return {
    accessToken: token,
    expiresAt: validade.toISOString(),
    userId: user.id,
    name: user.name,
    email: user.email,
    organizations: orgs,
    organizationId: ativa?.id ?? null,
    role: ativa?.role ?? user.role ?? null,
  };
}

export class Entrada {
  estado: EstadoEntrada = { situacao: 'loading', sessao: null, ocupado: false, erro: null };
  private ouvintes = new Set<() => void>();
  /** E-mail e senha do último login, só na memória, até o técnico decidir (na tela do PIN)
   *  se quer entrar pela digital ou pelo rosto. */
  private ultimoLogin: LoginBiometria | null = null;

  constructor(
    private cofre: CofreSessao,
    private biometria: Biometria,
    private login: (email: string, senha: string) => Promise<Sessao>,
    /** Sessão em memória, usada para montar os cabeçalhos das chamadas. */
    private aoMudarSessao: (s: Sessao | null) => void,
  ) {}

  ouvir(fn: () => void) {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private mudar(parcial: Partial<EstadoEntrada>) {
    this.estado = { ...this.estado, ...parcial };
    for (const fn of this.ouvintes) fn();
  }

  async restaurar() {
    const sessao = await this.cofre.lerSessao();
    if (!sessao) return this.mudar({ situacao: 'signedOut', sessao: null });
    this.aoMudarSessao(sessao);
    if (!temOrganizacao(sessao)) return this.mudar({ situacao: 'chooseOrganization', sessao });
    // Com sessão salva, o app sempre abre pelo PIN ou pela biometria (funciona sem internet).
    const temPin = await this.cofre.temPin();
    this.mudar({ situacao: temPin ? 'locked' : 'createPin', sessao });
  }

  async entrar(email: string, senha: string) {
    this.mudar({ ocupado: true, erro: null });
    try {
      const sessao = await this.login(email, senha);
      await this.cofre.gravarSessao(sessao);
      this.aoMudarSessao(sessao);
      this.ultimoLogin = { email: email.trim(), password: senha };
      // Já usa biometria: atualiza a senha guardada (caso tenha mudado no painel).
      if (await this.cofre.temLoginBiometria()) await this.cofre.salvarLoginBiometria(email.trim(), senha);
      await this.depoisDeEntrar(sessao);
    } catch (e) {
      this.mudar({ ocupado: false, erro: e instanceof Error ? e.message : T.loginGenericError });
    }
  }

  /** Entrar pela digital ou pelo rosto na tela de login (precisa de internet). */
  async entrarComBiometria(quieto = false) {
    const salvo = await this.cofre.lerLoginBiometria();
    if (!salvo) return;
    const ok = await this.biometria.confirmar(T.biometricLoginReason);
    if (!ok) {
      if (!quieto) this.mudar({ erro: T.biometricFailed });
      return;
    }
    await this.entrar(salvo.email, salvo.password);
    if (this.estado.erro === T.loginInvalidCredentials) {
      // Senha trocada no painel: a biometria só volta depois de entrar com a senha nova.
      await this.cofre.apagarLoginBiometria();
      this.mudar({ erro: T.biometricPasswordChanged });
    }
  }

  /** Liga a entrada pela biometria com o e-mail e a senha do último login. */
  async ativarBiometria(): Promise<boolean> {
    const c = this.ultimoLogin;
    if (!c) return false;
    const ok = await this.biometria.confirmar(T.biometricEnableReason);
    if (!ok) return false;
    await this.cofre.salvarLoginBiometria(c.email, c.password);
    return true;
  }

  async escolherOrganizacao(id: string) {
    const atual = this.estado.sessao;
    if (!atual) return;
    const nova = comOrganizacao(atual, id);
    await this.cofre.gravarSessao(nova);
    this.aoMudarSessao(nova);
    await this.depoisDeEntrar(nova);
  }

  private async depoisDeEntrar(sessao: Sessao) {
    if (!temOrganizacao(sessao)) {
      return this.mudar({ situacao: 'chooseOrganization', sessao, ocupado: false, erro: null });
    }
    const temPin = await this.cofre.temPin();
    this.mudar({ situacao: temPin ? 'unlocked' : 'createPin', sessao, ocupado: false, erro: null });
  }

  /** Devolve null se salvou; ou a mensagem de erro para a tela. */
  async criarPin(pin: string, confirmacao: string, usarBiometria: boolean | null): Promise<string | null> {
    if (!pinValido(pin)) return T.pinInvalid;
    if (pin !== confirmacao) return T.pinMismatch;
    await this.cofre.salvarPin(pin);
    // null: o aparelho não tem biometria (não mexe); true/false: escolha na tela.
    if (usarBiometria === true && !(await this.cofre.temLoginBiometria())) await this.ativarBiometria();
    else if (usarBiometria === false) await this.cofre.apagarLoginBiometria();
    this.ultimoLogin = null;
    this.mudar({ situacao: 'unlocked', erro: null });
    return null;
  }

  async desbloquearComPin(pin: string) {
    const r = await this.cofre.conferirPin(pin);
    if ('bloqueado' in r) return this.encerrar(T.pinLockedOut);
    if (r.ok) return this.mudar({ situacao: 'unlocked', erro: null });
    this.mudar({ erro: T.pinWrong(r.restantes) });
  }

  /** `quieto`: na abertura automática, cancelar não mostra erro. */
  async desbloquearComBiometria(quieto = false) {
    const ok = await this.biometria.confirmar(T.biometricReason);
    if (ok) this.mudar({ situacao: 'unlocked', erro: null });
    else if (!quieto) this.mudar({ erro: T.biometricFailed });
  }

  sair() {
    return this.encerrar(null);
  }

  private async encerrar(mensagem: string | null) {
    this.aoMudarSessao(null);
    this.ultimoLogin = null;
    await this.cofre.apagarEntrada();
    this.mudar({ situacao: 'signedOut', sessao: null, erro: mensagem, ocupado: false });
  }
}
