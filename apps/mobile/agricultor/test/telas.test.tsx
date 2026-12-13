// Telas do agricultor de ponta a ponta, em modo demonstração.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { Col } from '../src/dados/loja';
import { Raiz } from '../src/raiz';
import { appDeTeste, appPronto } from './apoio';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.setTimeout(30000);

test('primeira entrada: telefone, código, cadastro, digital, privacidade e primeiros passos', async () => {
  const { app, f } = await appDeTeste();
  f.biometria = 'fingerprint';
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('receber-codigo'));
  expect(screen.getByText('Digite o telefone com DDD. Exemplo: (66) 99876-5432')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('telefone'), '66998765432');
  expect(screen.getByTestId('telefone').props.value).toBe('(66) 99876-5432');
  await fireEvent.press(screen.getByTestId('receber-codigo'));
  await fireEvent.changeText(screen.getByTestId('codigo'), '9999');
  await fireEvent.press(screen.getByTestId('confirmar-codigo'));
  expect(screen.getByText('Código errado. Na demonstração, o código é 1234.')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('codigo'), '1234');
  await fireEvent.press(screen.getByTestId('confirmar-codigo'));
  await fireEvent.press(screen.getByTestId('entrar-como'));
  await screen.findByText('Entrar mais rápido');
  await fireEvent.press(screen.getByTestId('ativar-biometria'));
  await screen.findByText('Como cuidamos dos seus dados');
  expect(app.loja.config('biometric', false)).toBe(true);
  await fireEvent.press(screen.getByTestId('aceitar'));
  await screen.findByText('Passo 1 de 3');
  await fireEvent.press(screen.getByTestId('proximo'));
  await fireEvent.press(screen.getByTestId('proximo'));
  await fireEvent.press(screen.getByText('Começar'));
  await screen.findByText(/, José$/);
  expect(app.loja.config('phone', '')).toBe('(66) 99876-5432');
});

test('reabrir com a digital ligada pede a digital; dá para entrar pelo código', async () => {
  const { app, f } = await appPronto();
  f.biometria = 'face';
  f.confirma = false;
  app.loja.setConfig('biometric', true);
  app.loja.setConfig('phone', '(66) 99876-5432');
  app.sessao.desbloqueado = false;
  await render(<Raiz app={app} />);
  await screen.findByText('Não foi possível confirmar. Toque no botão para tentar de novo ou entre pelo código.');
  expect(screen.getByText('Entrar com o rosto')).toBeTruthy();
  f.confirma = true;
  await fireEvent.press(screen.getByTestId('desbloquear'));
  await screen.findByText(/, José$/);
});

test('início: resumo, próxima visita e atalhos', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  expect(screen.getByLabelText('Solicitações abertas: 2')).toBeTruthy();
  expect(screen.getByLabelText('Avisos novos: 3')).toBeTruthy();
  expect(screen.getByText('Tudo o que você fez já chegou à secretaria.')).toBeTruthy();
  expect(screen.getByText('bezerra doente')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ver-detalhes-visita'));
  await screen.findByText('Protocolo AT-2026-0418');
  expect(screen.getByText(/Bom dia, seu José/)).toBeTruthy();
});

test('pedir visita em 4 passos, sem internet: fica aguardando e envia quando volta', async () => {
  const { app, f } = await appPronto();
  await render(<Raiz app={app} />);
  app.loja.setConfig('simOffline', true);
  await fireEvent.press(screen.getByTestId('pedir-visita'));
  await fireEvent.press(await screen.findByLabelText('Praga ou doença na lavoura'));
  await screen.findByText('Passo 2 de 4 · Conte o que está acontecendo');
  expect(screen.getByText('Escreva ou grave um áudio para continuar.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('gravar-audio'));
  await fireEvent.press(await screen.findByTestId('parar-gravacao'));
  await screen.findByText('Ouvir áudio');
  await fireEvent.changeText(screen.getByTestId('descricao'), 'Folhas furadas');
  await fireEvent.press(screen.getByLabelText('Chácara Recanto do Sol'));
  await fireEvent.press(screen.getByTestId('continuar'));
  await fireEvent.press(screen.getByTestId('foto-camera'));
  await fireEvent.press(screen.getByTestId('usar-local'));
  await screen.findByText('Localização marcada');
  await fireEvent.press(screen.getByTestId('continuar'));
  await fireEvent.press(screen.getByLabelText('Urgente'));
  expect(screen.getByText('A solicitação fica salva no celular e é enviada sozinha quando a internet voltar.')).toBeTruthy();
  expect(screen.getByText('1 foto(s)')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('enviar-solicitacao'));
  await screen.findByText('Salva no celular. Será enviada quando a internet voltar.');
  const r = app.loja.todos(Col.requests).find((x) => x.description === 'Folhas furadas')!;
  expect(r).toMatchObject({ priority: 'HIGH', audio: 'file:///audios/audio-1.m4a', photos: ['file:///fotos/foto-1.jpg'], syncStatus: 'pending' });
  expect(r.propertyId).toBe(app.loja.todos(Col.properties)[1].id);
  // A internet volta.
  app.loja.setConfig('simOffline', false);
  await act(async () => {
    f.aoMudarRede.forEach((fn) => fn(false));
    f.aoMudarRede.forEach((fn) => fn(true));
  });
  await waitFor(() => expect(app.loja.porId(Col.requests, r.id)?.syncStatus).toBe('sent'));
  await screen.findByText('Internet voltou: 1 item enviado.');
});

test('cancelar solicitação nova e avaliar a concluída', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('menu-solicitacoes'));
  await fireEvent.press(await screen.findByText('Dúvida de plantio'));
  void fireEvent.press(await screen.findByTestId('cancelar-solicitacao'));
  await fireEvent.press(await screen.findByTestId('confirmar'));
  await screen.findByText('Solicitação cancelada.');
  expect(app.loja.todos(Col.requests).find((r) => r.subject === 'Dúvida de plantio')?.status).toBe('CANCELED');
  // A bezerra: simular até concluir e avaliar.
  const bez = app.loja.todos(Col.requests).find((r) => r.subject === 'Animal doente')!;
  app.loja.atualizar(Col.requests, bez.id, { status: 'DONE' });
  await fireEvent.press(screen.getByTestId('voltar'));
  await fireEvent.press(await screen.findByLabelText('Concluídas'));
  await fireEvent.press(await screen.findByText('Animal doente'));
  await fireEvent.press(await screen.findByLabelText('Bom'));
  await fireEvent.press(screen.getByTestId('enviar-avaliacao'));
  await screen.findByText('Obrigado pela sua avaliação!');
  expect(app.loja.porId(Col.requests, bez.id)?.rating?.score).toBe(3);
});

