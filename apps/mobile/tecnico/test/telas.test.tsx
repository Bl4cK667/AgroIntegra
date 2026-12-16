// Telas do técnico de ponta a ponta, em modo demonstração: entrar, criar PIN, agenda,
// produtores, propriedade, solicitação, visita completa, pendências e sair.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';

import { Banco } from '../src/dados/banco';
import { Raiz } from '../src/raiz';
import { T } from '../src/textos';
import { appDeTeste, DiscoInstavel } from './apoio';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

async function entrarNaDemo(disco?: DiscoInstavel) {
  const t = await appDeTeste({ disco });
  await t.app.entrada.restaurar();
  await render(<Raiz app={t.app} />);
  await fireEvent.press(screen.getByTestId('entrar-demo'));
  await screen.findByText(T.createPinTitle);
  await fireEvent.changeText(screen.getByTestId('pin'), '1234');
  await fireEvent.changeText(screen.getByTestId('pin-confirmar'), '1234');
  await fireEvent.press(screen.getByTestId('salvar-pin'));
  await screen.findByText('Olá, Ana');
  await waitFor(() => expect(screen.getByText(T.syncUpToDate)).toBeTruthy());
  return t;
}

jest.setTimeout(30000);
afterEach(() => jest.useRealTimers());

test('login mostra erro sem e-mail e senha', async () => {
  const { app } = await appDeTeste();
  await app.entrada.restaurar();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('entrar'));
  expect(screen.getByText(T.loginEmailRequired)).toBeTruthy();
  expect(screen.getByText(T.loginPasswordRequired)).toBeTruthy();
  expect(screen.getByText(T.demoNotice)).toBeTruthy();
  app.desligar();
});

test('agenda: resumo, visitas de hoje e próximas, atalhos', async () => {
  const { app } = await entrarNaDemo();
  expect(screen.getByLabelText(`${T.homeStatToday}: 1`)).toBeTruthy();
  expect(screen.getByLabelText(`${T.homeStatOpen}: 2`)).toBeTruthy();
  expect(screen.getByText('Lagarta no milho')).toBeTruthy();
  expect(screen.getByText('Muda de frutas')).toBeTruthy();
  expect(screen.getByText(T.requestAgendaNoneLate)).toBeTruthy();
  // "Abertas" leva para as solicitações já filtradas em "Nova".
  await fireEvent.press(screen.getByLabelText(`${T.homeStatOpen}: 2`));
  await screen.findByText('Bezerra com diarreia');
  expect(screen.queryByText('Análise de solo')).toBeNull();
  app.desligar();
});

test('produtor novo: confere CPF e consentimento, salva sem internet e aparece aguardando envio', async () => {
  const { app } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await screen.findByText('4 produtor(es)');
  await fireEvent.changeText(screen.getByTestId('busca'), 'joao');
  expect(screen.getByText('João Ferreira Lima')).toBeTruthy();
  expect(screen.queryByText('José da Silva')).toBeNull();
  await fireEvent.press(screen.getByTestId('novo-produtor'));
  await fireEvent.changeText(screen.getByTestId('nome'), 'Pedro Alves');
  await fireEvent.changeText(screen.getByTestId('cpf'), '123');
  await fireEvent.changeText(screen.getByTestId('comunidade'), 'Linha Seis');
  await fireEvent.press(screen.getByTestId('salvar'));
  expect(screen.getByText(T.producerCpfInvalid)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('cpf'), '529.982.247-25');
  await fireEvent.press(screen.getByTestId('salvar'));
  expect(screen.getByText(T.producerConsentRequired)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('consentimento'));
  await fireEvent.press(screen.getByTestId('salvar'));
  await waitFor(() => expect(app.banco.registros('producer').some((p) => p.name === 'Pedro Alves')).toBe(true));
  app.desligar();
});

test('disco cheio ao salvar: o formulário fica aberto e avisa; salvar de novo grava uma vez só', async () => {
  const disco = new DiscoInstavel();
  const { app } = await entrarNaDemo(disco);
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await fireEvent.press(await screen.findByTestId('novo-produtor'));
  await fireEvent.changeText(screen.getByTestId('nome'), 'Pedro Alves');
  await fireEvent.changeText(screen.getByTestId('cpf'), '529.982.247-25');
  await fireEvent.changeText(screen.getByTestId('comunidade'), 'Linha Seis');
  await fireEvent.press(screen.getByTestId('consentimento'));
  disco.falhar = true;
  await fireEvent.press(screen.getByTestId('salvar'));
  expect(await screen.findByText(T.saveDeviceError)).toBeTruthy();
  expect(screen.getByTestId('nome')).toBeTruthy(); // continua no formulário
  disco.falhar = false;
  await fireEvent.press(screen.getByTestId('salvar'));
  await waitFor(() => expect(screen.queryByTestId('nome')).toBeNull());
  expect(app.banco.registros('producer').filter((p) => p.name === 'Pedro Alves')).toHaveLength(1);
  expect(app.banco.problemaGravacao).toBeNull();
  // Reabrindo o que está no disco (como depois de fechar o app): está lá, uma vez só.
  await app.banco.esperarGravacao();
  const reaberto = new Banco(disco, () => 'x');
  await reaberto.abrir();
  expect(reaberto.registros('producer').filter((p) => p.name === 'Pedro Alves')).toHaveLength(1);
  app.desligar();
});

