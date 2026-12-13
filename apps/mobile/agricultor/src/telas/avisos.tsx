// Avisos da secretaria e Agenda (calendário do mês, compromissos do dia e os próximos).
import {
  Botao,
  BotaoIcone,
  Cartao,
  cores,
  diaIso,
  Escolhas,
  fCurta,
  fData,
  fHora,
  fLonga,
  Icone,
  iniciaisDaSemana,
  maiuscula,
  meses,
  Selo,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  Vazio,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { agora, Col, Registro } from '../dados/loja';
import { useLoja } from '../estado';
import { BotaoOuvir, CartaoFaixa, Topo } from './partes';

// ---------- avisos ----------

export function TelaAvisos() {
  const loja = useLoja();
  const [soNaoLidos, setSoNaoLidos] = useState<'todos' | 'nao'>('todos');
  const [aberto, setAberto] = useState<string | null>(null);
  const marcar = (n: Registro, lido: boolean) => loja.atualizar(Col.notifications, n.id, { readAt: lido ? agora() : null });
  const todos = [...loja.todos(Col.notifications)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const naoLidos = todos.filter((n) => n.readAt == null);
  const lista = soNaoLidos === 'nao' ? naoLidos : todos;
  return (
    <Tela
      cabecalho={
        <Topo
          titulo="Avisos"
          acoes={naoLidos.length ? <Botao tipo="texto" texto="Ler todos" onPress={() => naoLidos.forEach((n) => marcar(n, true))} testID="ler-todos" /> : null}
        />
      }
    >
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>
        {naoLidos.length === 0 ? 'Avisos da secretaria · tudo lido' : `Avisos da secretaria · ${naoLidos.length} não lido(s)`}
      </Texto>
      <Escolhas
        valor={soNaoLidos}
        aoEscolher={setSoNaoLidos}
        opcoes={[
          { valor: 'todos', rotulo: 'Todos' },
          { valor: 'nao', rotulo: 'Não lidos' },
        ]}
      />
      <View style={{ height: 12 }} />
      {lista.length === 0 ? <Vazio texto="Nenhum aviso não lido. Você está em dia." /> : null}
      {lista.map((n) => {
        const novo = n.readAt == null;
        const expandido = aberto === n.id;
        return (
          <View key={n.id} style={{ marginBottom: 8 }}>
            <CartaoFaixa cor={novo ? cores.marca : cores.linha} largura={novo ? 4 : 1}>
              <Pressable
                onPress={() => {
                  setAberto(expandido ? null : n.id);
                  if (novo) marcar(n, true);
                }}
                accessibilityRole="button"
                testID={`aviso-${n.title}`}
                style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {novo ? <Selo texto="Novo" cor={cores.marca} /> : null}
                  <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{`${fCurta(n.createdAt)} · ${fHora(n.createdAt)}`}</Texto>
                </View>
                <Texto forte tamanho={tamanhos.textoDestaque} style={{ marginTop: 4 }}>{n.title}</Texto>
                <Texto cor={cores.textoSuave} numberOfLines={expandido ? undefined : 2}>{n.body}</Texto>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 6 }}>
                <BotaoOuvir texto={`${n.title}. ${n.body}`} />
                <Botao tipo="texto" texto={novo ? 'Marcar como lido' : 'Marcar como não lido'} onPress={() => marcar(n, novo)} />
              </View>
            </CartaoFaixa>
          </View>
        );
      })}
    </Tela>
  );
}

// ---------- agenda ----------

export const tiposEvento: Record<string, string> = { visit: 'Visita', meeting: 'Reunião', deadline: 'Prazo' };
export const coresEvento: Record<string, string> = { visit: cores.marca, meeting: cores.textoSuave, deadline: cores.erro };

function CartaoEvento({ e, comData }: { e: Registro; comData?: boolean }) {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const lembrete = e.reminder === true;
  return (
    <View style={{ marginBottom: 8 }}>
      <CartaoFaixa cor={coresEvento[e.type] ?? cores.textoSuave}>
        <View style={{ paddingLeft: 12, paddingRight: 8, paddingTop: 10, paddingBottom: 4 }}>
          <Texto forte tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>
            {`${tiposEvento[e.type] ?? ''} · ${comData ? `${fData(e.date)} · ` : ''}${e.time}`}
          </Texto>
          <Texto forte>{e.title}</Texto>
          {e.place ? <Texto cor={cores.textoSuave}>{e.place}</Texto> : null}
          <View style={{ alignSelf: 'flex-start' }}>
            <Botao
              tipo="texto"
              icone={lembrete ? 'notifications-active' : 'notifications-none'}
              texto={lembrete ? 'Vou lembrar você' : 'Lembrar-me'}
              onPress={() => {
                loja.atualizar(Col.events, e.id, { reminder: !lembrete });
                mostrar(lembrete ? 'Lembrete tirado.' : 'Pronto! Vamos lembrar você no dia anterior, ao abrir o app.');
              }}
            />
          </View>
        </View>
      </CartaoFaixa>
    </View>
  );
}

