import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoggerJson } from '../shared/logger-json.js';
import { TrabalhoSegundoPlanoEmProcesso } from './trabalho-segundo-plano-em-processo.js';

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('TrabalhoSegundoPlanoEmProcesso', () => {
  afterEach(() => vi.restoreAllMocks());

  it('não executa a tarefa de forma síncrona: ela começa depois de disparar', async () => {
    const fila = new TrabalhoSegundoPlanoEmProcesso();
    const ordem: string[] = [];
    fila.disparar('t', 'corr-12345678', async () => {
      ordem.push('tarefa');
    });
    ordem.push('depois-de-disparar');
    await fila.aguardarTodos();
    expect(ordem).toEqual(['depois-de-disparar', 'tarefa']);
  });

  it('aguardarTodos espera tarefas lentas e as que nascem de outras', async () => {
    const fila = new TrabalhoSegundoPlanoEmProcesso();
    let feitas = 0;
    fila.disparar('a', 'corr-12345678', async () => {
      await esperar(30);
      fila.disparar('b', 'corr-12345678', async () => {
        await esperar(30);
        feitas += 1;
      });
      feitas += 1;
    });
    await fila.aguardarTodos();
    expect(feitas).toBe(2);
  });

  it('falha é registrada só com tarefa, tipo do erro e correlationId (sem mensagem nem dados)', async () => {
    const logger = new LoggerJson();
    const espiao = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const fila = new TrabalhoSegundoPlanoEmProcesso(logger);
    fila.disparar('envio', 'corr-12345678', () =>
      Promise.reject(new TypeError('maria@exemplo.invalid tokenficticio-abc123xyz')),
    );
    fila.disparar('sincrona', 'corr-87654321', () => {
      throw new RangeError('segredo-ficticio');
    });
    await expect(fila.aguardarTodos()).resolves.toBeUndefined();

    expect(espiao).toHaveBeenCalledWith('falha_segundo_plano', {
      tarefa: 'envio',
      tipoErro: 'TypeError',
      correlationId: 'corr-12345678',
    });
    expect(espiao).toHaveBeenCalledWith('falha_segundo_plano', {
      tarefa: 'sincrona',
      tipoErro: 'RangeError',
      correlationId: 'corr-87654321',
    });
    expect(JSON.stringify(espiao.mock.calls)).not.toMatch(/exemplo\.invalid|tokenficticio|segredo/);
  });

  it('desligamento ordenado: termina o que está em andamento antes de resolver', async () => {
    const fila = new TrabalhoSegundoPlanoEmProcesso();
    let terminou = false;
    fila.disparar('lenta', 'corr-12345678', async () => {
      await esperar(60);
      terminou = true;
    });
    await fila.beforeApplicationShutdown();
    expect(terminou).toBe(true);
  });

  it('desligamento tem teto: tarefa que nunca termina não trava o processo', async () => {
    const fila = new TrabalhoSegundoPlanoEmProcesso(new LoggerJson(), 50);
    fila.disparar('eterna', 'corr-12345678', () => new Promise<void>(() => undefined));
    const inicio = performance.now();
    await fila.beforeApplicationShutdown();
    expect(performance.now() - inicio).toBeLessThan(1000);
  });
});