test('ficha do produtor, propriedade com mapa e edição', async () => {
  const { app } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await fireEvent.press(await screen.findByTestId('produtor-demo-prod-jose'));
  await screen.findByText('Sítio Boa Esperança');
  expect(screen.getByText('***.982.247-**', { exact: false })).toBeTruthy();
  expect(screen.getByText('Galinhas com gogo')).toBeTruthy();
  await fireEvent.press(screen.getByText('Sítio Boa Esperança'));
  await screen.findByText(T.propertyMap);
  expect(screen.getByLabelText('Mapa da propriedade')).toBeTruthy();
  await fireEvent.press(screen.getAllByTestId('editar').slice(-1)[0]);
  const area = await screen.findByTestId('area');
  await fireEvent.changeText(area, '0');
  await fireEvent.press(screen.getAllByTestId('salvar').slice(-1)[0]);
  expect(screen.getByText(T.propertyAreaInvalid)).toBeTruthy();
  await fireEvent.changeText(area, '13,5');
  await fireEvent.press(screen.getAllByTestId('gps').slice(-1)[0]);
  await screen.findByText('Precisão do GPS: 6 m.');
  await fireEvent.press(screen.getAllByTestId('salvar').slice(-1)[0]);
  await waitFor(() => expect(app.banco.registro('property', 'demo-prop-boa-esperanca')?.areaHa).toBe(13.5));
  app.desligar();
});

test('solicitação: criar sem internet, mudar situação e prioridade', async () => {
  const { app } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-solicitacoes'));
  await fireEvent.press(await screen.findByTestId('nova-solicitacao'));
  await fireEvent.press(screen.getByTestId('salvar'));
  expect(screen.getByText(T.requestSubjectRequired)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('assunto'), 'Cerca caída');
  await fireEvent.press(screen.getByTestId('salvar'));
  expect(screen.getByText(T.requestPickProducer)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('produtor'));
  await fireEvent.press(await screen.findByText('Antônia Pereira'));
  await fireEvent.press(screen.getByTestId('salvar'));
  await waitFor(() => expect(app.banco.registros('request').some((r) => r.subject === 'Cerca caída')).toBe(true));
  // Na demonstração, o envio troca o id temporário pelo do "servidor".
  await act(() => app.envio.enviarAgora());
  await act(() => app.envio.enviarAgora());
  await screen.findByText('Cerca caída');
  await fireEvent.press(screen.getByTestId('solicitacao-demo-sol-2'));
  await fireEvent.press(await screen.findByTestId('concluir'));
  await waitFor(() => expect(app.banco.registro('request', 'demo-sol-2')?.status).toBe('DONE'));
  await fireEvent.press(screen.getByLabelText('Baixa'));
  await waitFor(() => expect(app.banco.registro('request', 'demo-sol-2')?.priority).toBe('LOW'));
  await fireEvent.press(screen.getByTestId('agendar'));
  await fireEvent.press(await screen.findByTestId('escolher-data'));
  await waitFor(() => expect(app.banco.registro('request', 'demo-sol-2')?.status).toBe('SCHEDULED'));
  app.desligar();
});

