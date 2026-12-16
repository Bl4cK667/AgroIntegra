// O app montado: escolhe a tela de acesso conforme a entrada e, depois de desbloquear,
// mostra as telas pelo endereço. A Agenda é a inicial.
import { DefRota, Navegacao, ProvedorAvisos } from '@agrointegra/mobile-comum';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { App, ProvedorApp, useEntrada } from './estado';
import { TelaAgenda, TelaPendencias } from './telas/agenda';
import { TelaAbertura, TelaCriarPin, TelaDesbloquear, TelaLogin, TelaOrganizacao } from './telas/entrada';
import { NaoEncontrado, TelaFormProdutor, TelaProdutor, TelaProdutores } from './telas/produtores';
import { TelaDemarcar } from './telas/demarcar';
import { TelaFormPropriedade, TelaPropriedade } from './telas/propriedades';
import { TelaFormSolicitacao, TelaSolicitacao, TelaSolicitacoes } from './telas/solicitacoes';
import { TelaNovaVisita, TelaVisita } from './telas/visitas';

/** Rotas fixas ("/novo", "/nova") vêm antes das rotas com ":id". */
export const ROTAS: DefRota[] = [
  { padrao: '/', tela: () => <TelaAgenda /> },
  { padrao: '/pendencias', tela: () => <TelaPendencias /> },
  { padrao: '/produtores', tela: () => <TelaProdutores /> },
  { padrao: '/produtores/novo', tela: () => <TelaFormProdutor /> },
  { padrao: '/produtores/:id', tela: (e) => <TelaProdutor id={e.params.id} /> },
  { padrao: '/produtores/:id/editar', tela: (e) => <TelaFormProdutor id={e.params.id} /> },
  { padrao: '/propriedades/nova', tela: (e) => <TelaFormPropriedade produtorId={e.busca.producerId} /> },
  { padrao: '/propriedades/:id', tela: (e) => <TelaPropriedade id={e.params.id} /> },
  { padrao: '/propriedades/:id/editar', tela: (e) => <TelaFormPropriedade id={e.params.id} /> },
  { padrao: '/propriedades/:id/demarcar', tela: (e) => <TelaDemarcar id={e.params.id} /> },
  { padrao: '/solicitacoes', tela: (e) => <TelaSolicitacoes filtroInicial={e.busca.status} /> },
  { padrao: '/solicitacoes/nova', tela: (e) => <TelaFormSolicitacao produtorId={e.busca.producerId} /> },
  { padrao: '/solicitacoes/:id', tela: (e) => <TelaSolicitacao id={e.params.id} /> },
  {
    padrao: '/visitas/nova',
    tela: (e) => <TelaNovaVisita produtorId={e.busca.producerId ?? ''} propriedadeId={e.busca.propertyId} solicitacaoId={e.busca.requestId} />,
  },
  { padrao: '/visitas/:id', tela: (e) => <TelaVisita id={e.params.id} /> },
];

/** Fora da Agenda, o "voltar" do Android leva para a Agenda em vez de fechar o app. */
const voltarNaRaiz = (caminho: string, ir: (c: string) => void) => {
  if (caminho === '/') return false;
  ir('/');
  return true;
};

function Conteudo({ inicial }: { inicial: string }) {
  const { situacao } = useEntrada();
  switch (situacao) {
    case 'loading':
      return <TelaAbertura />;
    case 'signedOut':
      return <TelaLogin />;
    case 'chooseOrganization':
      return <TelaOrganizacao />;
    case 'createPin':
      return <TelaCriarPin />;
    case 'locked':
      return <TelaDesbloquear />;
    default:
      return <Navegacao rotas={ROTAS} inicial={inicial} naoEncontrada={<NaoEncontrado />} aoVoltarNaRaiz={voltarNaRaiz} />;
  }
}

export function Raiz({ app, inicial = '/' }: { app: App; inicial?: string }) {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <ProvedorApp app={app}>
        <ProvedorAvisos>
          <Conteudo inicial={inicial} />
        </ProvedorAvisos>
      </ProvedorApp>
    </SafeAreaProvider>
  );
}
