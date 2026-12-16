// Monta as peças do app (banco, envio, entrada) e entrega às telas por ganchos (hooks).
import React, { createContext, ReactNode, useContext, useMemo, useRef, useSyncExternalStore } from 'react';

import type { Config } from './config';
import { Banco, ErroGravacao, ItemFila, Registro } from './dados/banco';
import { RemotoDemo } from './dados/demo';
import { Escrita } from './dados/escrita';
import { CofreSessao, expirou, Sessao, temOrganizacao } from './entrada/sessao';
import { Entrada, entrarNaApi, EstadoEntrada } from './entrada/entrada';
import { ControleEnvio, SituacaoEnvio } from './envio/controle';
import { Motor, RelogioSync } from './envio/motor';
import { Remoto, RemotoHttp } from './envio/remoto';
import type { Plataforma } from './plataforma';
import { T } from './textos';

export interface App {
  cfg: Config;
  plataforma: Plataforma;
  banco: Banco;
  escrita: Escrita;
  entrada: Entrada;
  envio: ControleEnvio;
  cofreSessao: CofreSessao;
  /** Para de ouvir a internet e a entrada (usado nos testes). */
  desligar(): void;
}

export async function montarApp(
  plataforma: Plataforma,
  cfg: Config,
  opcoes: { voltasPin?: number; remoto?: Remoto } = {},
): Promise<App> {
  const disco = await plataforma.abrirDisco(plataforma.cofre);
  const banco = new Banco(disco, () => plataforma.novoId());
  await banco.abrir();
  const relogio = new RelogioSync();
  const escrita = new Escrita(banco, relogio, () => plataforma.novoId());
  let sessao: Sessao | null = null;
  const remoto: Remoto =
    opcoes.remoto ??
    (cfg.demo
      ? new RemotoDemo((e, id) => banco.registro(e, id), () => relogio.agora())
      : new RemotoHttp(cfg.api, () => (sessao ? { token: sessao.accessToken, organizacao: sessao.organizationId } : null), plataforma.buscar));
  const motor = new Motor(
    remoto,
    banco,
    relogio,
    () => sessao != null && temOrganizacao(sessao) && !expirou(sessao),
    (c) => plataforma.fotos.lerDataUrl(c),
  );
  const envio = new ControleEnvio(motor, banco);
  const cofreSessao = new CofreSessao(plataforma.cofre, (n) => plataforma.bytesAleatorios(n), opcoes.voltasPin);
  const entrada = new Entrada(
    cofreSessao,
    plataforma.biometria,
    (email, senha) => entrarNaApi(cfg, email, senha, plataforma.buscar),
    (s) => {
      sessao = s;
      // A fila de cada técnico: só quem salvou envia (dois técnicos podem usar o mesmo celular).
      banco.definirDono(s ? { id: s.userId, nome: s.name } : null);
    },
  );
  // Ao desbloquear, já envia e recebe.
  let anterior = entrada.estado.situacao;
  const pararEntrada = entrada.ouvir(() => {
    const agora = entrada.estado.situacao;
    if (agora === 'unlocked' && anterior !== 'unlocked') void envio.enviarAgora();
    anterior = agora;
  });
  // A internet voltou: tenta enviar.
  const pararInternet = plataforma.aoVoltarInternet(() => {
    if (entrada.estado.situacao === 'unlocked') void envio.enviarAgora();
  });
  return {
    cfg,
    plataforma,
    banco,
    escrita,
    entrada,
    envio,
    cofreSessao,
    desligar() {
      pararEntrada();
      pararInternet();
    },
  };
}

const Contexto = createContext<App | null>(null);

export function ProvedorApp({ app, children }: { app: App; children: ReactNode }) {
  return <Contexto.Provider value={app}>{children}</Contexto.Provider>;
}

export function useApp(): App {
  const a = useContext(Contexto);
  if (!a) throw new Error('useApp fora do ProvedorApp');
  return a;
}

/** Registros de uma entidade ('producer', 'property', 'request', 'visit'), sempre atualizados. */
export function useRegistros(entidade: string): Registro[] {
  const { banco } = useApp();
  const versao = useSyncExternalStore(
    (fn) => banco.ouvir(fn),
    () => banco.versao,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => banco.registros(entidade), [banco, entidade, versao]);
}

/**
 * Salvar de um formulário: escreve uma vez só (mesmo se o técnico tocar Salvar de novo depois
 * de uma falha) e espera o aparelho gravar. Devolve null quando gravou, ou a mensagem de erro.
 * Outros erros (ex.: regra de negócio) sobem para a tela tratar.
 */
export function useGravacao(): (escrever: () => void) => Promise<string | null> {
  const { banco } = useApp();
  const escrito = useRef(false);
  return async (escrever) => {
    if (!escrito.current) {
      escrever();
      escrito.current = true;
    }
    try {
      await banco.esperarGravacao();
      return null;
    } catch (e) {
      if (e instanceof ErroGravacao) return T.saveDeviceError;
      throw e;
    }
  };
}

/** Itens de outros técnicos esperando o dono entrar neste aparelho. */
export function useOutrosDonos(): { id: string; nome: string; quantidade: number }[] {
  const { banco } = useApp();
  const versao = useSyncExternalStore(
    (fn) => banco.ouvir(fn),
    () => banco.versao,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => banco.outrosDonos(), [banco, versao]);
}

/** Problemas de gravação no aparelho, para a faixa de aviso da agenda. */
export function useProblemaBanco(): { gravacao: string | null; danificadas: number } {
  const { banco } = useApp();
  useSyncExternalStore(
    (fn) => banco.ouvir(fn),
    () => banco.versao,
  );
  return { gravacao: banco.problemaGravacao, danificadas: banco.tabelasDanificadas.length };
}

/** Operações aguardando envio (tela de pendências e contador do menu). */
export function useFila(): ItemFila[] {
  const { banco } = useApp();
  const versao = useSyncExternalStore(
    (fn) => banco.ouvir(fn),
    () => banco.versao,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // Só os itens do técnico logado; os de outros aparecem na faixa da agenda (useOutrosDonos).
  return useMemo(() => banco.operacoes().filter((o) => o.dono?.id === banco.donoAtualId()), [banco, versao]);
}

export function useEntrada(): EstadoEntrada {
  const { entrada } = useApp();
  return useSyncExternalStore(
    (fn) => entrada.ouvir(fn),
    () => entrada.estado,
  );
}

export function useEnvio(): SituacaoEnvio {
  const { envio } = useApp();
  return useSyncExternalStore(
    (fn) => envio.ouvir(fn),
    () => envio.situacao,
  );
}

/** Procura um registro pelo id numa lista. */
export const acharPorId = (lista: Registro[], id?: string | null): Registro | null =>
  id == null ? null : lista.find((r) => r.id === id) ?? null;