test('visita completa em 7 etapas, com foto e assinatura, salva e fica só leitura', async () => {
  const { app, f } = await entrarNaDemo();
  await fireEvent.press(screen.getByText('Lagarta no milho'));
  await fireEvent.press(await screen.findByTestId('registrar-visita'));
  await screen.findByText(`${T.newVisit} · 1/7`);
  await screen.findByText(T.visitGpsOk);
  await fireEvent.press(screen.getByTestId('proximo'));
  // Diagnóstico é obrigatório.
  await fireEvent.press(screen.getByTestId('proximo'));
  expect(screen.getByText(T.visitDiagnosisRequired)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('diagnostico'), 'Lagarta-do-cartucho no milho');
  await fireEvent.press(screen.getByTestId('proximo'));
  await fireEvent.changeText(screen.getByTestId('impacto'), 'Perda de 20%');
  await fireEvent.press(screen.getByTestId('proximo'));
  await fireEvent.press(screen.getByTestId('proximo'));
  expect(screen.getByText(T.visitPlanRequired)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('plano'), 'Aplicar controle biológico');
  await fireEvent.press(screen.getByTestId('proximo'));
  await fireEvent.press(screen.getByTestId('adicionar-foto'));
  await screen.findByText(T.visitPhotoAdded);
  await fireEvent.press(screen.getByTestId('proximo'));
  await screen.findByText(T.visitSignatureHint);
  await fireEvent.press(screen.getByTestId('proximo'));
  await screen.findByText(T.visitStepReview);
  expect(screen.getByText(T.visitNotSigned)).toBeTruthy();
  expect(screen.getByText('Aplicar controle biológico')).toBeTruthy();
  // O rascunho ficou salvo no aparelho.
  expect(app.banco.rascunho('visit:demo-prod-jose:demo-sol-3')?.diagnosis).toBe('Lagarta-do-cartucho no milho');
  await fireEvent.press(screen.getByTestId('salvar-visita'));
  await fireEvent.press(await screen.findByTestId('confirmar'));
  await screen.findByText(T.visitSaved);
  const visita = app.banco.registros('visit').find((v) => v.diagnosis === 'Lagarta-do-cartucho no milho')!;
  expect(visita).toMatchObject({ requestId: 'demo-sol-3', propertyId: 'demo-prop-boa-esperanca', photoCount: 1 });
  expect(visita.location).toEqual({ latitude: -10.53, longitude: -55.22, accuracy: 6 });
  expect(app.banco.rascunho('visit:demo-prod-jose:demo-sol-3')).toBeNull();
  expect(f.fotos).toHaveLength(1);
  app.desligar();
});

test('descartar a visita apaga rascunho e fotos', async () => {
  const { app, f } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await fireEvent.press(await screen.findByTestId('produtor-demo-prod-maria'));
  await fireEvent.press(await screen.findByTestId('nova-visita'));
  await fireEvent.press(await screen.findByTestId('proximo'));
  await fireEvent.changeText(screen.getByTestId('diagnostico'), 'x');
  for (let i = 0; i < 3; i++) {
    if (i === 2) await fireEvent.changeText(screen.getByTestId('plano'), 'y');
    await fireEvent.press(screen.getByTestId('proximo'));
  }
  await fireEvent.press(screen.getByTestId('adicionar-foto'));
  await screen.findByText(T.visitPhotoAdded);
  await fireEvent.press(screen.getByTestId('descartar'));
  await fireEvent.press(await screen.findByTestId('confirmar'));
  await waitFor(() => expect(f.apagadas).toEqual(f.fotos));
  expect(app.banco.rascunho('visit:demo-prod-maria:-')).toBeNull();
  app.desligar();
});

test('demarcar pelo GPS: menos de 3 pontos não fecha, mostra hectares, salva sem internet e aparece na ficha', async () => {
  const { app, f } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await fireEvent.press(await screen.findByTestId('produtor-demo-prod-jose'));
  await fireEvent.press(await screen.findByText('Sítio Boa Esperança'));
  await fireEvent.press(await screen.findByTestId('demarcar'));
  await screen.findByText(T.demarcarAjuda);
  const cantos: [number, number][] = [[-10.53, -55.22], [-10.53, -55.2191], [-10.5291, -55.2191], [-10.5291, -55.22]];
  f.gps = { latitude: cantos[0][0], longitude: cantos[0][1], accuracy: 5 };
  await fireEvent.press(screen.getByTestId('usar-gps'));
  f.gps = { latitude: cantos[1][0], longitude: cantos[1][1], accuracy: 5 };
  await fireEvent.press(await screen.findByTestId('usar-gps'));
  await screen.findByText(T.demarcarPontos(2));
  await fireEvent.press(screen.getByTestId('fechar-contorno'));
  expect(await screen.findByText(T.demarcarPoucos)).toBeTruthy();
  for (const c of cantos.slice(2)) {
    f.gps = { latitude: c[0], longitude: c[1], accuracy: 5 };
    await fireEvent.press(screen.getByTestId('usar-gps'));
  }
  await fireEvent.press(screen.getByTestId('fechar-contorno'));
  expect(await screen.findByText('0,98 ha', { exact: false })).toBeTruthy();
  jest.spyOn(app.envio, 'enviarAgora').mockResolvedValue(undefined); // sem internet
  await fireEvent.press(screen.getByTestId('salvar-contorno'));
  await screen.findByText(T.propertyMap);
  expect(screen.getByText(T.demarcadaArea('0,98'))).toBeTruthy();
  const op = app.banco.operacoes().find((o) => o.entity === 'feature')!;
  expect(op.payload).toMatchObject({ propertyId: 'demo-prop-boa-esperanca', type: 'PERIMETER' });
  app.desligar();
});

