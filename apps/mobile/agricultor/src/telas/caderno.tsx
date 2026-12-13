// Caderno do produtor: gastos e vendas, animais e lavoura. Fica só no celular.
import {
  Botao,
  BotaoIcone,
  Campo,
  Cartao,
  cores,
  diaIso,
  dinheiro,
  Divisor,
  Escolhas,
  fData,
  LinhaLista,
  lerNumero,
  maiuscula,
  meses,
  mesesCurtos,
  PainelLista,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  Vazio,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { View } from 'react-native';

import { DemoProducer } from '../dados/demo';
import { Col } from '../dados/loja';
import { contarAnimais, doMes, ResumoMes, resumoDoMes, ultimosMeses } from '../dados/regras';
import { useApp, useLoja } from '../estado';
import { BotoesFoto, CampoData, ChaveValor, GradeFotos, Janela, Miniatura, Rotulo } from './partes';
import { Topo } from './partes';

export const categoriasEntrada = ['Venda de leite', 'Venda de queijo', 'Venda de mandioca', 'Venda de animais', 'Venda na feira', 'Outra entrada'];
export const categoriasSaida = ['Ração e sal mineral', 'Sementes e adubo', 'Remédio para animais', 'Combustível', 'Energia elétrica', 'Mão de obra', 'Outro gasto'];
export const tiposAnimal: { valor: string; rotulo: string }[] = [
  { valor: 'birth', rotulo: 'Nascimento' },
  { valor: 'sale', rotulo: 'Venda' },
  { valor: 'death', rotulo: 'Morte' },
  { valor: 'vaccine', rotulo: 'Vacina' },
];
export const atividadesLavoura = ['Plantio', 'Adubação', 'Controle de praga', 'Capina', 'Irrigação', 'Colheita', 'Outro'];

/** Gráfico simples de entradas (verde) e saídas (vermelho) dos últimos 3 meses. */
function Grafico({ ms }: { ms: ResumoMes[] }) {
  const max = Math.max(1, ...ms.flatMap((m) => [m.entrou, m.saiu]));
  const barra = (v: number, cor: string) => <View style={{ width: 22, height: 4 + (100 * v) / max, backgroundColor: cor }} />;
  return (
    <View accessible accessibilityLabel={ms.map((m) => `${mesesCurtos[m.mes - 1]}: entrou ${dinheiro(m.entrou)}, saiu ${dinheiro(m.saiu)}`).join('; ')}>
      <View style={{ height: 112, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end' }}>
        {ms.map((m) => (
          <View key={`${m.ano}-${m.mes}`} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
            {barra(m.entrou, cores.sucesso)}
            {barra(m.saiu, cores.erro)}
          </View>
        ))}
      </View>
      <Divisor />
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 4 }}>
        {ms.map((m) => (
          <Texto key={`${m.ano}-${m.mes}`} forte cor={cores.textoSuave}>{mesesCurtos[m.mes - 1]}</Texto>
        ))}
      </View>
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave} style={{ textAlign: 'center', marginTop: 4 }}>
        Verde: entradas · Vermelho: saídas
      </Texto>
    </View>
  );
}

