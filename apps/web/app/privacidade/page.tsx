import type { Metadata } from 'next';
import { VERSAO_PRIVACIDADE } from '../../sessao/documentos';

export const metadata: Metadata = { title: 'Política de privacidade · Corteo' };

export default function Pagina() {
  return (
    <main id="conteudo" className="principal">
      <h1>Política de privacidade</h1>
      <p role="note" className="aviso">
        <strong>Texto provisório.</strong> Este documento é um espaço reservado, sem validade
        jurídica, até a definição do texto final. Versão {VERSAO_PRIVACIDADE}.
      </p>
      <section className="cartao">
        <p>
          O Corteo é um projeto de portfólio. O conteúdo definitivo deste documento ainda será
          definido e versionado; ao mudar, será pedido um novo aceite.
        </p>
      </section>
    </main>
  );
}
