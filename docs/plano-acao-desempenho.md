# Plano de ação — desempenho e estabilidade

## Objetivo

Reduzir o custo de carregamento inicial, diminuir o tempo e a fragilidade do
build, eliminar erros de execução recorrentes e proteger as operações
local-first contra concorrência, dados legados e falhas de sincronização.

## Linha de base da auditoria

Data da auditoria: 2026-12-07.

- `npm run build`: passou; tempo observado entre 17 e 18 segundos.
- Antes da primeira correção, o bundle inicial chegava a aproximadamente
  `1.239 KB` minificados (`371 KB` gzip).
- A biblioteca `xlsx` era importada de forma síncrona por telas operacionais.
- `xlsx-js-style` não era mais usado após a migração validada; foi removido das
  dependências para evitar instalar código desnecessário.
- O build emitia avisos de exports de componentes diretamente em arquivos de
  rota, impedindo o melhor code-splitting dessas rotas.
- `npx tsc --noEmit`: passou na retomada em 2026-12-07; os erros listados em
  auditorias anteriores não se reproduziram neste checkout.
- Na primeira execução, `npm run lint` encontrou 7.187 erros e 42 avisos,
  principalmente por formatação do Prettier. A configuração foi ajustada para
  manter a formatação em `npm run format` e deixar o lint focado em código.
- O build também avisa que `vite-tsconfig-paths` pode ser removido em favor do
  suporte nativo do Vite, e que o campo `main` do Wrangler é ignorado pelo
  adaptador Nitro. Esses avisos ainda precisam de confirmação antes de mudar a
  configuração.

## Fases e checklists

### Fase 0 — segurança da base

- [x] Registrar branch, commit, arquivos modificados e linha de base.
- [x] Não sobrescrever alterações locais existentes.
- [x] Garantir que cada alteração segura seja validada antes da próxima.
- [x] Definir comando de validação rápida (`npx tsc --noEmit`) e comando de
  validação completa (`npm run build`).

### Fase 1 — carregamento inicial e build

- [x] Carregar `xlsx` apenas quando uma exportação for solicitada.
- [x] Remover exports de páginas dentro dos arquivos de rota para liberar
  code-splitting.
- [x] Separar `xlsx-js-style` do caminho inicial. As duas telas públicas agora
  usam `xlsx` padrão; a formatação de células foi retirada e as colunas,
  autofiltro e exportação dos dados filtrados foram mantidos.
- [x] Remover a dependência não utilizada `xlsx-js-style` depois da validação
  manual da exportação e reimportação.
- [x] Carregar a leitura de arquivos Excel somente quando o usuário escolhe um
  arquivo; estoque e relatórios de equipamentos também carregam `xlsx` sob
  demanda.
- [ ] Avaliar divisão dos módulos de gráficos e estatísticas.
- [ ] Remover dependências/plugins redundantes somente após confirmar impacto
  no build Cloudflare.
- [ ] Registrar tamanho inicial, gzip e tempo de build antes/depois.

### Registro da etapa retomada — 2026-12-07

- [x] `npm run build` passou após a divisão lazy de `xlsx`.
- [x] O build gera `xlsx` em chunk separado (424.08 kB, 141.36 kB gzip), sem
  incluí-lo nos chunks principais das telas comuns.
- [x] `npx tsc --noEmit` passou depois de ajustar os tipos do leitor assíncrono.
- [x] Nova execução de `npx tsc --noEmit` passou após as correções de tipos e
  lint desta retomada.
- [x] `npm run lint` passou sem erros; na validação inicial restaram 10 avisos
  antes de excluir a declaração gerada do Worker.
- [x] `npm run build` passou depois das correções.
- [x] Após remover `xlsx-js-style` e restringir consultas, build passou em
  aproximadamente 5,92 s no cliente e 5,46 s no SSR; `xlsx` segue em chunk
  separado (424.08 kB, 141.36 kB gzip).
- [x] O lint agora ignora a declaração gerada do Worker; execução final com
  zero erros e oito avisos de Fast Refresh em componentes compartilhados.
- [ ] Medir e registrar o chunk inicial efetivamente carregado por rota, além
  do tamanho total de todos os chunks.
- [x] Confirmado pelo usuário: exportou o projeto, importou o arquivo exportado
  e o fluxo funcionou corretamente. A retirada de `xlsx-js-style` fica validada
  para este caminho de uso.
