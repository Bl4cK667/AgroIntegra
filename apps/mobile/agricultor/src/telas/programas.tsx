// Programas da prefeitura (inscrição e documentos exigidos) e "Meus documentos".
import {
  Botao,
  Cartao,
  Campo,
  cores,
  corInscricao,
  Escolhas,
  FaixaStatus,
  fData,
  Icone,
  LinhaLista,
  PainelLista,
  rotuloInscricao,
  Selo,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  useNavegador,
  Vazio,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Col, Registro } from '../dados/loja';
import { docsExigidos, enviarDocPrograma, inscrever, inscricaoDe } from '../dados/regras';
import { useLoja } from '../estado';
import { BotaoOuvir, BotoesFoto, Janela, Miniatura, Rotulo, seloAguardando, Topo } from './partes';

export const seloPrograma = (p: Registro) =>
  seloAguardando(p) ?? <Selo texto={rotuloInscricao(inscricaoDe(p))} cor={corInscricao(inscricaoDe(p))} />;

export function TelaProgramas() {
  const loja = useLoja();
  const { abrir } = useNavegador();
  return (
    <Tela cabecalho={<Topo titulo="Programas" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Programas e benefícios da prefeitura para o produtor</Texto>
      <PainelLista>
        {loja.todos(Col.programs).map((p) => {
          const faltam = docsExigidos(p).filter((d) => d.sent !== true).length;
          return (
            <LinhaLista
              key={p.id}
              titulo={p.name}
              subtitulo={faltam > 0 ? `${faltam} documento(s) faltando` : null}
              direita={seloPrograma(p)}
              onPress={() => abrir(`/programas/${p.id}`)}
              testID={`programa-${p.name}`}
            />
          );
        })}
      </PainelLista>
      <Botao tipo="contorno" texto="Meus documentos" style={{ marginTop: 16 }} onPress={() => abrir('/documentos')} testID="meus-documentos" />
    </Tela>
  );
}

export function TelaPrograma({ id }: { id: string }) {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const [doc, setDoc] = useState<string | null>(null);
  const p = loja.porId(Col.programs, id);
  if (!p) {
    return (
      <Tela cabecalho={<Topo titulo="Programa" />}>
        <Vazio texto="Programa não encontrado." />
      </Tela>
    );
  }
  const docs = docsExigidos(p);
  const faltando = docs.filter((d) => d.sent !== true);
  return (
    <Tela cabecalho={<Topo titulo="Programa" />}>
      <Texto forte tamanho={tamanhos.textoTitulo}>{p.name}</Texto>
      <View style={{ marginTop: 8, marginBottom: 8 }}>{seloPrograma(p)}</View>
      <Texto>{p.description}</Texto>
      <BotaoOuvir texto={`${p.name}. ${p.description} Quem pode: ${p.eligibility}`} />
      <TituloSecao>Quem pode participar</TituloSecao>
      <Cartao>
        <Texto>{p.eligibility}</Texto>
      </Cartao>
      <TituloSecao>Documentos exigidos</TituloSecao>
      <PainelLista>
        {docs.map((d) => (
          <LinhaLista
            key={d.name}
            titulo={d.name}
            subtitulo={d.sent === true ? 'Enviado' : 'Falta enviar'}
            direita={
              d.sent === true ? (
                <Icone nome="check-circle" cor={cores.sucesso} />
              ) : (
                <Botao tipo="texto" texto="Enviar" onPress={() => setDoc(d.name)} rotuloAcessivel={`Enviar ${d.name}`} />
              )
            }
          />
        ))}
      </PainelLista>
      {inscricaoDe(p) == null ? (
        <Botao
          texto="Quero participar"
          style={{ marginTop: 16 }}
          testID="quero-participar"
          onPress={() => {
            inscrever(loja, p);
            mostrar(faltando.length ? 'Inscrição feita! Agora envie os documentos que faltam.' : 'Inscrição enviada para análise.');
          }}
        />
      ) : null}
      {faltando.length ? (
        <Botao tipo="contorno" texto="Enviar documento" style={{ marginTop: 12 }} onPress={() => setDoc(faltando[0].name)} testID="enviar-documento" />
      ) : null}
      <Janela visivel={doc != null} titulo="Enviar documento" aoFechar={() => setDoc(null)}>
        <Texto forte>{doc ?? ''}</Texto>
        <Texto cor={cores.textoSuave} style={{ marginTop: 4, marginBottom: 12 }}>
          Coloque o documento numa mesa, com boa luz, e fotografe a folha inteira.
        </Texto>
        <BotoesFoto
          textoCamera="Fotografar"
          aoEscolher={(foto) => {
            if (doc) enviarDocPrograma(loja, p, doc, foto);
            setDoc(null);
            mostrar('Documento guardado e enviado.');
          }}
        />
      </Janela>
    </Tela>
  );
}

export const categoriasDoc: [string, string][] = [
  ['Pessoal', 'Documento pessoal'],
  ['Terreno', 'Documentos do terreno'],
  ['Programas', 'Inscrição em programas'],
];
export const rotuloDoc = (s: string) => (s === 'APPROVED' ? 'Aprovado' : s === 'REDO' ? 'Precisa refazer' : 'Enviado');
export const corDoc = (s: string) => (s === 'APPROVED' ? cores.sucesso : s === 'REDO' ? cores.erro : cores.marca);

export function TelaDocumentos() {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const [vendo, setVendo] = useState<Registro | null>(null);
  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('Pessoal');
  const docs = [...loja.todos(Col.documents)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Tela cabecalho={<Topo titulo="Meus documentos" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>O que você já enviou para a secretaria</Texto>
      {docs.length === 0 ? <Vazio texto="Nenhum documento ainda." /> : null}
      {categoriasDoc
        .filter(([k]) => docs.some((d) => d.category === k))
        .map(([k, titulo]) => (
          <View key={k}>
            <TituloSecao>{titulo}</TituloSecao>
            <PainelLista>
              {docs
                .filter((d) => d.category === k)
                .map((d) => (
                  <LinhaLista
                    key={d.id}
                    titulo={d.name}
                    subtitulo={d.status === 'REDO' ? `Motivo: ${d.reason}` : `Enviado em ${fData(d.createdAt)}`}
                    direita={seloAguardando(d) ?? <Selo texto={rotuloDoc(d.status)} cor={corDoc(d.status)} />}
                    onPress={() => setVendo(d)}
                    testID={`documento-${d.name}`}
                  />
                ))}
            </PainelLista>
          </View>
        ))}
      <Botao texto="Fotografar e guardar documento" style={{ marginTop: 16 }} onPress={() => setNovo(true)} testID="novo-documento" />

      <Janela visivel={vendo != null} titulo={vendo?.name ?? ''} aoFechar={() => setVendo(null)}>
        {vendo?.photo ? (
          <Miniatura caminho={vendo.photo} tamanho={280} />
        ) : (
          <Texto cor={cores.textoSuave}>Documento de exemplo, sem foto.</Texto>
        )}
        {vendo?.status === 'REDO' ? (
          <View style={{ marginTop: 12, gap: 12 }}>
            <FaixaStatus tipo="error" detalhe={`Motivo: ${vendo.reason}`} />
            <BotoesFoto
              textoCamera="Fotografar de novo"
              aoEscolher={(foto) => {
                loja.atualizar(Col.documents, vendo.id, { photo: foto, status: 'SENT', reason: '' });
                setVendo(null);
                mostrar('Documento reenviado.');
              }}
            />
          </View>
        ) : null}
      </Janela>

      <Janela visivel={novo} titulo="Novo documento" aoFechar={() => setNovo(false)}>
        <Campo rotulo="Que documento é?" valor={nome} aoMudar={setNome} dica="Ex.: CAF, conta de luz, escritura" testID="nome-documento" />
        <Rotulo texto="Tipo" />
        <Escolhas valor={categoria} aoEscolher={setCategoria} opcoes={categoriasDoc.map(([k]) => ({ valor: k, rotulo: k }))} />
        <View style={{ height: 16 }} />
        <BotoesFoto
          textoCamera="Fotografar"
          ativo={nome.trim() !== ''}
          aoEscolher={(foto) => {
            loja.criar(Col.documents, { name: nome.trim(), category: categoria, status: 'SENT', reason: '', photo: foto });
            setNovo(false);
            setNome('');
            mostrar('Documento guardado.');
          }}
        />
        {nome.trim() === '' ? <Texto cor={cores.textoSuave} style={{ marginTop: 8 }}>Escreva o nome do documento primeiro.</Texto> : null}
      </Janela>
    </Tela>
  );
}
