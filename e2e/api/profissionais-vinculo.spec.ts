import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  API,
  SENHA,
  cadastrar,
  comAcesso,
  criarSessao,
  emailUnico,
  entrar,
  ipUnico,
} from './auxiliar-autenticacao';
import { administradorCli, criarBarbeariaCli } from '../web/auxiliar-barbearias';

// Associar e remover a conta do profissional pela API (spec 0007, fatias 4 e 5). Dados FICTÍCIOS. A barbearia
// e o administrador vêm das CLIs (papel administrativo, via .env). O barbeiro é uma conta comum, cadastrada e
// autenticada pela própria API. O e-mail da conta nunca aparece em resposta de sucesso nem de erro.
const CABECALHO = 'X-Barbearia';

interface ProfissionalApi {
  id: string;
  nomeExibicao: string;
  ativo: boolean;
  contaAssociada?: boolean;
}

/** Conta comum cadastrada e autenticada pela API; devolve o token de acesso e o e-mail. */
async function contaComum(request: APIRequestContext): Promise<{ acesso: string; email: string }> {
  const email = emailUnico();
  expect((await cadastrar(request, email)).status()).toBe(201);
  const login = await entrar(request, email, SENHA, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  return { acesso: tokenAcesso, email };
}

test.describe('API: conta do profissional (spec 0007, fatias 4 e 5)', () => {
  test('barbeiro associado entra e tem papel barbeiro; remover tira o acesso; reassociar devolve', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Conta Profissional ${tag}`);
    const { email: emailAdmin, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Conta ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, emailAdmin);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };

    const criado = await request.post(`${API}/v1/profissionais`, {
      headers: doAdmin,
      data: { nomeExibicao: `Bia Barbeira ${tag}` },
    });
    expect(criado.status()).toBe(201);
    const profissional = (await criado.json()) as ProfissionalApi;

    const barbeiro = await contaComum(request);
    const doBarbeiro = { ...comAcesso(barbeiro.acesso), [CABECALHO]: barbeariaId };

    // Antes da associação, a pessoa não tem vínculo nenhum nesta barbearia.
    expect((await request.get(`${API}/v1/profissionais`, { headers: doBarbeiro })).status()).toBe(
      403,
    );

    // Associar: a resposta traz só o booleano, nunca o e-mail.
    const associado = await request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
      data: { email: barbeiro.email },
    });
    expect(associado.status()).toBe(200);
    const corpoAssociado = (await associado.json()) as ProfissionalApi;
    expect(corpoAssociado.contaAssociada).toBe(true);
    expect(JSON.stringify(corpoAssociado)).not.toContain(barbeiro.email);

    // O barbeiro associado tem acesso à barbearia com papel barbeiro.
    const vinculos = await request.get(`${API}/v1/vinculos`, {
      headers: comAcesso(barbeiro.acesso),
    });
    expect(vinculos.status()).toBe(200);
    const itens = ((await vinculos.json()) as { itens: { barbeariaId: string; papel: string }[] })
      .itens;
    expect(itens).toContainEqual(expect.objectContaining({ barbeariaId, papel: 'barbeiro' }));
    expect((await request.get(`${API}/v1/profissionais`, { headers: doBarbeiro })).status()).toBe(
      200,
    );
    const login = await entrar(request, barbeiro.email, SENHA, ipUnico());
    expect(login.status()).toBe(200);

    // Remover: o barbeiro perde o acesso à barbearia (o vínculo fica desativado).
    const removido = await request.delete(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
    });
    expect(removido.status()).toBe(204);
    expect((await request.get(`${API}/v1/profissionais`, { headers: doBarbeiro })).status()).toBe(
      403,
    );
    const semVinculoAtivo = await request.get(`${API}/v1/vinculos`, {
      headers: comAcesso(barbeiro.acesso),
    });
    const itensDepois = ((await semVinculoAtivo.json()) as { itens: { barbeariaId: string }[] })
      .itens;
    expect(itensDepois.map((i) => i.barbeariaId)).not.toContain(barbeariaId);

    // Reassociar devolve o acesso.
    const reassociado = await request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
      data: { email: barbeiro.email },
    });
    expect(reassociado.status()).toBe(200);
    expect((await request.get(`${API}/v1/profissionais`, { headers: doBarbeiro })).status()).toBe(
      200,
    );
  });

  test('e-mail sem conta, malformado ou ausente dá 400 sem ecoar o e-mail; a recusa de papel é 409', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Conta Erros ${tag}`);
    const { email: emailAdmin, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Erros ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, emailAdmin);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };
    const profissional = (await (
      await request.post(`${API}/v1/profissionais`, {
        headers: doAdmin,
        data: { nomeExibicao: `Erro Conta ${tag}` },
      })
    ).json()) as ProfissionalApi;
    const semConta = `ninguem.${emailUnico()}`;

    const naoEncontrado = await request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
      data: { email: semConta },
    });
    expect(naoEncontrado.status()).toBe(400);
    expect(await naoEncontrado.text()).not.toContain(semConta);

    const malformado = await request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
      data: { email: 'sem-arroba' },
    });
    expect(malformado.status()).toBe(400);

    // Cliente da própria barbearia não vira barbeiro: 409 orientando a mudar o papel em Acessos.
    const cliente = await contaComum(request);
    const cadastroVinculo = await request.post(`${API}/v1/vinculos`, {
      headers: comAcesso(cliente.acesso),
      data: { codigo: barbearia.codigo },
    });
    expect(cadastroVinculo.status()).toBe(201);
    const recusada = await request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
      headers: doAdmin,
      data: { email: cliente.email },
    });
    expect(recusada.status()).toBe(409);
    expect(await recusada.text()).not.toContain(cliente.email);
  });

  test('11ª busca por e-mail do mesmo administrador é 429 com Retry-After; a busca malformada não consome', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Conta Limite ${tag}`);
    const { email: emailAdmin, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Limite ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, emailAdmin);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };
    const profissional = (await (
      await request.post(`${API}/v1/profissionais`, {
        headers: doAdmin,
        data: { nomeExibicao: `Limite Conta ${tag}` },
      })
    ).json()) as ProfissionalApi;
    const buscar = (email: string | undefined) =>
      request.post(`${API}/v1/profissionais/${profissional.id}/conta`, {
        headers: doAdmin,
        data: { email },
      });

    for (let i = 0; i < 20; i++) {
      expect((await buscar('sem-arroba')).status()).toBe(400);
    }
    for (let i = 0; i < 10; i++) {
      expect((await buscar(`ninguem.${emailUnico()}`)).status()).toBe(400);
    }

    const bloqueada = await buscar(`ninguem.${emailUnico()}`);
    expect(bloqueada.status()).toBe(429);
    expect(bloqueada.headers()['retry-after']).toMatch(/^\d+$/);
  });

  test('remover quando não há conta é 204 e não muda nada; o profissional continua existindo', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Conta Remover ${tag}`);
    const { email: emailAdmin, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Remover ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, emailAdmin);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };
    const profissional = (await (
      await request.post(`${API}/v1/profissionais`, {
        headers: doAdmin,
        data: { nomeExibicao: `Sem Conta ${tag}` },
      })
    ).json()) as ProfissionalApi;

    for (let i = 0; i < 2; i++) {
      expect(
        (
          await request.delete(`${API}/v1/profissionais/${profissional.id}/conta`, {
            headers: doAdmin,
          })
        ).status(),
      ).toBe(204);
    }
    const consulta = await request.get(`${API}/v1/profissionais/${profissional.id}`, {
      headers: doAdmin,
    });
    expect(consulta.status()).toBe(200);
    expect(((await consulta.json()) as ProfissionalApi).contaAssociada).toBe(false);
  });
});