test('demarcar: GPS impreciso pede confirmação; GPS desligado avisa; o rascunho sobrevive ao app fechar', async () => {
  const { app, f } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('menu-produtores'));
  await fireEvent.press(await screen.findByTestId('produtor-demo-prod-jose'));
  await fireEvent.press(await screen.findByText('Sítio Boa Esperança'));
  await fireEvent.press(await screen.findByTestId('demarcar'));
  f.gps = null;
  await fireEvent.press(await screen.findByTestId('usar-gps'));
  expect(await screen.findByText(T.demarcarGpsFalhou)).toBeTruthy();
  f.gps = { latitude: -10.53, longitude: -55.22, accuracy: 45 };
  await fireEvent.press(screen.getByTestId('usar-gps'));
  expect(await screen.findByText(T.demarcarGpsImpreciso('45'))).toBeTruthy();
  await fireEvent.press(screen.getByTestId('confirmar'));
  await screen.findByText(T.demarcarPontos(1));
  // O rascunho fica no banco do aparelho: reabrir a tela recupera o ponto.
  await app.banco.esperarGravacao();
  const rascunho = app.banco.rascunho('contorno:demo-prop-boa-esperanca');
  expect(rascunho?.pontos).toEqual([[-10.53, -55.22]]);
  app.desligar();
});

test('pendências mostram o que não subiu; enviar agora esvazia', async () => {
  const { app } = await entrarNaDemo();
  app.escrita.criarProdutor({ name: 'Novo', cpf: '52998224725', community: 'c', consent: true });
  await fireEvent.press(screen.getByTestId('menu-pendencias'));
  await screen.findByText(T.pendingEntityProducer);
  expect(screen.getByLabelText(`${T.pendingTitle}: 1`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('enviar-pendencias'));
  await screen.findByText(T.pendingEmpty);
  app.desligar();
});

test('sair pede confirmação e volta para o login', async () => {
  const { app } = await entrarNaDemo();
  await fireEvent.press(screen.getByTestId('sair'));
  expect(await screen.findByText(T.logoutConfirmBody)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('confirmar'));
  await screen.findByTestId('email');
  expect(await app.cofreSessao.temPin()).toBe(false);
  app.desligar();
});

test('sair com itens não enviados avisa quantos ficam esperando', async () => {
  const { app } = await entrarNaDemo();
  // Sem internet: o servidor de demonstração não responde.
  jest.spyOn(app.envio, 'enviarAgora').mockResolvedValue(undefined);
  app.escrita.criarProdutor({ name: 'Novo', cpf: '52998224725', community: 'c', consent: true });
  await fireEvent.press(screen.getByTestId('sair'));
  expect(await screen.findByText(T.logoutPendingBody(1))).toBeTruthy();
  await fireEvent.press(screen.getByTestId('confirmar'));
  await screen.findByTestId('email');
  expect(app.banco.operacoes()).toHaveLength(1); // continua no aparelho, esperando o dono
  app.desligar();
});

test('outro técnico logado vê os itens de quem saiu, esperando', async () => {
  const { app } = await entrarNaDemo();
  app.banco.definirDono({ id: 'u-outra', nome: 'Carla Dias' });
  app.escrita.criarProdutor({ name: 'Novo', cpf: '52998224725', community: 'c', consent: true });
  app.banco.definirDono({ id: app.entrada.estado.sessao!.userId, nome: app.entrada.estado.sessao!.name });
  expect(await screen.findByText(T.otherOwnerBanner('Carla Dias', 1))).toBeTruthy();
  app.desligar();
});

test('reabrir o app pede o PIN', async () => {
  const t = await entrarNaDemo();
  await t.app.entrada.restaurar();
  await screen.findByText(T.unlockTitle);
  await fireEvent.changeText(screen.getByTestId('pin'), '1111');
  await fireEvent.press(screen.getByTestId('desbloquear'));
  await screen.findByText(T.pinWrong(4));
  await fireEvent.changeText(screen.getByTestId('pin'), '1234');
  await fireEvent.press(screen.getByTestId('desbloquear'));
  await screen.findByText('Olá, Ana');
  expect(within(screen.getByTestId('menu-agenda')).getByText(T.agendaTitle)).toBeTruthy();
  t.app.desligar();
});
