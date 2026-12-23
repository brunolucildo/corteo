import { describe, expect, it } from 'vitest';
import {
  EnviadorEmailMemoria,
  TrabalhoSegundoPlanoFalso,
  GeradorTokenRedefinicaoFalso,
} from '../../../../test/identidade-dubles.js';
import { LimiteMemoria } from '../../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioRedefinicaoSenhaMemoria,
  RepositorioSessaoMemoria,
} from '../../../../test/repositorios-memoria.js';
import { LimiteExcedidoError } from '../../../shared/limite-requisicoes.js';
import { DadosRedefinicaoInvalidosError } from './erros.js';
import { SolicitarRedefinicao } from './solicitar-redefinicao.js';

const WEB = 'https://corteo.exemplo.invalid';
const EMAIL = 'maria@exemplo.invalid';
const IP = '203.0.113.7';

async function cenario(webOrigem: string | null = WEB) {
  const contas = new RepositorioContaMemoria();
  const sessoes = new RepositorioSessaoMemoria(contas);
  const redefinicoes = new RepositorioRedefinicaoSenhaMemoria(contas, sessoes);
  const relogio = new RelogioFixo();
  const limite = new LimiteMemoria();
  const enviador = new EnviadorEmailMemoria();
  const segundoPlano = new TrabalhoSegundoPlanoFalso();
  const { id } = await contas.criarComConsentimentos(
    { nome: 'Maria', email: EMAIL, senhaHash: '$fake$conta', criadaEm: relogio.agora() },
    [],
  );
  const caso = new SolicitarRedefinicao(
    contas,
    redefinicoes,
    new GeradorTokenRedefinicaoFalso(),
    enviador,
    relogio,
    limite,
    segundoPlano,
    webOrigem ?? undefined,
  );
  const pedir = (email: string | undefined, origem = IP) =>
    caso.executar({ email, origem, correlationId: 'corr-12345678' });
  return { pedir, enviador, redefinicoes, segundoPlano, limite, contaId: id };
}

describe('SolicitarRedefinicao (R1, R2, R4, R5, R6)', () => {
  it('conta existente: grava só o hash do token e envia o link com o token no fragmento', async () => {
    const { pedir, enviador, redefinicoes, segundoPlano } = await cenario();
    await pedir(' Maria@Exemplo.Invalid ');
    await segundoPlano.aguardarTodos();

    expect(enviador.enviados).toHaveLength(1);
    const [mensagem] = enviador.enviados;
    expect(mensagem?.para).toBe(EMAIL);
    const token = /#token=(t[0-9]{42})/.exec(mensagem?.corpo ?? '')?.[1];
    expect(token).toBeDefined();
    expect(mensagem?.corpo).toContain(`${WEB}/redefinir-senha#token=`);
    const [registro] = [...redefinicoes.registros.values()];
    expect(registro?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(registro?.tokenHash).not.toBe(token);
    expect(JSON.stringify([...redefinicoes.registros.values()])).not.toContain(token ?? '#');
  });

  it('conta inexistente: nada gravado, nada enviado, e a chamada termina igual', async () => {
    const { pedir, enviador, redefinicoes, segundoPlano } = await cenario();
    await expect(pedir('ninguem@exemplo.invalid')).resolves.toBeUndefined();
    await segundoPlano.aguardarTodos();
    expect(enviador.enviados).toEqual([]);
    expect(redefinicoes.registros.size).toBe(0);
  });

  it('o trabalho (envio) roda DEPOIS de a chamada voltar: enviador lento não atrasa a resposta', async () => {
    const { pedir, enviador, segundoPlano } = await cenario();
    enviador.atrasoMs = 150;
    const inicio = performance.now();
    await pedir(EMAIL);
    expect(performance.now() - inicio).toBeLessThan(100);
    expect(enviador.enviados).toEqual([]);
    await segundoPlano.aguardarTodos();
    expect(enviador.enviados).toHaveLength(1);
  });

  it('falha do enviador não vira erro para quem pediu', async () => {
    const { pedir, enviador, segundoPlano } = await cenario();
    enviador.falhar = new Error('falha-ficticia');
    await expect(pedir(EMAIL)).resolves.toBeUndefined();
    await expect(segundoPlano.aguardarTodos()).resolves.toBeUndefined();
  });

  it('novo pedido invalida o token anterior (R4)', async () => {
    const { pedir, segundoPlano, redefinicoes } = await cenario();
    await pedir(EMAIL);
    await segundoPlano.aguardarTodos();
    await pedir(EMAIL);
    await segundoPlano.aguardarTodos();
    const registros = [...redefinicoes.registros.values()];
    expect(registros).toHaveLength(2);
    expect(registros.filter((r) => r.invalidadaEm === null)).toHaveLength(1);
  });

  it('e-mail ausente, vazio ou malformado: erro de campo, sem consumir limite', async () => {
    const { pedir, limite } = await cenario();
    for (const email of [undefined, '', '   ', 'isto-nao-e-email']) {
      await expect(pedir(email), String(email)).rejects.toBeInstanceOf(
        DadosRedefinicaoInvalidosError,
      );
    }
    expect(limite.estados.size).toBe(0);
  });

  it('4º pedido da mesma conta é bloqueado (3 por hora), mesmo de outra origem', async () => {
    const { pedir } = await cenario();
    for (let i = 0; i < 3; i += 1) await pedir(EMAIL, `198.51.100.${i + 1}`);
    await expect(pedir(EMAIL, '198.51.100.99')).rejects.toBeInstanceOf(LimiteExcedidoError);
  });

  it('o 11º pedido da mesma origem é bloqueado (10 por hora), com e-mails diferentes', async () => {
    const { pedir } = await cenario();
    for (let i = 0; i < 10; i += 1) await pedir(`pessoa${i}@exemplo.invalid`);
    await expect(pedir('outra@exemplo.invalid')).rejects.toBeInstanceOf(LimiteExcedidoError);
  });

  it('o limite vale igual para conta existente e inexistente (mesmo Retry-After)', async () => {
    const { pedir } = await cenario();
    const bloquear = async (email: string): Promise<number> => {
      for (let i = 0; i < 3; i += 1) await pedir(email, `198.51.100.${i + 10}`);
      try {
        await pedir(email, '198.51.100.250');
      } catch (erro) {
        if (erro instanceof LimiteExcedidoError) return erro.retentarEmSegundos;
      }
      throw new Error('não bloqueou');
    };
    expect(await bloquear('ninguem@exemplo.invalid')).toBe(await bloquear(EMAIL));
  });

  it('sem WEB_ORIGEM o envio falha em segundo plano e nada é enviado', async () => {
    const { pedir, enviador, segundoPlano } = await cenario(null);
    await expect(pedir(EMAIL)).resolves.toBeUndefined();
    await segundoPlano.aguardarTodos();
    expect(enviador.enviados).toEqual([]);
  });
});
