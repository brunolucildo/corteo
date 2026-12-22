import type { InputHTMLAttributes } from 'react';

interface PropriedadesCampo extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> {
  nome: string;
  rotulo: string;
  erro?: string | undefined;
  ajuda?: string | undefined;
}

/** Campo com rótulo, ajuda e erro associados (`aria-describedby`, `aria-invalid`). */
export function CampoTexto({ nome, rotulo, erro, ajuda, ...resto }: PropriedadesCampo) {
  const idErro = `${nome}-erro`;
  const idAjuda = `${nome}-ajuda`;
  const descricao = [ajuda ? idAjuda : null, erro ? idErro : null].filter(Boolean).join(' ');
  return (
    <div className="campo">
      <label htmlFor={nome}>{rotulo}</label>
      {ajuda && (
        <p id={idAjuda} className="ajuda">
          {ajuda}
        </p>
      )}
      <input
        id={nome}
        name={nome}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao || undefined}
        {...resto}
      />
      {erro && (
        <p id={idErro} className="erro-campo">
          {erro}
        </p>
      )}
    </div>
  );
}
