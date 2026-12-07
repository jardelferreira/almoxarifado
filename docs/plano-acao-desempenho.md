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
- O build emitia avisos de exports de componentes diretamente em arquivos de
  rota, impedindo o melhor code-splitting dessas rotas.
- `tsc --noEmit`: falha com erros preexistentes em biometria facial,
  compartilhamento, inventário, consultas públicas e alguns tipos de
  `ArrayBuffer`.
- O lint global inclui a árvore inteira do projeto e mistura problemas de
  formatação preexistentes com a validação da alteração atual; deve ser
  separado por escopo.
- O build ainda avisa sobre `xlsx-js-style` importar módulos Node (`node:fs` e
  `node:stream`) para o ambiente de navegador. Isso precisa ser tratado em uma
  fase própria, sem remover a exportação formatada sem substituição validada.

## Fases e checklists

### Fase 0 — segurança da base

- [x] Registrar branch, commit, arquivos modificados e linha de base.
- [x] Não sobrescrever alterações locais existentes.
- [x] Garantir que cada alteração segura seja validada antes da próxima.
- [ ] Definir comando de validação rápida e comando de validação completa.

### Fase 1 — carregamento inicial e build

- [x] Carregar `xlsx` apenas quando uma exportação for solicitada.
- [x] Remover exports de páginas dentro dos arquivos de rota para liberar
  code-splitting.
- [ ] Separar `xlsx-js-style` do caminho inicial e eliminar seus avisos de
  módulos Node.
- [ ] Avaliar divisão dos módulos de gráficos e estatísticas.
- [ ] Remover dependências/plugins redundantes somente após confirmar impacto
  no build Cloudflare.
- [ ] Registrar tamanho inicial, gzip e tempo de build antes/depois.

### Fase 2 — tipagem e erros silenciosos

- [ ] Corrigir os erros do `tsc --noEmit` por domínio, começando por
  `face-api-client.ts` e configurações.
- [ ] Corrigir acessos de respostas externas usando contratos tipados e
  acesso seguro a chaves.
- [ ] Separar lint de código-fonte, arquivos gerados e formatação.
- [ ] Adicionar boundary global com mensagem amigável e contexto mínimo para
  erros de produção.
- [ ] Evitar que erros esperados de validação apareçam como erros não tratados
  no console.

### Fase 3 — IndexedDB e consultas

- [ ] Auditar todos os `toArray()` em telas e repositórios.
- [ ] Preferir índices Dexie por projeto, status, equipamento e funcionário.
- [ ] Evitar recalcular o estado completo do estoque a cada renderização.
- [ ] Consolidar consultas derivadas em repositórios memoizados por projeto.
- [ ] Testar bancos legados, migrações e ausência de object stores.
- [ ] Garantir que uma atualização de dados não deixe uma tela em estado
  parcialmente carregado.

### Fase 4 — concorrência e integridade operacional

- [ ] Revalidar saldo no instante de gravar qualquer movimentação.
- [ ] Impedir duplo clique e chamadas concorrentes no mesmo formulário.
- [ ] Criar chave de idempotência para apropriações e saídas de equipamentos.
- [ ] Detectar movimentação duplicada antes de persistir.
- [ ] Tratar conflito com mensagem operacional, sem quebrar a tela.
- [ ] Cobrir devolução, manutenção, baixa, transferência e apropriação.

### Fase 5 — telas pesadas e experiência

- [ ] Carregar dados em etapas com skeletons por bloco, não uma mensagem única.
- [ ] Evitar montar tabelas completas antes dos filtros e paginação.
- [ ] Cancelar consultas obsoletas quando projeto ou filtro mudar.
- [ ] Liberar câmera, streams e URLs de objetos ao fechar modais.
- [ ] Garantir teclado, rolagem e viewport em celulares e tablets.

### Fase 6 — exportação, importação e sincronização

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
