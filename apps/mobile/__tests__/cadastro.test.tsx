import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen } from 'expo-router/testing-library';
import { VERSAO_PRIVACIDADE, VERSAO_TERMOS } from '@corteo/cliente-api';
import {
  abrirApp,
  EMAIL,
  guardado,
  json,
  preencher,
  SENHA,
  semRede,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

const CADASTRO = '/v1/autenticacao/cadastro';
const TERMOS = 'Li e aceito os termos de uso';
const PRIVACIDADE = 'Li e aceito a política de privacidade';

async function abrirCadastro() {
  await abrirApp();
  await tocar('Criar conta');
}

async function preencherTudo() {
  await preencher('Nome', 'Pessoa Ficticia');
  await preencher('E-mail', EMAIL);
  await preencher('Senha', SENHA);
  await fireEvent.press(screen.getByRole('checkbox', { name: TERMOS }));
  await fireEvent.press(screen.getByRole('checkbox', { name: PRIVACIDADE }));
}

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('cadastro', () => {
  it('começa com os aceites desmarcados e exige tudo antes de enviar', async () => {
    const chamadas = simularApi();
    await abrirCadastro();

    for (const nome of [TERMOS, PRIVACIDADE]) {
      expect(screen.getByRole('checkbox', { name: nome })).not.toBeChecked();
    }
    await tocar('Criar conta');

    expect(screen.getByText('Informe seu nome.')).toBeTruthy();
    expect(screen.getByText('Informe seu e-mail.')).toBeTruthy();
    expect(screen.getByText('Informe uma senha.')).toBeTruthy();
    expect(screen.getByText('É preciso aceitar os termos de uso.')).toBeTruthy();
    expect(screen.getByText('É preciso aceitar a política de privacidade.')).toBeTruthy();
    expect(chamadas.some((c) => c.caminho === CADASTRO)).toBe(false);
  });

  it('envia as versões exibidas e entra direto na conta', async () => {
    const chamadas = simularApi({ 'GET /v1/vinculos': vinculos() });
    await abrirCadastro();
    await preencherTudo();
    await tocar('Criar conta');

    expect(await screen.findByText('Informe o código da sua barbearia')).toBeTruthy();
    const envio = chamadas.find((c) => c.caminho === CADASTRO);
    expect(JSON.parse(envio?.corpo ?? '')).toEqual({
      nome: 'Pessoa Ficticia',
      email: EMAIL,
      senha: SENHA,
      termosVersao: VERSAO_TERMOS,
      privacidadeVersao: VERSAO_PRIVACIDADE,
    });
  });

  it.each([
    [400, 'senha', 'A senha precisa de um símbolo.'],
    [409, 'email', 'E-mail já cadastrado.'],
  ])('status %i mostra o erro no campo %s', async (status, campo, mensagem) => {
    simularApi({ [CADASTRO]: () => json({ erros: [{ campo, mensagem }] }, status) });
    await abrirCadastro();
    await preencherTudo();
    await tocar('Criar conta');

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByLabelText('E-mail').props.value).toBe(EMAIL);
  });

  it('falha de rede mantém o digitado e permite repetir', async () => {
    simularApi({ [CADASTRO]: semRede });
    await abrirCadastro();
    await preencherTudo();
    await tocar('Criar conta');

    expect(await screen.findByText(/Não foi possível falar com o servidor/)).toBeTruthy();
    expect(screen.getByLabelText('Nome').props.value).toBe('Pessoa Ficticia');
    expect(screen.getByRole('checkbox', { name: TERMOS })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeEnabled();
  });

  it('ler os termos e voltar não apaga o que foi digitado', async () => {
    simularApi();
    await abrirCadastro();
    await preencher('Nome', 'Pessoa Ficticia');
    await tocar('Ler os termos de uso');
    expect(await screen.findByText(new RegExp(VERSAO_TERMOS))).toBeTruthy();
    await tocar('Voltar');

    expect((await screen.findByLabelText('Nome')).props.value).toBe('Pessoa Ficticia');
  });

  it('conta criada com falha no login leva ao login com aviso', async () => {
    simularApi({ '/v1/autenticacao/entrar': semRede });
    await abrirCadastro();
    await preencherTudo();
    await tocar('Criar conta');

    expect(await screen.findByText('Conta criada. Entre com seu e-mail e senha.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
  });
});