function Dinheiro() {
  const loja = useLoja();
  const { aparelho } = useApp();
  const { mostrar } = useAvisos();
  const hoje = new Date();
  const [ref, setRef] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [novo, setNovo] = useState<'income' | 'expense' | null>(null);
  const [valor, setValor] = useState('');
  const [data, setData] = useState(diaIso());
  const [categoria, setCategoria] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const lancs = loja.todos(Col.financeEntries);
  const r = resumoDoMes(lancs, ref.getFullYear(), ref.getMonth() + 1);
  const doMesAtual = doMes(lancs, ref.getFullYear(), ref.getMonth() + 1).sort((a, b) => b.date.localeCompare(a.date));
  const nomeMes = `${maiuscula(meses[ref.getMonth()])} ${ref.getFullYear()}`;
  const v = lerNumero(valor);

  const abrirNovo = (t: 'income' | 'expense') => {
    setValor('');
    setData(diaIso());
    setCategoria(null);
    setNota('');
    setNovo(t);
  };

  const compartilhar = () =>
    void aparelho.compartilharTexto(
      'Resumo do caderno',
      [
        `Caderno do produtor – ${DemoProducer.name}`,
        nomeMes,
        `Entradas: ${dinheiro(r.entrou)}`,
        `Saídas: ${dinheiro(r.saiu)}`,
        `Saldo do mês: ${dinheiro(r.saldo)}`,
        '',
        ...doMesAtual.map((e) => `${fData(e.date)} ${e.type === 'income' ? '+' : '-'}${dinheiro(Number(e.amount))} ${e.category}`),
        '',
        'Feito no app AgroIntegra',
      ].join('\n'),
    );

  return (
    <View>
      <Cartao>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <BotaoIcone icone="chevron-left" rotulo="Mês anterior" onPress={() => setRef(new Date(ref.getFullYear(), ref.getMonth() - 1, 1))} testID="mes-anterior" />
          <Texto forte style={{ flex: 1, textAlign: 'center' }}>{nomeMes}</Texto>
          <BotaoIcone icone="chevron-right" rotulo="Próximo mês" onPress={() => setRef(new Date(ref.getFullYear(), ref.getMonth() + 1, 1))} testID="proximo-mes" />
        </View>
        <Texto cor={cores.textoSuave} style={{ textAlign: 'center' }}>Saldo do mês</Texto>
        <Texto forte tamanho={28} cor={r.saldo >= 0 ? cores.sucesso : cores.erro} style={{ textAlign: 'center' }} testID="saldo">
          {dinheiro(r.saldo)}
        </Texto>
        <View style={{ flexDirection: 'row', gap: 16, marginVertical: 8 }}>
          <View style={{ flex: 1 }}>
            <ChaveValor rotulo="Entrou" valor={dinheiro(r.entrou)} />
          </View>
          <View style={{ flex: 1 }}>
            <ChaveValor rotulo="Saiu" valor={dinheiro(r.saiu)} />
          </View>
        </View>
        <Grafico ms={ultimosMeses(lancs, 3, ref)} />
      </Cartao>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Botao texto="+ Entrada" onPress={() => abrirNovo('income')} style={{ flex: 1 }} testID="nova-entrada" />
        <Botao tipo="contorno" texto="+ Saída" onPress={() => abrirNovo('expense')} style={{ flex: 1 }} testID="nova-saida" />
      </View>
      <TituloSecao>Lançamentos do mês</TituloSecao>
      {doMesAtual.length === 0 ? (
        <Vazio texto="Nada lançado neste mês." />
      ) : (
        <PainelLista>
          {doMesAtual.map((e) => (
            <LinhaLista
              key={e.id}
              titulo={e.category}
              subtitulo={`${fData(e.date)}${e.note ? ` · ${e.note}` : ''}`}
              direita={
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Texto forte cor={e.type === 'income' ? cores.sucesso : cores.erro}>
                    {`${e.type === 'income' ? '+' : '−'}${dinheiro(Number(e.amount))}`}
                  </Texto>
                  <BotaoIcone
                    icone="delete-outline"
                    rotulo={`Apagar ${e.category}`}
                    onPress={() => {
                      loja.apagar(Col.financeEntries, e.id);
                      mostrar('Lançamento apagado.');
                    }}
                  />
                </View>
              }
            />
          ))}
        </PainelLista>
      )}
      <Botao tipo="contorno" texto="Compartilhar resumo" style={{ marginTop: 12 }} onPress={compartilhar} testID="compartilhar-dinheiro" />

      <Janela visivel={novo != null} titulo={novo === 'income' ? 'Nova entrada (venda)' : 'Nova saída (gasto)'} aoFechar={() => setNovo(null)}>
        <Campo rotulo="Valor (R$)" valor={valor} aoMudar={setValor} dica="0,00" teclado="decimal-pad" testID="valor" />
        <View style={{ height: 12 }} />
        <CampoData valor={data} aoMudar={setData} />
        <Rotulo texto="Categoria" />
        <Escolhas
          valor={categoria}
          aoEscolher={setCategoria}
          opcoes={(novo === 'income' ? categoriasEntrada : categoriasSaida).map((c) => ({ valor: c as string | null, rotulo: c }))}
        />
        <View style={{ height: 12 }} />
        <Campo rotulo="Observação" valor={nota} aoMudar={setNota} testID="observacao" />
        <Botao
          texto="Salvar"
          style={{ marginTop: 16 }}
          desativado={v == null || v <= 0 || categoria == null}
          testID="salvar-lancamento"
          onPress={() => {
            loja.criar(Col.financeEntries, { type: novo, amount: v, date: data, category: categoria, note: nota.trim() });
            setNovo(null);
            mostrar('Lançado no caderno.');
          }}
        />
      </Janela>
    </View>
  );
}