export function TelaAgenda() {
  const loja = useLoja();
  const agoraData = new Date();
  const [mes, setMes] = useState(new Date(agoraData.getFullYear(), agoraData.getMonth(), 1));
  const [dia, setDia] = useState(diaIso(agoraData));
  const eventos = loja.todos(Col.events);
  const porDia: Record<string, Registro[]> = {};
  for (const e of eventos) (porDia[e.date] ??= []).push(e);
  const doDia = [...(porDia[dia] ?? [])].sort((a, b) => a.time.localeCompare(b.time));
  const hoje = diaIso();
  const proximos = eventos.filter((e) => e.date >= hoje).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const primeiro = mes.getDay();
  const diasNoMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const casas: (number | null)[] = [];
  for (let i = 0; i < primeiro; i++) casas.push(null);
  for (let d = 1; d <= diasNoMes; d++) casas.push(d);
  while (casas.length % 7) casas.push(null);
  const semanas: (number | null)[][] = [];
  for (let i = 0; i < casas.length; i += 7) semanas.push(casas.slice(i, i + 7));

  return (
    <Tela cabecalho={<Topo titulo="Agenda" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Visitas, reuniões e prazos</Texto>
      <Cartao>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <BotaoIcone icone="chevron-left" rotulo="Mês anterior" onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} testID="mes-anterior" />
          <Texto forte tamanho={tamanhos.textoDestaque} style={{ flex: 1, textAlign: 'center' }}>{`${maiuscula(meses[mes.getMonth()])} ${mes.getFullYear()}`}</Texto>
          <BotaoIcone icone="chevron-right" rotulo="Próximo mês" onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} testID="proximo-mes" />
        </View>
        <View style={{ flexDirection: 'row' }}>
          {iniciaisDaSemana.map((w, i) => (
            <Texto key={i} forte cor={cores.textoSuave} style={{ flex: 1, textAlign: 'center' }}>{w}</Texto>
          ))}
        </View>
        {semanas.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row' }}>
            {s.map((d, j) => {
              if (d == null) return <View key={j} style={{ flex: 1, aspectRatio: 0.95 }} />;
              const chave = diaIso(new Date(mes.getFullYear(), mes.getMonth(), d));
              const evs = porDia[chave] ?? [];
              const sel = chave === dia;
              const eHoje = chave === hoje;
              return (
                <Pressable
                  key={j}
                  onPress={() => setDia(chave)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`${d} de ${meses[mes.getMonth()]}${evs.length ? `, ${evs.length} compromisso(s)` : ''}`}
                  style={{
                    flex: 1,
                    aspectRatio: 0.95,
                    margin: 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: tamanhos.raio,
                    backgroundColor: sel ? cores.marca : eHoje ? cores.superficie2 : undefined,
                    borderWidth: eHoje && !sel ? 1 : 0,
                    borderColor: cores.marca,
                  }}
                >
                  <Texto forte cor={sel ? '#FFFFFF' : cores.texto}>{String(d)}</Texto>
                  <View style={{ flexDirection: 'row', height: 10, alignItems: 'center' }}>
                    {evs.slice(0, 3).map((e) => (
                      <View key={e.id} style={{ width: 6, height: 6, borderRadius: 3, marginHorizontal: 1, backgroundColor: sel ? '#FFFFFF' : coresEvento[e.type] ?? cores.textoSuave }} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
          {Object.entries(tiposEvento).map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icone nome="circle" tamanho={10} cor={coresEvento[k]} />
              <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{v}</Texto>
            </View>
          ))}
        </View>
      </Cartao>
      <TituloSecao>{fLonga(dia)}</TituloSecao>
      {doDia.length === 0 ? <Vazio texto="Nenhum compromisso neste dia." /> : doDia.map((e) => <CartaoEvento key={e.id} e={e} />)}
      <TituloSecao>Próximos compromissos</TituloSecao>
      {proximos.map((e) => (
        <CartaoEvento key={e.id} e={e} comData />
      ))}
    </Tela>
  );
}
