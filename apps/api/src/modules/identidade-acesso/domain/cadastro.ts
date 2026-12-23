import { CAMPO_ACEITE, validarAceite, type DocumentoConsentimento } from './consentimento.js';
import { normalizarEmail } from '../../../shared/email.js';
import { DadosCadastroInvalidosError, type ErroCampoDominio } from './erros.js';
import { normalizarNome, TAMANHO_MAXIMO_NOME } from './nome.js';
import { validarPoliticaSenha } from './senha.js';

export interface EntradaCadastro {
  nome: string | undefined;
  email: string | undefined;
  senha: string | undefined;
  termosVersao: string | undefined;
  privacidadeVersao: string | undefined;
}

export interface CadastroValido {
  nome: string;
  email: string;
  senha: string;
}

/** Valida o cadastro inteiro e reporta todos os campos com problema de uma só vez (R1, R2). */
export function validarCadastro(entrada: EntradaCadastro): CadastroValido {
  const erros: ErroCampoDominio[] = [];

  const nome = entrada.nome === undefined ? undefined : normalizarNome(entrada.nome);
  if (nome === undefined) {
    erros.push({
      campo: 'nome',
      mensagem:
        entrada.nome === undefined || entrada.nome.trim() === ''
          ? 'Informe o nome.'
          : `O nome deve ter até ${TAMANHO_MAXIMO_NOME} caracteres, sem caracteres de controle.`,
    });
  }

  const email = entrada.email === undefined ? undefined : normalizarEmail(entrada.email);
  if (email === undefined) {
    erros.push({
      campo: 'email',
      mensagem: entrada.email === undefined ? 'Informe o e-mail.' : 'Informe um e-mail válido.',
    });
  }

  let senhaProblema: string | undefined;
  if (entrada.senha === undefined) senhaProblema = 'Informe a senha.';
  else senhaProblema = validarPoliticaSenha(entrada.senha);
  if (senhaProblema !== undefined) erros.push({ campo: 'senha', mensagem: senhaProblema });

  for (const documento of ['termos', 'privacidade'] as DocumentoConsentimento[]) {
    const campo = CAMPO_ACEITE[documento];
    const problema = validarAceite(documento, entrada[campo]);
    if (problema !== undefined) erros.push({ campo, mensagem: problema });
  }

  if (
    erros.length > 0 ||
    nome === undefined ||
    email === undefined ||
    entrada.senha === undefined
  ) {
    throw new DadosCadastroInvalidosError(erros);
  }
  return { nome, email, senha: entrada.senha };
}
