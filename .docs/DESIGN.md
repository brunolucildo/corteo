# DESIGN — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, a implementação e o protótipo, se existir.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Não existe protótipo, Figma nem identidade visual no que foi informado (R6, 2026-12-22). Este documento registra apenas decisões já tomadas e deixa o restante **A DEFINIR**, sem propor uma identidade.

## 1. Direção visual

O contexto inicial pede uma interface **moderna, intuitiva e responsiva**, simples para clientes e eficiente para profissionais e administradores.

> ⚠ A DEFINIR: direção visual (estilo, referências, sensação desejada) — impacto: toda a interface — dono: Bruno Lucildo

## 2. Plataformas

| Superfície | Quem usa | Tecnologia |
| --- | --- | --- |
| Web administrativa (e acesso web de cliente) | administrador (principal); cliente | Next.js, React, Tailwind CSS, shadcn/ui |
| App mobile único (Android e iOS) | cliente e barbeiro (administrador possível) | React Native, Expo, NativeWind |

A experiência do app **se adapta ao perfil autenticado** (cliente ou barbeiro), conforme o contexto §4.

## 3. Paleta, tipografia, layout e movimento

> ⚠ A DEFINIR: paleta com papéis e contraste — impacto: tokens do `DESIGN_SYSTEM.md` — dono: Bruno Lucildo
> ⚠ A DEFINIR: tipografia — dono: Bruno Lucildo
> ⚠ A DEFINIR: grade, espaçamento e densidade das telas administrativas — dono: Bruno Lucildo
> ⚠ A DEFINIR: uso de movimento e animação — dono: Bruno Lucildo

## 4. Tema escuro

**Sim, na web e no mobile** (R6, 2026-12-22). A paleta precisa de variantes clara e escura com contraste conferido.

## 5. Acessibilidade (obrigatório)

- **WCAG AA como alvo** (R6, 2026-12-22): contraste, foco visível, rótulos, navegação por teclado na web.
- **Alvo de toque mínimo no app** (decidido em 2026-12-22): 44 x 44 pt no iOS e 48 x 48 dp no Android (área tocável); verificado na spec 0040 R5. A paleta e o contraste seguem **A DEFINIR**.
- Verificação: checklist manual em `QA.md`; ferramenta automatizada de acessibilidade é **A DEFINIR**.

## 6. Idioma e conteúdo

- Interface em **pt-BR**, moeda BRL, datas no fuso da barbearia.
- Tom de voz: **A DEFINIR** (`BRAND.md`).

> ⚠ A DEFINIR: caixa de títulos e botões em pt-BR (frase com inicial maiúscula ou Title Case). A skill `web-design-guidelines` sugere Title Case, que é uma convenção do inglês; não vale para a interface sem decisão do responsável — impacto: textos de toda a UI e a revisão feita pela skill — dono: Bruno Lucildo

## 7. Telas previstas (do contexto inicial)

- **Web (administrador):** dashboard; clientes; profissionais; serviços; planos e assinaturas; agenda diária, semanal e mensal; financeiro com inadimplência e relatórios; comissões.
- **App cliente:** início; agendamento; meus agendamentos; planos; perfil.
- **App barbeiro:** minha agenda; atendimentos; controle de status; histórico; estimativa de comissão do mês.

Detalhamento por tela nasce nas specs.

## 8. Do e don't

> ⚠ A DEFINIR: princípios de interface do projeto — dono: Bruno Lucildo

## 9. Estado da implementação

Web (spec 0003, sem Tailwind nem shadcn por ora): telas de cadastro, entrar, área e sessões, mais páginas provisórias de termos e privacidade, em `apps/web/app/` e `apps/web/componentes/`. **Padrões criados** (premissas não confirmadas, registrados aqui para as próximas telas):

- **Formulário:** campos rotulados (`campo-texto.tsx`), erro por campo vindo da API (`erros[].campo`) ligado ao campo, foco no primeiro erro, botão com `aria-disabled` enquanto envia; caixas de aceite de termos e privacidade começam **desmarcadas**.
- **Mensagens neutras:** o login mostra a mesma mensagem para e-mail inexistente e senha errada; no `429` mostra o tempo de espera (`Retry-After`).
- **Estados:** carregando, vazio, erro com ação "Tentar novamente" (lista de sessões) e redirecionamento ao login quando a sessão acaba.
- **Sessão:** acesso só em memória; renovação transparente com promessa única e `navigator.locks` entre abas (ADR 0023).

**Barbearias e acessos (spec 0005, premissas não confirmadas):**

- **Sem vínculo**, "Minha conta" pede o código; com um vínculo, ele é selecionado; com vários e nenhum escolhido, leva a `/area/barbearias`. O link "Acessos" só aparece para administrador (quem decide o acesso é a API).
- **Lista administrativa** (`/area/acessos`): item com nome, estado em selo, papel e data; papel em `select` com "Salvar papel" só quando muda; desativar pede confirmação na própria linha; erro na linha afetada; aviso de sucesso em região `aria-live`; foco acompanha a troca de botões; paginação por `?pagina=`.
- **Estados:** carregando, vazio, erro com "Tentar novamente" e acesso restrito.

