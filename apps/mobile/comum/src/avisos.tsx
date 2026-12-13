// Avisos rápidos (faixa escura embaixo), janelas de confirmação e calendário,
// pedidos de qualquer tela por `useAvisos()`.
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { diaIso, iniciaisDaSemana, meses } from './formato';
import { cores, tamanhos } from './tema';
import { textosComuns } from './textos';
import { Botao, BotaoIcone, Texto } from './ui';

export interface Confirmacao {
  titulo: string;
  texto?: string;
  sim: string;
  nao?: string;
  perigo?: boolean;
}

export interface PedidoData {
  titulo?: string;
  inicial: Date;
  min?: Date;
  max?: Date;
}

export interface Avisos {
  mostrar(texto: string): void;
  confirmar(c: Confirmacao): Promise<boolean>;
  escolherData(p: PedidoData): Promise<Date | null>;
}

const Contexto = createContext<Avisos | null>(null);

export function useAvisos(): Avisos {
  const a = useContext(Contexto);
  if (!a) throw new Error('useAvisos fora do ProvedorAvisos');
  return a;
}

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [faixa, setFaixa] = useState<string | null>(null);
  const [janela, setJanela] = useState<(Confirmacao & { responder: (v: boolean) => void }) | null>(null);
  const [data, setData] = useState<(PedidoData & { responder: (v: Date | null) => void }) | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (relogio.current) clearTimeout(relogio.current); }, []);

  const mostrar = useCallback((texto: string) => {
    if (relogio.current) clearTimeout(relogio.current);
    setFaixa(texto);
    relogio.current = setTimeout(() => setFaixa(null), 4000);
  }, []);

  const confirmar = useCallback(
    (c: Confirmacao) => new Promise<boolean>((responder) => setJanela({ ...c, responder })),
    [],
  );

  const escolherData = useCallback(
    (p: PedidoData) => new Promise<Date | null>((responder) => setData({ ...p, responder })),
    [],
  );

  const valor = useMemo(() => ({ mostrar, confirmar, escolherData }), [mostrar, confirmar, escolherData]);

  const fecharJanela = (v: boolean) => {
    janela?.responder(v);
    setJanela(null);
  };
  const fecharData = (v: Date | null) => {
    data?.responder(v);
    setData(null);
  };

  return (
    <Contexto.Provider value={valor}>
      <View style={{ flex: 1 }}>
        {children}
        {faixa ? (
          <View style={est.faixa} accessibilityLiveRegion="polite" testID="aviso">
            <Texto cor="#FFFFFF">{faixa}</Texto>
          </View>
        ) : null}
      </View>
      <Modal visible={!!janela} transparent animationType="fade" onRequestClose={() => fecharJanela(false)}>
        <View style={est.veu}>
          <View style={est.janela} accessibilityViewIsModal>
            <Texto forte tamanho={tamanhos.textoTitulo} accessibilityRole="header">{janela?.titulo}</Texto>
            {janela?.texto ? <Texto style={{ marginTop: 12 }}>{janela.texto}</Texto> : null}
            <View style={est.acoes}>
              <Botao tipo="texto" texto={janela?.nao ?? textosComuns.cancelar} onPress={() => fecharJanela(false)} />
              <Botao
                tipo="texto"
                texto={janela?.sim ?? textosComuns.ok}
                cor={janela?.perigo ? cores.erro : cores.marca}
                onPress={() => fecharJanela(true)}
                testID="confirmar"
              />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={!!data} transparent animationType="fade" onRequestClose={() => fecharData(null)}>
        <View style={est.veu}>
          {data ? <Calendario pedido={data} aoFechar={fecharData} /> : null}
        </View>
      </Modal>
    </Contexto.Provider>
  );
}

const meiaNoite = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Calendário do mês, com setas para os meses vizinhos. Dias fora do limite ficam apagados. */
function Calendario({ pedido, aoFechar }: { pedido: PedidoData; aoFechar: (d: Date | null) => void }) {
  const [escolhido, setEscolhido] = useState(meiaNoite(pedido.inicial));
  const [mes, setMes] = useState(new Date(pedido.inicial.getFullYear(), pedido.inicial.getMonth(), 1));
  const min = pedido.min ? meiaNoite(pedido.min) : null;
  const max = pedido.max ? meiaNoite(pedido.max) : null;
  const primeiroDia = mes.getDay();
  const diasNoMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const casas: (Date | null)[] = [];
  for (let i = 0; i < primeiroDia; i++) casas.push(null);
  for (let d = 1; d <= diasNoMes; d++) casas.push(new Date(mes.getFullYear(), mes.getMonth(), d));
  while (casas.length % 7) casas.push(null);
  const hoje = diaIso();
  return (
    <View style={est.janela} accessibilityViewIsModal>
      {pedido.titulo ? <Texto tamanho={15} cor={cores.textoSuave}>{pedido.titulo}</Texto> : null}
      <View style={est.mes}>
        <BotaoIcone
          icone="chevron-left"
          rotulo={textosComuns.calendarioMesAnterior}
          onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}
        />
        <Texto forte tamanho={tamanhos.textoDestaque}>
          {meses[mes.getMonth()][0].toUpperCase() + meses[mes.getMonth()].slice(1)} de {mes.getFullYear()}
        </Texto>
        <BotaoIcone
          icone="chevron-right"
          rotulo={textosComuns.calendarioProximoMes}
          onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}
        />
      </View>
      <View style={est.semana}>
        {iniciaisDaSemana.map((l, i) => (
          <Texto key={i} tamanho={13} cor={cores.textoSuave} style={est.casaTexto}>{l}</Texto>
        ))}
      </View>
      {Array.from({ length: casas.length / 7 }, (_, s) => (
        <View key={s} style={est.semana}>
          {casas.slice(s * 7, s * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={est.casa} />;
            const fora = (min && d < min) || (max && d > max);
            const ativo = d.getTime() === escolhido.getTime();
            const eHoje = diaIso(d) === hoje;
            return (
              <Pressable
                key={i}
                disabled={!!fora}
                onPress={() => setEscolhido(d)}
                accessibilityRole="button"
                accessibilityLabel={`${d.getDate()} de ${meses[d.getMonth()]}`}
                accessibilityState={{ selected: ativo, disabled: !!fora }}
                style={[est.casa, ativo && { backgroundColor: cores.marca }, eHoje && !ativo && est.hoje]}
              >
                <Texto forte={ativo || eHoje} cor={ativo ? '#FFFFFF' : fora ? cores.linha : cores.texto}>
                  {String(d.getDate())}
                </Texto>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={est.acoes}>
        <Botao tipo="texto" texto={textosComuns.cancelar} onPress={() => aoFechar(null)} />
        <Botao tipo="texto" texto={textosComuns.calendarioEscolher} onPress={() => aoFechar(escolhido)} testID="escolher-data" />
      </View>
    </View>
  );
}

const est = StyleSheet.create({
  faixa: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 84,
    backgroundColor: cores.texto,
    borderRadius: tamanhos.raio,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  veu: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  janela: {
    backgroundColor: cores.superficie,
    borderRadius: tamanhos.raio,
    borderWidth: 1,
    borderColor: cores.linha,
    padding: 20,
  },
  acoes: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  mes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 },
  semana: { flexDirection: 'row' },
  casa: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tamanhos.raio },
  casaTexto: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  hoje: { borderWidth: 1, borderColor: cores.marca },
});