function Animais() {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const [aberto, setAberto] = useState(false);
  const [especie, setEspecie] = useState('Bovinos');
  const [tipo, setTipo] = useState('birth');
  const [qtd, setQtd] = useState(1);
  const [data, setData] = useState(diaIso());
  const [nota, setNota] = useState('');
  const base: Record<string, number> = {};
  for (const a of loja.todos(Col.animals)) base[a.species] = Math.trunc(Number(a.initialCount));
  const eventos = loja.todos(Col.animalEvents);
  const total = contarAnimais(base, eventos);
  const especies = Object.keys(total);
  const lista = [...eventos].sort((a, b) => b.date.localeCompare(a.date));
  const rotuloTipo = (t: string) => tiposAnimal.find((x) => x.valor === t)?.rotulo ?? t;
  const lancar = (sp: string) => {
    setEspecie(sp);
    setTipo('birth');
    setQtd(1);
    setData(diaIso());
    setNota('');
    setAberto(true);
  };
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {Object.entries(total).map(([sp, n]) => (
          <Cartao key={sp} onPress={() => lancar(sp)} style={{ width: '48.5%' }} rotuloAcessivel={`${sp}: ${n}`} testID={`animal-${sp}`}>
            <Texto forte tamanho={26} cor={cores.marca}>{String(n)}</Texto>
            <Texto forte cor={cores.textoSuave}>{sp}</Texto>
          </Cartao>
        ))}
      </View>
      <Botao texto="Lançar nascimento, venda, morte ou vacina" style={{ marginTop: 12 }} onPress={() => lancar(especies[0] ?? 'Bovinos')} testID="lancar-animais" />
      <TituloSecao>Últimos lançamentos</TituloSecao>
      {lista.length === 0 ? (
        <Vazio texto="Nada lançado ainda." />
      ) : (
        <PainelLista>
          {lista.map((m) => (
            <LinhaLista
              key={m.id}
              titulo={`${rotuloTipo(m.type)}: ${m.quantity} ${String(m.species).toLowerCase()}`}
              subtitulo={`${fData(m.date)}${m.note ? ` · ${m.note}` : ''}`}
              direita={<BotaoIcone icone="delete-outline" rotulo="Apagar lançamento" onPress={() => loja.apagar(Col.animalEvents, m.id)} />}
            />
          ))}
        </PainelLista>
      )}
      <Janela visivel={aberto} titulo="Lançar animais" aoFechar={() => setAberto(false)}>
        <Rotulo texto="Animal" />
        <Escolhas valor={especie} aoEscolher={setEspecie} opcoes={(especies.length ? especies : ['Bovinos']).map((s) => ({ valor: s, rotulo: s }))} />
        <Rotulo texto="O que aconteceu?" />
        <Escolhas valor={tipo} aoEscolher={setTipo} opcoes={tiposAnimal} />
        <Rotulo texto="Quantos?" />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <BotaoIcone icone="remove" rotulo="Menos um" onPress={() => setQtd(Math.max(1, qtd - 1))} testID="menos-um" />
          <Texto forte tamanho={24} style={{ flex: 1, textAlign: 'center' }} testID="quantidade">{String(qtd)}</Texto>
          <BotaoIcone icone="add" rotulo="Mais um" onPress={() => setQtd(qtd + 1)} testID="mais-um" />
        </View>
        <View style={{ height: 12 }} />
        <CampoData valor={data} aoMudar={setData} />
        <View style={{ height: 12 }} />
        <Campo rotulo="Observação" valor={nota} aoMudar={setNota} dica={tipo === 'vaccine' ? 'Ex.: aftosa' : undefined} testID="observacao-animal" />
        <Botao
          texto="Salvar"
          style={{ marginTop: 16 }}
          testID="salvar-animal"
          onPress={() => {
            loja.criar(Col.animalEvents, { species: especie, type: tipo, quantity: qtd, date: data, note: nota.trim() });
            setAberto(false);
            mostrar('Lançado.');
          }}
        />
      </Janela>
    </View>
  );
}

