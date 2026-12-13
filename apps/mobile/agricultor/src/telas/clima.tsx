// Previsão dos próximos 3 dias, com conselho para o campo. A última previsão fica guardada.
import {
  BotaoIcone,
  Cartao,
  cores,
  FaixaStatus,
  fData,
  fHora,
  fLonga,
  Icone,
  LinhaInfo,
  maiuscula,
  NomeIcone,
  relativo,
  Tela,
  tamanhos,
  Texto,
} from '@agrointegra/mobile-comum';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { DemoCity } from '../dados/demo';
import { agora } from '../dados/loja';
import { buscarClima, climaDeExemplo, conselhos, descricaoClima, DiaPrevisao, iconeClima, mm } from '../dados/regras';
import { useApp, useLoja } from '../estado';
import { BotaoOuvir, Topo } from './partes';

export function TelaClima() {
  const loja = useLoja();
  const { aparelho } = useApp();
  const [carregando, setCarregando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const vivo = useRef(true);
  useEffect(() => () => void (vivo.current = false), []);

  const atualizar = useCallback(async () => {
    if (!loja.online()) return;
    setCarregando(true);
    setFalhou(false);
    try {
      const dias = await buscarClima(aparelho.buscar);
      loja.setConfig('weather', { days: dias, updatedAt: agora() });
    } catch {
      if (vivo.current) setFalhou(true);
    }
    if (vivo.current) setCarregando(false);
  }, [loja, aparelho]);

  useEffect(() => {
    void atualizar();
  }, [atualizar]);

  const online = loja.online();
  const guardado = loja.config<{ days: DiaPrevisao[]; updatedAt: string } | null>('weather', null);
  const exemplo = guardado == null;
  const dias = exemplo ? climaDeExemplo() : guardado.days;
  const nomes = dias.map((d) => relativo(d.date));
  const dicas = conselhos(dias, nomes);
  const t = dias[0];

  return (
    <Tela
      cabecalho={
        <Topo
          titulo="Clima"
          acoes={online ? <BotaoIcone icone="refresh" rotulo="Atualizar previsão" onPress={() => void atualizar()} testID="atualizar-clima" /> : null}
        />
      }
    >
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{`${DemoCity.name} · próximos 3 dias`}</Texto>
      {exemplo ? (
        <FaixaStatus
          tipo="info"
          detalhe={`Dados de exemplo: ${online ? (falhou && !carregando ? 'não foi possível buscar a previsão.' : 'buscando a previsão…') : 'conecte à internet para ver a previsão real.'}`}
        />
      ) : (
        <Texto cor={cores.textoSuave}>
          {`Atualizado em ${fData(guardado.updatedAt)} às ${fHora(guardado.updatedAt)}${online ? '' : ' · sem internet, mostrando a última previsão'}`}
        </Texto>
      )}
      <View style={{ height: 12 }} />
      <Cartao>
        <Texto forte cor={cores.textoSuave}>{`${maiuscula(nomes[0])} · ${fLonga(t.date)}`}</Texto>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 }}>
          <Icone nome={iconeClima(t.code) as NomeIcone} tamanho={56} cor={cores.marca} />
          <View>
            <Texto forte tamanho={40}>{`${t.max}°`}</Texto>
            <Texto cor={cores.textoSuave}>{`mínima ${t.min}°`}</Texto>
          </View>
        </View>
        <Texto forte tamanho={tamanhos.textoDestaque} style={{ marginTop: 8 }}>{descricaoClima(t.code)}</Texto>
        <LinhaInfo rotulo="Chuva" valor={`${mm(t.rain)}${t.chance != null ? ` (${t.chance}%)` : ''}`} />
        <LinhaInfo rotulo="Vento" valor={`${t.wind} km/h`} />
      </Cartao>
      <View style={{ height: 12 }} />
      <FaixaStatus tipo="info" detalhe={dicas.join(' ')} />
      <BotaoOuvir texto={dicas.join(' ')} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        {dias.map((d, i) => (
          <Cartao key={d.date} style={{ flex: 1, alignItems: 'center' }}>
            <Texto forte>{maiuscula(nomes[i])}</Texto>
            <Icone nome={iconeClima(d.code) as NomeIcone} tamanho={30} cor={cores.marca} />
            <Texto forte>{`${d.max}° / ${d.min}°`}</Texto>
            <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{mm(d.rain)}</Texto>
          </Cartao>
        ))}
      </View>
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave} style={{ textAlign: 'center', marginTop: 16 }}>Previsão: Open-Meteo.com</Texto>
    </Tela>
  );
}