- [ ] Exercitar separadamente as exportações dos relatórios públicos de estoque e
  equipamentos, caso sejam usadas em produção.

### Fase 2 — tipagem e erros silenciosos

- [x] Reexecutar `npx tsc --noEmit`; passou sem erros nesta retomada.
- [x] Separar formatação Prettier do lint de código; `npm run format` continua
  disponível para aplicar estilo quando desejado.
- [x] Corrigir os 14 erros semânticos encontrados no ESLint, incluindo tipos
  `any`, `prefer-const`, `no-useless-catch` e um tipo vazio equivalente.
- [x] Corrigir alertas de dependências de hooks que podiam deixar dados
  defasados ou causar recomputações desnecessárias.
- [x] Excluir `worker-configuration.d.ts` gerado do lint; os dois avisos eram
  diretivas sem efeito no arquivo produzido automaticamente.
- [ ] Revisar os oito avisos restantes de Fast Refresh em componentes
  compartilhados; são avisos de desenvolvimento, sem falha de build.
- [ ] Corrigir acessos de respostas externas usando contratos tipados e
  acesso seguro a chaves.
- [x] Separar lint de código-fonte, arquivos gerados e formatação como etapas
  identificáveis; a exclusão de artefatos gerados segue pendente.
- [ ] Adicionar boundary global com mensagem amigável e contexto mínimo para
  erros de produção.
- [ ] Evitar que erros esperados de validação apareçam como erros não tratados
  no console.

### Fase 3 — IndexedDB e consultas

- [ ] Auditar todos os `toArray()` em telas e repositórios. A varredura inicial
  encontrou 343 ocorrências, 74 em rotas; continuar por telas prioritárias.
- [x] Substituir leituras globais de itens documentais/de inventário em
  recebimentos, inventários, relatórios, documentos, simulação de custos e
  restauração de backup por consultas indexadas pelos IDs do projeto ativo.
- [x] Conferir novamente as leituras globais: as únicas restantes estão no
  saneamento de órfãos da exclusão de projeto, onde varrer relações globais é
  intencional para remover registros sem pai.
- [x] `npx tsc --noEmit`, `npm run lint`, `npm run build` e `git diff --check`
  passaram após esta rodada; lint segue com zero erros e oito avisos de Fast
  Refresh nos componentes compartilhados.
- [x] A tela de apropriações reutiliza os dados já carregados para calcular o
  estado de cada equipamento; isso remove consultas repetidas de estoque,
  equipamento, equipes e histórico por item, mantendo as mesmas validações do
  repositório.
- [x] Validação repetida após a otimização: TypeScript, lint e build passaram.
- [x] Painel público de equipamentos e painel de funcionários reutilizam um
  contexto por projeto; o estado é calculado uma vez por estoque, com
  movimentações agrupadas por estoque e por funcionário.
- [x] Painel público de apropriações reutiliza seus dados carregados para
  calcular estados durante a carga inicial.
- [x] Relatório de situação de equipamentos carrega o histórico do projeto
  uma vez e reutiliza o contexto no cálculo de todos os estoques.
- [x] Os relatórios de equipamentos encerrados, por equipe, por proprietário,
  em uso, por responsável e disponibilidade calculam estados em lote e
  compartilham as leituras de estoques, equipamentos, equipes e movimentações.
- [x] Os relatórios passam ao cálculo em lote os estoques, equipamentos e
  equipes que já consultaram; o repositório busca somente o histórico que
  falta, sem reler os mesmos cadastros.
- [x] O relatório de manutenção reutiliza o contexto já carregado e agrupa as
  movimentações por estoque em uma passagem, evitando filtros repetidos sobre
  o histórico completo.
- [x] As listas de apropriação manual e a avaliação de consumo automático
  compartilham o contexto de estados durante a operação. Erros de histórico
  continuam isolados por equipamento para não bloquear os demais candidatos.
- [x] O histórico das telas de apropriações é agrupado por estoque durante a
  carga; abrir detalhes ou gerar o relatório de um equipamento deixou de
  filtrar novamente todas as movimentações do projeto.
- [x] O painel público de apropriações usa o histórico já agrupado e mapas de
  equipes e empresas para montar as últimas movimentações sem buscas
  repetidas dentro dos itens.
