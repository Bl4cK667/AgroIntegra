// Envio periódico em segundo plano (a cada 15 min, quando o sistema deixar).
// Se o app estiver aberto, usa as mesmas peças dele, para não haver duas cópias do banco.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { config } from '../config';
import { App, montarApp } from '../estado';
import { plataformaCelular } from '../plataforma-celular';

const TAREFA = 'agrointegra-sync';
let appAberto: App | null = null;

export function registrarAppAberto(app: App | null) {
  appAberto = app;
}

TaskManager.defineTask(TAREFA, async () => {
  try {
    if (appAberto) {
      if (appAberto.entrada.estado.sessao) await appAberto.envio.enviarAgora();
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    const app = await montarApp(plataformaCelular, config);
    // Sem sessão salva não há o que enviar até o técnico entrar.
    if (!(await app.cofreSessao.lerSessao())) return BackgroundTask.BackgroundTaskResult.Success;
    await app.entrada.restaurar();
    await app.envio.enviarAgora();
    app.desligar();
    await app.banco.esperarGravacao();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    // Falha inesperada: o sistema tenta de novo depois.
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Liga o envio periódico. Falha aqui não impede o app de abrir. */
export async function ligarSegundoPlano() {
  try {
    if (!(await TaskManager.isTaskRegisteredAsync(TAREFA))) {
      await BackgroundTask.registerTaskAsync(TAREFA, { minimumInterval: 15 });
    }
  } catch {
    // O envio continua ao abrir o app, ao voltar a internet e pelo botão.
  }
}