test('propriedade: área, mapa, histórico com recomendações e correção de dados', async () => {
  const { app, f } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('menu-propriedade'));
  await screen.findByText('2 propriedades');
  const sitio = app.loja.todos(Col.properties)[0];
  await fireEvent.press(screen.getByTestId(`propriedade-${sitio.id}`));
  await screen.findByText('Dados da propriedade');
  expect(screen.getByText('Milho, Feijão, Mandioca, Horta')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('corrigir'));
  await fireEvent.changeText(screen.getByTestId('texto-correcao'), 'A área certa é 20 ha');
  await fireEvent.press(screen.getByTestId('enviar-correcao'));
  await screen.findByText('Correção enviada à secretaria.');
  expect(app.loja.todos(Col.requests).some((r) => String(r.description).includes('A área certa é 20 ha'))).toBe(true);
  // Histórico: marcar recomendação e ouvir.
  await fireEvent.press(screen.getByTestId('voltar'));
  await fireEvent.press(screen.getByTestId('voltar'));
  await fireEvent.press(await screen.findByTestId('historico'));
  await screen.findByText('5 visitas do técnico');
  await fireEvent.press(screen.getByLabelText('Aplicar o produto biológico indicado no fim da tarde'));
  expect((await screen.findAllByText('O que fazer agora (2 de 3 feito)')).length).toBeGreaterThan(0);
  await fireEvent.press(screen.getAllByLabelText('Ouvir em voz alta')[0]);
  expect(f.falas[0]).toMatch(/^Lagarta no milho\./);
});

test('programas: inscrever, enviar documento e ver em Meus documentos', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('atalho-programas'));
  await fireEvent.press(await screen.findByTestId('programa-Kit Irrigação Familiar'));
  await fireEvent.press(await screen.findByTestId('quero-participar'));
  await screen.findByText('Inscrição feita! Agora envie os documentos que faltam.');
  expect(app.loja.todos(Col.programs).find((x) => x.name === 'Kit Irrigação Familiar')!.enrollment.status).toBe('PENDING_DOCUMENTS');
  await fireEvent.press(screen.getByTestId('enviar-documento'));
  await fireEvent.press(await screen.findByTestId('foto-camera'));
  await screen.findByText('Documento guardado e enviado.');
  const p = app.loja.todos(Col.programs).find((x) => x.name === 'Kit Irrigação Familiar')!;
  expect(p.enrollment.status).toBe('ENROLLED');
  await fireEvent.press(screen.getByTestId('voltar'));
  await fireEvent.press(await screen.findByTestId('meus-documentos'));
  await screen.findByText('Foto da fonte de água (Kit Irrigação Familiar)');
  await fireEvent.press(screen.getByTestId('documento-Declaração de posse do sítio'));
  expect((await screen.findAllByText('Motivo: A foto ficou cortada embaixo. Fotografe a folha inteira, com boa luz.', { exact: false })).length).toBe(2);
});

test('avisos: abrir marca como lido; ler todos', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('botao-avisos'));
  await screen.findByText('Avisos da secretaria · 3 não lido(s)');
  await fireEvent.press(screen.getByTestId('aviso-Vacinação contra brucelose'));
  await screen.findByText('Avisos da secretaria · 2 não lido(s)');
  await fireEvent.press(screen.getByTestId('ler-todos'));
  await screen.findByText('Avisos da secretaria · tudo lido');
});

