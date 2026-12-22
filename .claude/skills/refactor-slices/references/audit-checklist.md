# Checklist de auditoria de slices

> Usado pelo **Agente 1 (Auditor)** e pelo **Agente 4 (QA)**.
> Ferramentas automáticas pegam o que é mecânico (se o projeto tiver uma em `.docs/QA.md`); o auditor precisa ler o código e julgar o que é semântico.
> Os nomes das camadas e as regras vêm de `target-architecture.md`. Onde este checklist diz "camada interna/externa", leia como as camadas definidas lá.

## 1. Verificação automática (se existir)

Rode o comando de arquitetura listado em `.docs/QA.md` e anexe a saída. Ela costuma encontrar:

- camadas ausentes;
- import contra a direção de dependência permitida;
- biblioteca externa em camada que deve ser pura;
- import direto de outra fatia sem passar pela porta pública;
- ponto de entrada ou caso de uso que viola as regras de mapeamento.

Ela costuma **não** encontrar:

- regra de negócio dentro da borda (controlador, presenter, adaptador);
- caso de uso que só repassa chamadas ou que orquestra dois fluxos;
- contrato implementado onde deveria apenas ser declarado;
- objeto de transporte usado como entidade de domínio;
- dependência circular escondida por um arquivo agregador;
- teste que mudou de asserção para acomodar comportamento novo.

Sem ferramenta automática, **tudo** é leitura: registre `arquivo:linha` de cada achado.

## 2. Auditoria semântica por camada

Para cada camada definida em `target-architecture.md`, confirme:

### 2.1 Núcleo (regras puras)

- [ ] Não importa framework, protocolo de transporte, banco ou SDK.
- [ ] Regras puras (normalização, limites, validação de domínio) vivem aqui, não na borda.
- [ ] Erros de domínio são tipados, não strings/erro genérico.
- [ ] Contratos descrevem intenção de negócio, não detalhe de tecnologia.
- [ ] Nenhuma orquestração de fluxo mora aqui.

### 2.2 Aplicação (casos de uso / orquestração)

- [ ] Cada fluxo tem uma unidade de orquestração com um ponto de entrada público, conforme as regras de mapeamento.
- [ ] Recebe contratos por injeção; não instancia adaptadores.
- [ ] Não importa framework, transporte, banco, SDK nem as camadas externas.
- [ ] Não conhece formato de transporte (status, DTO, presenter, exceção de transporte).
- [ ] Efeitos colaterais externos (e-mail, evento) acontecem **depois** da persistência e não mudam a resposta.
- [ ] Serviços compartilhados são capacidades reutilizáveis, não fluxos disfarçados.

### 2.3 Infraestrutura (adaptadores)

- [ ] Cada adaptador implementa um contrato e esconde o detalhe da tecnologia.
- [ ] Nenhuma regra de negócio (limite, normalização, decisão de fluxo) no adaptador.
- [ ] Erros do provedor são traduzidos para erro tipado.
- [ ] Integração externa tem timeout, retry limitado e falha tipada.
- [ ] Não importa a camada de interface.
- [ ] A instrumentação não vaza dado pessoal, token ou corpo de requisição.

### 2.4 Interface (bordas de entrada/saída)

- [ ] Segue as regras de mapeamento de `target-architecture.md` (ex.: relação entre ponto de entrada e caso de uso).
- [ ] Só faz: receber/validar entrada → chamar o caso de uso → traduzir erros → apresentar a resposta → telemetria de borda.
- [ ] Nenhuma regra de negócio, acesso a dados ou chamada direta a adaptadores.
- [ ] Respostas públicas não vazam entidades internas.
- [ ] Autenticação, limites e códigos de resposta permanecem iguais aos originais.

### 2.5 Composição

- [ ] A composição (módulo, container, fábrica) lista todos os pontos de entrada e registra casos de uso, adaptadores e tokens.
- [ ] A composição é o único lugar que conhece implementações concretas.
- [ ] Nenhum outro módulo importa arquivo interno desta fatia; só a porta pública.

## 3. Classificação de cada fatia

Produza **uma** classificação por fatia:

| Classificação | Critério |
| --- | --- |
| `conforming` | Segue o padrão aprovado e não tem violação semântica/estrutural. |
| `non-conforming` | Tem ao menos uma violação que será corrigida nesta execução. |
| `exception` | É um módulo transversal que o padrão não cobre; a justificativa é registrada no plano e no ADR. |
| `out-of-scope` | Fora do escopo pedido (`--slice`, `--scope`); registre o motivo. |

`exception` não é sinônimo de "difícil": uma fatia que tem regra, caso de uso, adaptador e interface é `non-conforming`, não exceção.

## 4. Severidade

| Severidade | Uso |
| --- | --- |
| `high` | Quebra a direção das dependências, mistura fluxos, viola as regras de mapeamento. Corrigir nesta execução. |
| `medium` | Serviço que pode ser capacidade ou fluxo; adaptador com cheiro de regra; arquivo no lugar errado com impacto limitado. Corrigir ou justificar. |
| `low` | Nome/local de arquivo, classe auxiliar, código morto aparente. Corrigir se for barato; registrar se não for. |

## 5. Evidência obrigatória

Toda violação no relatório do auditor precisa de:

- `arquivo:linha`;
- trecho ou símbolo que prova a violação;
- regra violada (da seção 4 de `target-architecture.md` ou deste checklist);
- por que importa;
- mudança-alvo (mover, dividir, extrair contrato, criar ponto de entrada etc.);
- risco da mudança.

Sem evidência, não é achado: é opinião. O planner não deve planejar em cima de opinião.

## 6. Falsos positivos comuns

- Arquivos de composição, agregadores públicos e testes na raiz do módulo costumam ser permitidos; confira em `target-architecture.md`.
- Serviços compartilhados podem ser capacidade reutilizável; não são violação automática.
- Helpers de apresentação ou formatação não são fluxo.
- Diretórios transversais (compartilhado, configuração, observabilidade) não são fatias.
- Um ponto de entrada correto mas com regra de negócio é violação **semântica**, mesmo que a ferramenta não aponte.

## 7. Critério de saída do auditor

- [ ] Rodou a verificação automática (ou registrou a ausência).
- [ ] Leu cada fatia e classificou todas.
- [ ] Toda violação tem evidência e mudança-alvo.
- [ ] Exceções têm justificativa.
- [ ] Nenhum arquivo de código foi modificado.
- [ ] `01-audit.md` está no run directory e `state.json` foi atualizado.
