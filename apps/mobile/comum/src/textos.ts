/** Textos que aparecem igual nos dois apps (técnico e agricultor) e no painel web. */
export const textosComuns = {
  appName: 'AgroIntegra',
  voltar: 'Voltar',
  fechar: 'Fechar',
  cancelar: 'Cancelar',
  ok: 'OK',

  // Estados comuns: sempre o mesmo nome e a mesma cor em todo o sistema.
  statusOffline: 'Sem conexão',
  statusWaiting: 'Aguardando envio',
  statusSent: 'Enviado',
  statusError: 'Erro no envio',
  statusGpsLow: 'Precisão do GPS baixa',
  statusInfo: 'Aviso',

  gpsAccuracy: (metros: string) => `Precisão do GPS: ${metros} m.`,
  gpsLowDetail: (metros: string) =>
    `Precisão de ${metros} m. Se puder, vá para um lugar aberto e leia o GPS de novo.`,

  // Calendário
  calendarioMesAnterior: 'Mês anterior',
  calendarioProximoMes: 'Próximo mês',
  calendarioEscolher: 'Escolher',
};