- [x] Estatísticas de equipamentos reutilizam o contexto carregado para
  calcular estado por estoque, agrupam movimentações e manutenções por
  equipamento e contam os tipos de movimentação em uma passagem.
- [x] Validação após a otimização das estatísticas: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Consolidação de custos efetivos carrega estoques, equipamentos e
  documentos uma vez por projeto, agrupa registros físicos por equipamento e
  reutiliza os documentos entre cálculos, removendo contagens e consultas
  repetidas por equipamento.
- [x] Validação após a otimização de custos: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Simulação de custos carrega regras de consumo do projeto uma vez e as
  agrupa por equipamento, em vez de consultar cada equipamento separadamente.
- [x] Busca de preço histórico consulta somente itens dos produtos simulados
  e movimentações ligadas a esses itens, validando projeto e tipo de entrada.
- [x] Validação após a otimização da simulação: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] O comparativo previsto × realizado busca somente movimentações e
  produtos ligados aos consumos filtrados do projeto, evitando leituras
  globais dessas tabelas e descartando referências fora do projeto.
- [x] Validação após a otimização do comparativo: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Tela de produto consulta itens de inventário pelo índice do produto e
  mantém somente registros dos inventários do projeto ativo. Documentos
  relacionados também são filtrados pelo projeto antes de exibir seus itens.
- [x] Validação após a otimização da tela de produto: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Tela de movimentações indexa saldos anteriores por produto/equipe e
  quantidades devolvidas por saída uma vez por atualização dos dados, evitando
  novas filtragens e ordenações integrais ao abrir cada detalhe.
- [x] Validação após a otimização da tela de movimentações: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] A tela de movimentações deixa de agrupar e ordenar todo o histórico para
  obter saldos anteriores; esse cálculo ocorre apenas para o detalhe aberto.
- [x] Índice de devoluções continua sendo preparado em uma passagem e segue
  atendendo os resumos e detalhes de saídas.
- [x] Validação após a carga sob demanda do saldo anterior: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] A lista de movimentações reutiliza a data normalizada por registro e cria
  o índice textual somente quando a busca é usada, mantendo-o entre as teclas.
- [x] Mapas de nomes dependem dos cadastros correspondentes e não são
  reconstruídos apenas porque o histórico de movimentações foi atualizado.
- [x] Linhas formatadas para Excel e impressão são preparadas somente quando
  uma dessas ações é solicitada; a consulta e a paginação não formatam toda a
  lista apenas para manter os botões habilitados.
- [x] Tela de equipamentos consulta os vínculos documentais das manutenções
  uma vez por projeto, substituindo uma consulta por ocorrência.
- [x] Totais apropriados por manutenção são agregados uma vez e reutilizados
  nos cartões, sem filtrar todas as apropriações para cada ocorrência.
- [x] Validação após a otimização da carga de equipamentos: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Agrupamento de estoques físicos por equipamento usa inserção no grupo
  existente, sem copiar o acumulado a cada registro.
- [x] Textos de busca do catálogo são normalizados uma vez por cadastro e
  estoque; as alterações de busca e filtros reutilizam esses índices.
- [x] Validação após a otimização dos filtros do catálogo: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Tabela de movimentações de equipamentos renderiza 50 linhas por página;
  filtros, busca, exportação e impressão continuam considerando todos os
  resultados compatíveis com os critérios selecionados.
- [x] Opções de filtros verificam tipos presentes em uma passagem e usam
  conjuntos para avaliar filtros selecionados durante a busca.
- [x] Validação após a paginação: TypeScript, lint, build e `git diff --check`
  passaram; lint mantém oito avisos de Fast Refresh.
- [x] Tela de movimentações de equipamentos agrupa e ordena o histórico uma
  vez por estoque; a reconstrução do saldo e os índices de pendências de
  manutenção/reentrada reutilizam essa ordem.
- [x] O cálculo de estado substitui buscas lineares de estoque por acesso via
  mapa e calcula o saldo final uma vez por estoque, fora do loop de eventos.
- [x] Validação após a otimização dos históricos: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Catálogo de equipamentos mostra até 25 linhas por padrão, permite escolher
  10, 25, 50 ou 100 linhas e mantém busca/filtros e exportações sobre o conjunto
  completo de resultados; mudar critérios retorna à primeira página.