test('agenda: calendário, dia escolhido e lembrete', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('atalho-agenda'));
  await screen.findByText('Próximos compromissos');
  await fireEvent.press(screen.getAllByText('Lembrar-me')[0]);
  await screen.findByText('Pronto! Vamos lembrar você no dia anterior, ao abrir o app.');
  expect(app.loja.todos(Col.events).filter((e) => e.reminder).length).toBe(3);
});

test('caderno: lançar venda, animais e anotação; compartilhar', async () => {
  const { app, f } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('atalho-caderno'));
  await fireEvent.press(await screen.findByTestId('nova-entrada'));
  await fireEvent.changeText(screen.getByTestId('valor'), '1.234,50');
  await fireEvent.press(screen.getByLabelText('Venda na feira'));
  await fireEvent.press(screen.getByTestId('salvar-lancamento'));
  await screen.findByText('Lançado no caderno.');
  expect(app.loja.todos(Col.financeEntries).some((e) => e.amount === 1234.5 && e.category === 'Venda na feira')).toBe(true);
  await fireEvent.press(screen.getByTestId('compartilhar-dinheiro'));
  expect(f.compartilhados[0].texto).toContain('Venda na feira');
  await fireEvent.press(screen.getByLabelText('Meus animais'));
  await screen.findByLabelText('Bovinos: 24');
  await fireEvent.press(screen.getByLabelText('Bovinos: 24'));
  await fireEvent.press(screen.getByTestId('mais-um'));
  await fireEvent.press(screen.getByTestId('salvar-animal'));
  await screen.findByLabelText('Bovinos: 26');
  await fireEvent.press(screen.getByLabelText('Lavoura'));
  await fireEvent.press(await screen.findByTestId('nova-anotacao'));
  await fireEvent.changeText(screen.getByTestId('area'), 'Horta nova');
  await fireEvent.press(screen.getByTestId('salvar-anotacao'));
  await screen.findByText('Anotação salva.');
  // O caderno não conta como "aguardando envio".
  expect(screen.queryByText(/aguardando envio/)).toBeNull();
});

test('clima: mostra exemplo e depois a previsão real', async () => {
  const { app, f } = await appPronto();
  f.clima = {
    daily: {
      time: ['2026-12-13', '2026-12-14', '2026-12-15'],
      weather_code: [0, 3, 61],
      temperature_2m_max: [35, 31, 29],
      temperature_2m_min: [22, 21, 20],
      precipitation_sum: [0, 0, 6],
      precipitation_probability_max: [0, 10, 70],
      wind_speed_10m_max: [8, 10, 12],
    },
  };
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('atalho-clima'));
  await screen.findByText('35°');
  expect(screen.getByText('Céu limpo')).toBeTruthy();
  expect(app.loja.config<any>('weather', null).days).toHaveLength(3);
});

test('configurações: letra maior, voz desligada esconde "Ouvir"', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('menu-mais'));
  await fireEvent.press(await screen.findByTestId('mais-configuracoes'));
  await fireEvent.press(await screen.findByLabelText('Muito grande'));
  expect(app.loja.config('fontSize', 'normal')).toBe('muito');
  await fireEvent(screen.getByTestId('chave-voz'), 'valueChange', false);
  expect(app.loja.config('voice', true)).toBe(false);
});

test('meus dados: exportar e apagar tudo (volta aos exemplos e pede entrada)', async () => {
  const { app, f } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('menu-mais'));
  await fireEvent.press(await screen.findByTestId('mais-meus-dados'));
  await fireEvent.press(await screen.findByTestId('exportar'));
  await waitFor(() => expect(f.arquivos).toHaveLength(1));
  expect(f.arquivos[0].nome).toMatch(/^agrointegra-meus-dados-\d{4}-\d{2}-\d{2}\.txt$/);
  expect(f.arquivos[0].conteudo).toContain('MEUS DADOS NO APP AGROINTEGRA');
  void fireEvent.press(screen.getByTestId('apagar-tudo'));
  await fireEvent.press(await screen.findByTestId('confirmar'));
  await screen.findByTestId('telefone');
  expect(app.loja.todos(Col.requests)).toHaveLength(2);
});

test('demonstração: simular andamento e sair', async () => {
  const { app } = await appPronto();
  await render(<Raiz app={app} />);
  await fireEvent.press(screen.getByTestId('menu-mais'));
  await fireEvent.press(await screen.findByTestId('mais-demonstracao'));
  await fireEvent.press(await screen.findByTestId('simular-andamento'));
  await screen.findByText('2 solicitação(ões) avançaram um passo.');
  await fireEvent.press(screen.getByTestId('voltar'));
  void fireEvent.press(await screen.findByTestId('sair'));
  await fireEvent.press(await screen.findByTestId('confirmar'));
  await screen.findByTestId('telefone');
});