**Catálogo (spec 0006, premissas não confirmadas):**

- **Telas** `/area/servicos`, `/area/servicos/novo`, `/area/servicos/[id]` e `/area/categorias`; links no menu só para administrador, e "Acesso restrito" para os demais (`guarda-administrador.tsx`, também usada em Acessos). O item do menu fica marcado nas páginas internas da seção.
- **Filtros** (busca, categoria, estado) e página vivem na URL; o padrão da tela é "Todos/Todas", para o administrador ver os desativados.
- **Ativar e desativar** na própria linha; só desativar pede confirmação; o foco acompanha a troca de botões (`ativacao.tsx`).
- **Categoria:** criação no topo da lista e renomeação na própria linha.
- **Dinheiro:** campo em reais com vírgula, convertido para centavos sem ponto flutuante (`dinheiro.ts`, ADR 0027).
- **Formulário de serviço:** envia só o que mudou; categorias ativas mais a atual (marcada "inativa" quando for o caso); confirma o descarte ao cancelar e usa `beforeunload`.
- **Estados:** esqueleto de carregamento (animação só sem preferência por movimento reduzido), erro com "Tentar novamente", vazios distintos (sem cadastro, sem categoria, filtro sem resultado, página vazia).

**Profissionais (spec 0007, premissas não confirmadas):**

- **Telas** `/area/profissionais`, `/area/profissionais/novo` e `/area/profissionais/[id]`; item no menu só para administrador e "Acesso restrito" para os demais (a API deixa os outros papéis lerem; a web ainda não tem tela para eles).
- **Lista:** filtros na URL (busca, serviço, estado), padrão "Todos"; cada linha mostra estado, serviços (inativos marcados) e se há conta; ativar e desativar na própria linha.
- **Formulário:** nome e caixas de seleção dos serviços ativos, mais os inativos que o profissional já tem; envia só o que mudou; avisa antes de descartar; sem serviços, aponta para "Serviços".
- **Conta de acesso:** seção própria na edição, fora do formulário: associar por e-mail (erro no campo) ou remover com confirmação que avisa a perda de acesso; aviso em região de status e foco que acompanha a troca de controles.

**Horários (spec 0008, premissas não confirmadas):**

- **Tela** `/area/profissionais/[id]/horarios`, só para administrador, com link "Horários" na lista e na edição do profissional. Ordem: disponibilidade da semana, jornada semanal e exceções.
- **Jornada:** um cartão por dia, com salvar e descartar próprios; campos `time` (`00:00` no fim significa meia-noite); envia só as listas alteradas; erro da API no grupo (faixas ou intervalos) e foco nele; aviso de saída com alteração pendente. Sem nenhuma faixa: "Sem horário configurado".
- **Exceções:** três seções (folgas, férias e ausências, bloqueios), cada uma com cadastro, lista, edição na própria linha, remoção confirmada, filtro de período e página na URL; o campo de motivo orienta "Não informe dados de saúde.".
- **Semana:** 7 dias a partir de hoje no fuso da barbearia (mostrado na tela), navegação de 7 em 7 com a data na URL, recarga depois de cada gravação.
- **Datas:** formatadas como calendário, sem o fuso do navegador.

**Clientes (spec 0009, premissas não confirmadas):**

- **Telas** `/area/clientes`, `/novo`, `/[id]` (detalhe) e `/[id]/editar`; link no menu só para administrador e "Acesso restrito" para os demais.
- **Lista:** contato, CPF mascarado, estado e se há conta; **o termo buscado fica no estado da tela, nunca na URL** (estado do filtro e página continuam na URL). Vazios: "Nenhum cliente" (com ação de criar) e "Nada encontrado".
- **Formulário:** opcionais marcados como tal, sem inventar finalidade; `autoComplete="off"`; `PATCH` só do que mudou; data incompleta é barrada; avisa antes de descartar.
- **Detalhe:** única tela, além da edição, com o CPF completo; data formatada sem o fuso do navegador.
- **Desativar:** a confirmação avisa que não apaga dados nem tira o acesso da conta (`ativacao.tsx`, propriedade `advertencia`).

**App mobile (spec 0010, premissas não confirmadas):** cadastro, login, termos e privacidade provisórios, entrada por código, escolha de barbearia e início por papel (administrador é orientado a usar a web). Tema claro e escuro seguindo o sistema, com as cores neutras da web; controles com rótulo e alvo de 48; formulários com `KeyboardAvoidingView`; estados carregando, vazio e erro com "Tentar novamente". Não verificados em aparelho: TalkBack, fonte ampliada, telas pequenas, teclado cobrindo campos e iOS.

> ⚠ Pendência: as **bordas** têm contraste baixo (cerca de 1,4 a 1,6:1 sobre fundo e superfície), abaixo dos 3:1 da WCAG 1.4.11 para o contorno de campos; vale para web e app — impacto: acessibilidade — dono: Bruno Lucildo

