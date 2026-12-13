// Peças do app do agricultor entregues às telas: dados (loja), sessão, aparelho e envio.
import { EscalaLetra } from '@agrointegra/mobile-comum';
import React, { createContext, ReactNode, useContext, useEffect, useSyncExternalStore } from 'react';

import { API_URL, Aparelho } from './aparelho';
import { Arquivo, Loja, SessaoApp } from './dados/loja';
import { ApiProdutor, apiDemo, apiHttp, enviarPendentes, prepararLoja } from './dados/regras';

export interface AppAgricultor {
  loja: Loja;
  sessao: SessaoApp;
  aparelho: Aparelho;
  api: ApiProdutor;
  /** Envia o que ficou guardado. Devolve quantos itens foram. */
  enviar(): Promise<number>;
}

export async function montarApp(aparelho: Aparelho, arquivo: Arquivo | null, api?: ApiProdutor): Promise<AppAgricultor> {
  const loja = new Loja(arquivo, () => aparelho.novoId());
  await loja.carregar();
  prepararLoja(loja);
  const a = api ?? (API_URL ? apiHttp(API_URL, () => null, aparelho.buscar) : apiDemo);
  return {
    loja,
    sessao: new SessaoApp(),
    aparelho,
    api: a,
    enviar: () => enviarPendentes(loja, a).catch(() => 0),
  };
}

/** Tamanho da letra escolhido em Mais > Configurações. */
export const escalas: Record<string, number> = { normal: 1, grande: 1.12, muito: 1.25 };

const Ctx = createContext<AppAgricultor | null>(null);

export function ProvedorApp({ app, children }: { app: AppAgricultor; children: ReactNode }) {
  const v = useSyncExternalStore(app.loja.ouvir, () => app.loja.versao);
  void v;
  return (
    <Ctx.Provider value={app}>
      <EscalaLetra.Provider value={escalas[app.loja.config('fontSize', 'normal')] ?? 1}>{children}</EscalaLetra.Provider>
    </Ctx.Provider>
  );
}

export function useApp(): AppAgricultor {
  const a = useContext(Ctx);
  if (!a) throw new Error('useApp fora do ProvedorApp');
  return a;
}

/** Os dados; a tela redesenha quando algo muda. */
export function useLoja(): Loja {
  const { loja } = useApp();
  useSyncExternalStore(loja.ouvir, () => loja.versao);
  return loja;
}

export function useSessao(): SessaoApp {
  const { sessao } = useApp();
  useSyncExternalStore(sessao.ouvir, () => sessao.versao);
  return sessao;
}

/** Acompanha a internet: guarda o estado e envia quando ela volta. */
export function useRede(aoVoltar: (n: number) => void) {
  const app = useApp();
  useEffect(() => {
    let vivo = true;
    void app.aparelho.temRede().then((v) => {
      if (!vivo) return;
      app.loja.setRede(v);
      void app.enviar();
    });
    const parar = app.aparelho.aoMudarRede((ligada) => {
      const voltou = ligada && !app.loja.temRede;
      app.loja.setRede(ligada);
      if (voltou) void app.enviar().then((n) => n > 0 && aoVoltar(n));
    });
    return () => {
      vivo = false;
      parar();
    };
  }, [app, aoVoltar]);
}

export const textoItensEnviados = (n: number) => `Internet voltou: ${n} ${n === 1 ? 'item enviado' : 'itens enviados'}.`;
