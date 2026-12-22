# QA — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, os scripts e o CI do repositório.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> **Nenhum comando abaixo existe ainda.** Os gates são o **alvo** aprovado; o comando exato de cada um é A DEFINIR e será criado com o esqueleto do projeto. Enquanto não existir, `implement-me` para no gate (pendência bloqueante) em vez de inventar comando.

## 1. Baseline

Não medido: o projeto não existe. Nenhum número de teste, cobertura ou tempo está registrado. `QUALITY.md` não foi criado por esse motivo e deve nascer quando houver a primeira medição.

## 2. Pré-requisitos

> ⚠ A DEFINIR: versões de Node.js, pnpm, Docker e dos demais pré-requisitos — impacto: reprodutibilidade — dono: Bruno Lucildo

## 3. Gates obrigatórios (alvo, na ordem em que rodam)

| # | Gate | Quando | Comando | O que prova | Origem |
| --- | --- | --- | --- | --- | --- |
| 1 | Lint e formatação | antes de commitar (Husky com lint-staged, nos arquivos alterados) | A DEFINIR | padrão de código | R5A e R7A3 |
| 2 | Lint, checagem de tipos e build | antes de mesclar (CI) | A DEFINIR | o projeto compila sem erros de tipo | R5B |
| 3 | E2E com Playwright | antes de mesclar (CI) | A DEFINIR | fluxos críticos de web e API | R5A e R5B |

**Decisão do responsável (G4, 2026-12-22):** o gate de merge é **somente** os três acima. Testes unitários, testes de integração (com PostgreSQL real em contêiner) e a verificação das regras de dependência da arquitetura existem na estratégia (`TESTING.md`, `ARCHITECTURE.md` 5.5), mas **não são condição de merge**.

> **Risco registrado:** sem esses testes no gate, regras de domínio, a RLS e a restrição de exclusão da agenda só são protegidas se alguém rodar a suíte. Reavaliar quando existir CI.

> **Decidido (2026-12-22):** o CI é o GitHub Actions; o workflow nasce na spec 0001. As condições do plano gratuito (minutos, limites) estão a conferir antes de depender dele.

## 4. Como subir o ambiente

- Local: Docker Compose até a infraestrutura ser definida (sugestão aprovada, R3b).

> ⚠ A DEFINIR: comandos de instalação, subida da API, do web e do mobile — impacto: onboarding — dono: Bruno Lucildo (criar na spec do esqueleto)

## 5. Checklist manual

*Origem: modelo — aprovado no G4. Só os itens que se aplicam a este tipo de projeto (web, app mobile e API).*

**Web (administração e acesso do cliente)**
- [ ] Responsividade nas larguras principais.
- [ ] Navegação por teclado e foco visível; contraste (alvo WCAG AA).
- [ ] Tema claro e tema escuro.
- [ ] Estados: vazio, carregando e erro.
- [ ] Console do navegador sem erros.

**App mobile (cliente e barbeiro)**
- [ ] Android e iOS (aparelho ou emulador), em telas pequenas e grandes.
- [ ] Tema claro e escuro; estados vazio, carregando e erro.
- [ ] Permissão e recebimento de notificação push (Fase 2 em diante).

**API**
- [ ] Resposta de erro no formato definido em `API.md`.
- [ ] Rota protegida recusa chamada sem sessão e sem permissão.
- [ ] Uma barbearia não enxerga dados de outra.

## 6. Dívidas de QA conhecidas

- E2E do app mobile nativo não é coberto pelo Playwright; apenas testes de componente por ora (decisão revisável na Fase 4).
- Meta numérica de cobertura em `domain` e `application` existe, mas o valor é A DEFINIR.

## 7. Template de evidência

```markdown
## Evidência — <spec/slug>
- Data:
- Ambiente (local / demonstração):
- Passos executados:
- Resultado observado:
- Capturas ou logs (sem dados pessoais):
```

## 8. Template de bug

```markdown
## Bug — <título>
- Onde (web / mobile / api):
- Passos para reproduzir:
- Esperado:
- Observado:
- Evidência (sem dados pessoais):
- Barbearia (tenant) afetada, se aplicável:
```

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Gate de commit: lint e formatação | decidido | R5A, 2026-12-22 | fluxo de commit | — |
| Gate de merge: lint, tipos, build | decidido | R5B, 2026-12-22 | CI | — |
| Gate de merge: E2E Playwright | decidido (reconfirmado) | R5A e G4 do bloco 2, 2026-12-22 | CI | — |
| Unitários, integração e verificação de dependências **fora** do gate de merge | decidido (com risco registrado) | G4 do bloco 2, 2026-12-22 | qualidade do domínio | — |
| Comandos de todos os gates | A DEFINIR | R5A | `implement-me` | Bruno Lucildo |
| Ferramenta de CI: GitHub Actions | decidido (condições do plano gratuito a conferir) | quiz da Fase 1, 2026-12-22 | gates | — |
| Docker Compose no desenvolvimento local | sugestão aprovada | R3b, 2026-12-22 | ambiente | — |
| Pré-requisitos e versões | A DEFINIR | R3 | onboarding | Bruno Lucildo |