- [x] Validação da paginação do catálogo: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os oito avisos conhecidos de Fast
  Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Consulta de estoque substitui o limite fixo de 500 posições por páginas
  ajustáveis (10, 25, 50 ou 100); filtros e pesquisa retornam à primeira página.
  Cartões, Excel e PDF continuam considerando todos os resultados filtrados.
- [x] Validação da paginação do estoque: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os oito avisos conhecidos de Fast
  Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Regras de consumo de equipamentos renderizam 25 linhas por página, com
  contagem do resultado, navegação e retorno à primeira página ao pesquisar;
  cartões de totais continuam abrangendo todas as regras do projeto.
- [x] Validação da paginação de regras de consumo: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os oito avisos conhecidos de Fast
  Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Painel de apropriações renderiza 25 registros por página nos layouts de
  tabela desktop e cartões mobile; pesquisa e status reiniciam a navegação, e os
  cartões de resumo continuam usando o conjunto completo do projeto.
- [x] Validação da paginação de apropriações: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os oito avisos conhecidos de Fast
  Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Consulta pública de equipamentos renderiza 25 registros por página em
  desktop e mobile, com opções de 10, 25, 50 ou 100; filtros reiniciam a página,
  enquanto totais e exportações continuam usando todos os itens filtrados.
- [x] Validação da paginação da consulta pública de equipamentos: TypeScript,
  lint, build e `git diff --check` passaram; permanecem os oito avisos
  conhecidos de Fast Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Consulta pública de estoque renderiza 25 cartões por página, com opções
  de 10, 25, 50 ou 100; pesquisa, equipe e status retornam à primeira página.
  Excel e PDF continuam usando todas as posições filtradas.
- [x] Validação da paginação da consulta pública de estoque: TypeScript, lint,
  build e `git diff --check` passaram; permanecem os oito avisos conhecidos de
  Fast Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] Relatório previsto versus real exibe 25 equipamentos por página, sem
  alterar os cálculos agregados nem o acesso ao detalhe de cada equipamento.
  Uma nova comparação retorna a listagem para a primeira página.
- [x] Validação da paginação de previsto versus real: TypeScript, lint, build
  e `git diff --check` passaram; permanecem os oito avisos conhecidos de Fast
  Refresh e o aviso conhecido do campo `main` do Wrangler.
- [x] A empresa de manutenção atual por estoque reutiliza o histórico agrupado
  e ordenado, sem uma ordenação adicional da lista completa.
- [x] A quantidade total em uso é calculada uma vez por estoque e reutilizada
  pelos seletores e pelo resumo do estado selecionado.
- [x] Validação após a consolidação dos dados derivados: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] A lista genérica de estoque agora é calculada apenas para SAÍDA, que é
  a operação que a consome; devolução, transferência, manutenção, baixa e
  reentrada já usam suas listas específicas.
