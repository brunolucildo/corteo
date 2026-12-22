export type DocumentoConsentimento = 'termos' | 'privacidade';

/**
 * Versões vigentes dos documentos (texto PROVISÓRIO e versionado, spec 0003 §11). O cliente envia
 * a versão que exibiu; a API recusa versão desatualizada. Texto e versão definitivos: A DEFINIR.
 */
export const VERSOES_ATUAIS: Readonly<Record<DocumentoConsentimento, string>> = {
  termos: '2026-12-22-provisorio',
  privacidade: '2026-12-22-provisorio',
};

export interface NovoConsentimento {
  documento: DocumentoConsentimento;
  versao: string;
  aceitoEm: Date;
}

export interface AceitesInformados {
  termosVersao: string | undefined;
  privacidadeVersao: string | undefined;
}

export const CAMPO_ACEITE: Readonly<Record<DocumentoConsentimento, keyof AceitesInformados>> = {
  termos: 'termosVersao',
  privacidade: 'privacidadeVersao',
};

const ROTULO: Readonly<Record<DocumentoConsentimento, string>> = {
  termos: 'os termos de uso',
  privacidade: 'a política de privacidade',
};

/** Mensagem do problema do aceite de um documento, ou `undefined` se a versão vigente foi aceita. */
export function validarAceite(
  documento: DocumentoConsentimento,
  versaoInformada: string | undefined,
): string | undefined {
  if (versaoInformada === undefined || versaoInformada === '') {
    return `É obrigatório aceitar ${ROTULO[documento]}.`;
  }
  if (versaoInformada !== VERSOES_ATUAIS[documento]) {
    return `A versão d${documento === 'termos' ? 'os termos' : 'a política'} está desatualizada; recarregue e aceite novamente.`;
  }
  return undefined;
}

/** Um registro por documento, com a data do aceite (relógio injetado) e a versão aceita. */
export function registrarConsentimentos(agora: Date): NovoConsentimento[] {
  return (Object.keys(VERSOES_ATUAIS) as DocumentoConsentimento[]).map((documento) => ({
    documento,
    versao: VERSOES_ATUAIS[documento],
    aceitoEm: new Date(agora.getTime()),
  }));
}