**Agenda (spec 0014, premissas não confirmadas):**

- **Tela** `/area/agenda`, só para administrador, em largura ampla (`guarda-administrador.tsx`, `largo`). Barra com "Novo agendamento", "Bloquear período", visão (Dia, Semana, Mês), período e filtros; a URL guarda só `visao`, `data`, filtros e `agendamento`.
- **Grade própria** (CSS Grid/flex e `Intl`, sem biblioteca): uma coluna por profissional (dia) ou por dia (semana de um profissional), com altura proporcional ao relógio (1,6 px por minuto). Sobreposições (ex.: bloqueio sobre agendamento) dividem a coluna. Em tela estreita (< 48rem) vira lista cronológica. Semana geral é uma lista por dia; mês mostra o total por dia.
- **Estados por texto e padrão, não só cor:** agendamento (borda lateral), livre (tracejado, botão que abre a criação), ocupado fora do filtro (pontilhado, sem dados), indisponível (hachurado, sem motivo). Cancelados só aparecem com o filtro de status.
- **Fuso:** toda hora é a da barbearia (informada na tela), nunca a do navegador.
- **Diálogos** (`dialogo.tsx`, `<dialog>` nativo): detalhe, criação, edição, cancelamento e bloqueio; Esc e "Fechar" confirmam o descarte e o foco volta à origem. Evento ao vivo não apaga o que foi digitado: avisa que o agendamento mudou.
- **Ao vivo:** reconsulta silenciosa; falha mantém a grade com aviso de desatualizada e o botão "Atualizar".
- **Histórico** de agendamentos, paginado, no detalhe do cliente e na edição do profissional; aviso dos agendamentos cobertos por folga, férias, ausência ou bloqueio (agenda e horários).

**Agendamento no app (spec 0015, premissas não confirmadas):**

- **Entrada:** "Agendar horário" no início, só para cliente. Passos em `app/agendar/`: serviços (por categoria, `checkbox`), profissional (`radio`, com "Qualquer profissional"), dia e horário (8 dias em botões de opção, horários no fuso da barbearia, indicado na tela), resumo e confirmação. Sem abas e sem foto.
- **Navegação:** cada passo tem "Voltar" e mantém as escolhas; "Continuar" fica ativo e explica o que falta. Criado o agendamento, os passos saem da pilha.
- **Opções:** seleção por marca e contorno na cor do texto, não só por cor; a marca não cresce com a fonte.
- **Estados:** carregando, vazio, erro com "Tentar novamente", lista desatualizada com "Atualizar", recusa com o passo que a resolve e envio sem resposta ("não será criado em dobro").
- **Observações:** contador de 300 e "Não informe dados de saúde.".

Verificado no emulador Android (evidência no plano 0015): tema escuro, fonte 2,0, tela 360×640 e teclado sobre as observações. Não verificados: TalkBack (só a árvore de acessibilidade) e iOS.

Demais telas do app: nada implementado.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Web: Next.js, Tailwind, shadcn/ui; mobile: React Native, Expo, NativeWind | decidido / sugestão aprovada | contexto §6 e R6, 2026-12-22 | UI | — |
| Tema escuro na web e no mobile | decidido | R6, 2026-12-22 | tokens | — |
| WCAG AA como alvo | sugestão aprovada | R6, 2026-12-22 | UI | — |
| Interface em pt-BR | decidido | R4c, 2026-12-22 | textos | — |
| Direção visual, paleta, tipografia, layout, movimento | A DEFINIR | R6 | identidade | Bruno Lucildo |
| Ferramenta automatizada de acessibilidade | A DEFINIR | R6 | QA | Bruno Lucildo |
| Padrões de formulário, mensagens neutras e estados das telas de autenticação (sem Tailwind/shadcn por ora) | premissa não confirmada | spec 0003 | UI | Bruno Lucildo |
| Padrões de escolha de barbearia e de lista administrativa com confirmação na linha | premissa não confirmada | spec 0005 | UI | Bruno Lucildo |
| Padrões de filtros na URL, ativação na linha, campo de dinheiro e aviso de descarte | premissa não confirmada | spec 0006 | UI | Bruno Lucildo |
| Seletor de serviços por caixas de seleção e conta de acesso em seção separada com confirmação | premissa não confirmada | spec 0007 | UI | Bruno Lucildo |
| Horários: cartão por dia com salvar próprio, exceções em três seções editadas na linha e semana navegável na URL | premissa não confirmada | spec 0008 | UI | Bruno Lucildo |
| Clientes: busca fora da URL, detalhe separado da edição e advertência ao desativar | premissa não confirmada | spec 0009 | UI e privacidade | Bruno Lucildo |
| Agenda: grade própria proporcional ao relógio, lista em tela estreita, estados por texto e padrão e diálogos nativos | premissa não confirmada | spec 0014 | UI | Bruno Lucildo |
| Caixa de títulos e botões em pt-BR | A DEFINIR | skill `web-design-guidelines` | textos da UI | Bruno Lucildo |