- [x] Validação após a redução de filtros por operação: TypeScript, lint,
  build e `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Inventário monta a lista de posições elegíveis com conjuntos e deduplica
  em uma passagem, sem buscas lineares repetidas por produto/equipe.
- [x] Resumos do histórico de inventários são agrupados uma vez por inventário,
  em vez de percorrer todos os itens para cada linha da lista.
- [x] Contagens, itens não contados e divergências do inventário selecionado
  são derivados juntos e reutilizados nas telas de revisão e inferência.
- [x] Histórico de inventários renderiza 25 registros por página; filtros
  continuam aplicados ao conjunto completo e retornam à primeira página ao
  mudar.
- [x] Opções de equipes, funcionários ativos e participantes disponíveis são
  derivadas dos cadastros com memoização, evitando filtros e mapeamentos em
  cada renderização do formulário.
- [x] Posições elegíveis e saldos por produto/equipe são calculados uma vez e
  reutilizados na lista disponível e na abertura de inventário manual.
- [x] Progresso dos inventários abertos reutiliza o resumo de itens já agrupado,
  sem uma segunda varredura completa dos itens de inventário.
- [x] Motor de recomendação usa mapa para localizar inventários concluídos e
  identifica posições já presentes em inventários abertos na mesma passagem
  pelos itens, removendo buscas aninhadas.
- [x] Totais de prioridade e equipes envolvidas são agregados em uma passagem
  após ordenar as recomendações.
- [x] O motor calcula a duração do período e a data de referência uma vez por
  execução, reutilizando esses valores para a cobertura e idade do inventário.
- [x] O motor monta diretamente a lista final de recomendações, descartando
  posições inválidas, já em conferência ou sem pontuação antes de ordená-la;
  totais são agregados enquanto os itens são incluídos.
- [x] O índice de posições mantém produto e equipe junto à chave, evitando
  dividir e recriar a chave composta para cada posição durante a classificação.
- [x] Validação após a otimização do inventário: TypeScript, lint, build e
  `git diff --check` passaram; lint mantém oito avisos de Fast Refresh.
- [x] Validação desta rodada: `npx tsc --noEmit`, `npm run lint`,
  `npm run build` e `git diff --check` passaram. O lint continua com zero
  erros e oito avisos de Fast Refresh; o build mantém o aviso do Wrangler
  sobre `main` sobrescrito pela configuração do framework.
- [ ] Preferir índices Dexie por projeto, status, equipamento e funcionário.
- [ ] Evitar recalcular o estado completo do estoque a cada renderização; os
  painéis e o relatório de situação já reutilizam o contexto e os resultados
  por estoque, restando revisar outros relatórios e telas.
- [ ] Consolidar consultas derivadas em repositórios memoizados por projeto.
- [ ] Testar bancos legados, migrações e ausência de object stores.
- [ ] Garantir que uma atualização de dados não deixe uma tela em estado
  parcialmente carregado.

### Fase 4 — concorrência e integridade operacional

- [x] Movimentações de materiais repetem a validação do saldo dentro da
  transação de gravação para saída, transferência e ajuste negativo; o cálculo
  exclui o próprio registro quando uma movimentação existente é revisada.
- [x] Devoluções repetem dentro da transação a validação da saída de origem e
  do total já devolvido, evitando exceder o saldo em operações concorrentes.
- [x] Transferências validam novamente o saldo da equipe de origem na mesma
  transação atômica que grava origem e destino.
- [x] Formulários de movimentações de equipamentos, substituições e
  apropriações/devoluções usam trava síncrona para ignorar duplo clique durante
  a gravação; o formulário de lançamentos de materiais já tinha essa proteção.
- [x] Validação após as proteções concorrentes de materiais: TypeScript, lint,
  build e `git diff --check` passaram; permanecem oito avisos de Fast Refresh
  e o aviso conhecido do Wrangler.
- [x] Índice Dexie composto por projeto, produto e equipe adicionado em uma
  migração aditiva; validações de saldo e limite de devolução agora consultam
  apenas o histórico relevante, inclusive dentro das transações de gravação.
- [x] Validação após o índice composto de saldo: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os avisos conhecidos de Fast Refresh
  e do campo `main` do Wrangler.
- [x] Inferência e aplicação de ajustes do inventário consultam as chaves
  produto/equipe presentes no próprio inventário pelo índice composto, e
  reutilizam a leitura no cálculo de saldos e na detecção de ajuste aplicado.
- [x] Abertura de inventário parcial consulta movimentações somente das
  combinações produto/equipe selecionadas; inventário completo mantém leitura
  abrangente para conferir a cobertura de todo o estoque do projeto.
- [x] Consultas reativas da tela de inventário foram separadas por tabela:
  mudanças em movimentações não recarregam cadastros e inventários, e mudanças
  nos itens de conferência não repetem as consultas independentes.
- [x] Removida condição redundante que sempre mantinha as posições de saldo
  zero; elas continuam incluídas porque a validação depende da existência de
  movimentação, preservando o comportamento anterior.
- [x] Validação após a otimização da inferência: TypeScript, lint, build e
  `git diff --check` passaram; permanecem os avisos conhecidos de Fast Refresh
  e do campo `main` do Wrangler.
- [ ] Validar em uso real a atualização reativa ao editar movimentações,
  cadastros e contagens em inventários abertos.
- [x] Validação desta etapa: TypeScript, lint, build e `git diff --check`
  passaram; lint permanece com oito avisos Fast Refresh e o build com o aviso
  conhecido de configuração `main` do Wrangler.
- [x] Revalidar saldo no instante de gravar saídas, transferências e ajustes
  negativos de materiais; o repositório de equipamentos já revalida o estado
  dentro da transação para os tipos operacionais.
- [ ] Estender trava síncrona a todos os formulários de gravação e às chamadas
  concorrentes iniciadas em abas/dispositivos diferentes.
- [x] Criar chave de idempotência estável por tentativa na Central de
  Apropriações; troca de responsável usa chaves distintas para devolução e
  nova saída.
- [x] Adicionar índice único por projeto/chave na versão 28 do IndexedDB e
  rechecagem dentro da transação de gravação.
- [x] Repetição idêntica devolve a movimentação existente; reutilização da
  chave com conteúdo diferente gera conflito explícito.
- [ ] Cobrir devolução, manutenção, baixa, transferência e apropriação.
- [ ] Teste manual em produção: repetir uma apropriação após reenvio/falha e
  confirmar que histórico e saldo mudam uma única vez.

#### Registro da melhoria — idempotência de apropriações

- [x] A Central de Apropriações mantém a mesma chave durante reenvios e cria
  uma chave nova quando funcionário ou quantidade mudam.
- [x] O repositório confere a chave antes e durante a transação; o índice único
  protege também chamadas simultâneas.
- [x] `npx tsc --noEmit`, `npm run lint`, `npm run build` e `git diff --check` passaram; lint manteve oito avisos Fast Refresh e o build os avisos conhecidos de `vite-tsconfig-paths` e Wrangler.
- [ ] Confirmar deploy Cloudflare e concluir teste operacional com o usuário.

### Fase 5 — telas pesadas e experiência

- [ ] Carregar dados em etapas com skeletons por bloco, não uma mensagem única.
- [ ] Evitar montar tabelas completas antes dos filtros e paginação.
- [ ] Cancelar consultas obsoletas quando projeto ou filtro mudar.
- [ ] Liberar câmera, streams e URLs de objetos ao fechar modais.
- [ ] Garantir teclado, rolagem e viewport em celulares e tablets.

### Fase 6 — exportação, importação e sincronização

- [x] Corrigir compatibilidade de SHA-256 ao adicionar `clientes_face_api`:
  o cálculo de integridade usa o conjunto de tabelas realmente presente no
  backup, permitindo validar snapshots antigos sem fabricar uma tabela vazia.
- [x] Incrementar o formato de backup para v10 e atualizar a versão informada
  do banco para v27; backups v9 incompletos podem seguir a restauração legada,
  preservando no destino as tabelas que não existiam no arquivo.
- [ ] Confirmar com o snapshot remoto relatado que a prévia agora valida o
  SHA-256 e permite restaurar sem apagar dados da tabela ausente.
- [ ] Manter exportação e importação fora do caminho inicial.
- [ ] Exibir progresso e etapa atual em arquivos grandes.
- [ ] Comparar contagens por módulo antes de gravar uma importação.
- [ ] Validar manifesto, versão e integridade do arquivo.
- [ ] Garantir que todos os módulos exportáveis também sejam importáveis.
- [ ] Testar snapshot local, nuvem, restauração e dados legados.

### Fase 7 — Cloudflare e produção

- [ ] Confirmar branch de produção, diretório raiz e comandos de build/deploy.
- [ ] Confirmar que o commit publicado é o mesmo validado localmente.
- [ ] Conferir variáveis e bindings sem colocar segredos no bundle público.
- [ ] Rodar build/deploy controlado e verificar a URL publicada.
- [ ] Fazer smoke test das rotas críticas e observar o console.

## Critérios de conclusão

- Build sem erro e sem avisos novos relevantes.
- `tsc --noEmit` sem erros introduzidos ou, idealmente, zerado.
- Carregamento inicial medido em desktop e mobile.
- Sem erro crítico no console ao abrir apropriações, equipamentos,
  movimentações, cadastros e dados.
- Nenhuma operação duplicada sob duplo clique ou chamadas concorrentes.
- Exportação/importação preserva as contagens por módulo.
- Biometria só é carregada quando necessária e não bloqueia as telas comuns.
- Deploy Cloudflare confirmado com o commit correto.

## Ordem de execução adotada

1. Estabilidade do build e do carregamento inicial.
2. Tipagem e tratamento de erros.
3. Consultas IndexedDB e renderização.
4. Proteções de concorrência nas movimentações.
5. Telas pesadas, exportação e sincronização.
6. Validação de produção na Cloudflare.
