// Navegação simples por endereços ("/produtores/123"), como no app antigo:
// `abrir` põe uma tela por cima, `ir` troca tudo (abas do menu), `voltar` tira a de cima.
// As telas de baixo continuam montadas (escondidas), então não perdem o que foi digitado.
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';

export interface Endereco {
  caminho: string;
  params: Record<string, string>;
  busca: Record<string, string>;
}

export interface DefRota {
  /** Ex.: "/produtores/:id". Rotas fixas ("/novo") devem vir antes das com ":id". */
  padrao: string;
  tela: (e: Endereco) => ReactNode;
}

export interface Navegador {
  atual: Endereco;
  /** Quantas telas há na pilha. */
  profundidade: number;
  abrir(caminho: string): void;
  /** Troca a pilha inteira. Caminhos extras ficam por cima, na ordem. */
  ir(caminho: string, ...acima: string[]): void;
  voltar(): void;
}

const Contexto = createContext<Navegador | null>(null);

export function useNavegador(): Navegador {
  const n = useContext(Contexto);
  if (!n) throw new Error('useNavegador fora do Navegacao');
  return n;
}

export function lerBusca(texto: string): Record<string, string> {
  const r: Record<string, string> = {};
  if (!texto) return r;
  for (const par of texto.split('&')) {
    if (!par) continue;
    const [k, v = ''] = par.split('=');
    r[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return r;
}

/** Confere um endereço com um padrão. Devolve os parâmetros ou null. */
export function casar(padrao: string, caminho: string): Record<string, string> | null {
  const a = padrao.split('/').filter(Boolean);
  const b = caminho.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function resolver(rotas: DefRota[], endereco: string): { def: DefRota; e: Endereco } | null {
  const [caminho, busca = ''] = endereco.split('?');
  for (const def of rotas) {
    const params = casar(def.padrao, caminho);
    if (params) return { def, e: { caminho, params, busca: lerBusca(busca) } };
  }
  return null;
}

interface Item {
  chave: number;
  endereco: string;
}

export function Navegacao({
  rotas,
  inicial,
  naoEncontrada,
  aoVoltarNaRaiz,
}: {
  rotas: DefRota[];
  inicial: string;
  naoEncontrada: ReactNode;
  /** Voltar do Android com uma tela só: devolva true se tratou (ex.: aba → Agenda). */
  aoVoltarNaRaiz?: (caminho: string, ir: (c: string) => void) => boolean;
}) {
  const contador = useRef(1);
  const [pilha, setPilha] = useState<Item[]>([{ chave: 0, endereco: inicial }]);

  const abrir = useCallback((endereco: string) => {
    setPilha((p) => [...p, { chave: contador.current++, endereco }]);
  }, []);
  const ir = useCallback((endereco: string, ...acima: string[]) => {
    setPilha([endereco, ...acima].map((e) => ({ chave: contador.current++, endereco: e })));
  }, []);
  const voltar = useCallback(() => {
    setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p));
  }, []);

  const topo = pilha[pilha.length - 1];
  const resolvidas = pilha.map((i) => ({ item: i, r: resolver(rotas, i.endereco) }));
  const atual = resolvidas[resolvidas.length - 1].r?.e ?? { caminho: topo.endereco, params: {}, busca: {} };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pilha.length > 1) {
        voltar();
        return true;
      }
      return aoVoltarNaRaiz ? aoVoltarNaRaiz(atual.caminho, ir) : false;
    });
    return () => sub.remove();
  }, [pilha.length, voltar, ir, aoVoltarNaRaiz, atual.caminho]);

  const valor = useMemo<Navegador>(
    () => ({ atual, profundidade: pilha.length, abrir, ir, voltar }),
    [atual, pilha.length, abrir, ir, voltar],
  );

  return (
    <Contexto.Provider value={valor}>
      {resolvidas.map(({ item, r }, i) => {
        const visivel = i === resolvidas.length - 1;
        return (
          <View
            key={item.chave}
            style={{ flex: 1, display: visivel ? 'flex' : 'none' }}
            importantForAccessibility={visivel ? 'auto' : 'no-hide-descendants'}
          >
            {r ? r.def.tela(r.e) : naoEncontrada}
          </View>
        );
      })}
    </Contexto.Provider>
  );
}