function Lavoura() {
  const loja = useLoja();
  const { aparelho } = useApp();
  const { mostrar } = useAvisos();
  const [aberto, setAberto] = useState(false);
  const [data, setData] = useState(diaIso());
  const [area, setArea] = useState('');
  const [atividade, setAtividade] = useState('Plantio');
  const [nota, setNota] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const notas = [...loja.todos(Col.cropNotes)].sort((a, b) => b.date.localeCompare(a.date));
  const compartilhar = () =>
    void aparelho.compartilharTexto(
      'Anotações da lavoura',
      [
        `Anotações da lavoura – ${DemoProducer.name}`,
        '',
        ...notas.slice(0, 15).map((n) => `${fData(n.date)} · ${n.area} · ${n.activity}${n.note ? `: ${n.note}` : ''}`),
        '',
        'Feito no app AgroIntegra',
      ].join('\n'),
    );
  return (
    <View>
      <Botao
        texto="Nova anotação"
        testID="nova-anotacao"
        onPress={() => {
          setData(diaIso());
          setArea('');
          setAtividade('Plantio');
          setNota('');
          setFoto(null);
          setAberto(true);
        }}
      />
      <View style={{ height: 12 }} />
      {notas.length === 0 ? <Vazio texto="Nenhuma anotação." /> : null}
      {notas.map((n) => (
        <Cartao key={n.id} style={{ marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            {n.photo ? <Miniatura caminho={n.photo} /> : null}
            <View style={{ flex: 1 }}>
              <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{`${fData(n.date)} · ${n.area}`}</Texto>
              <Texto forte>{n.activity}</Texto>
              {n.note ? <Texto>{n.note}</Texto> : null}
            </View>
            <BotaoIcone icone="delete-outline" rotulo="Apagar anotação" onPress={() => loja.apagar(Col.cropNotes, n.id)} />
          </View>
        </Cartao>
      ))}
      <Botao tipo="contorno" texto="Compartilhar resumo" style={{ marginTop: 4 }} onPress={compartilhar} />
      <Janela visivel={aberto} titulo="Nova anotação" aoFechar={() => setAberto(false)}>
        <CampoData valor={data} aoMudar={setData} />
        <View style={{ height: 12 }} />
        <Campo rotulo="Talhão ou área" valor={area} aoMudar={setArea} dica="Ex.: Roça de milho (fundos)" testID="area" />
        <Rotulo texto="O que foi feito" />
        <Escolhas valor={atividade} aoEscolher={setAtividade} opcoes={atividadesLavoura.map((a) => ({ valor: a, rotulo: a }))} />
        <View style={{ height: 12 }} />
        <Campo rotulo="Observação" valor={nota} aoMudar={setNota} linhas={2} testID="observacao-lavoura" />
        <Rotulo texto="Foto (opcional)" />
        {foto ? <GradeFotos caminhos={[foto]} aoTirar={() => setFoto(null)} /> : <BotoesFoto aoEscolher={setFoto} />}
        <Botao
          texto="Salvar"
          style={{ marginTop: 16 }}
          desativado={!area.trim()}
          testID="salvar-anotacao"
          onPress={() => {
            loja.criar(Col.cropNotes, { date: data, area: area.trim(), activity: atividade, note: nota.trim(), photo: foto });
            setAberto(false);
            mostrar('Anotação salva.');
          }}
        />
      </Janela>
    </View>
  );
}

export function TelaCaderno() {
  const [aba, setAba] = useState<'dinheiro' | 'animais' | 'lavoura'>('dinheiro');
  return (
    <Tela cabecalho={<Topo titulo="Caderno do produtor" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Tudo fica salvo no seu celular</Texto>
      <Escolhas
        valor={aba}
        aoEscolher={setAba}
        opcoes={[
          { valor: 'dinheiro', rotulo: 'Gastos e vendas' },
          { valor: 'animais', rotulo: 'Meus animais' },
          { valor: 'lavoura', rotulo: 'Lavoura' },
        ]}
      />
      <View style={{ height: 12 }} />
      {aba === 'dinheiro' ? <Dinheiro /> : aba === 'animais' ? <Animais /> : <Lavoura />}
    </Tela>
  );
}
