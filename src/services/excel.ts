import { getDB, uid } from "@/db/db";
import type {
  Categoria,
  Empresa,
  Equipe,
  EquipeMembro,
  Funcionario,
  Local,
  Movimentacao,
  Produto,
  Projeto,
  Unidade,
} from "@/types";
import { normalizar } from "@/utils/format";
import { validarIntegridadeManutencoes } from "@/services/equipamentos/manutencao-integridade";

/**
 * Importação da representação tabular do projeto.
 *
 * Regra central:
 * - Excel representa dados do projeto e pode recriá-lo.
 * - O projeto de destino é explícito.
 * - Registros do projeto de destino são SUBSTITUÍDOS, não mesclados.
 * - IDs da planilha são preservados.
 * - Categorias e unidades são catálogos globais e são mesclados por ID.
 *
 * Isso é importante para o domínio de equipamentos: deixar registros antigos
 * de equipes/estoques junto com os IDs da planilha pode fazer o estado do
 * equipamento resolver a equipe "Almoxarifado" errada e produzir erros como
 * "BAIXA deve partir do Almoxarifado ou da Manutenção".
 */

export const TABELAS_IMPORTACAO = [
  "projetos",
  "categorias",
  "categorias_equipamentos",
  "unidades",
  "empresas",
  "funcionarios",
  "locais",
  "produtos",
  "movimentacoes",
  "equipes",
  "equipe_membros",
  "arquivos",
  "equipamentos",
  "estoque_equipamentos",
  "apropriacoes",
  "movimentacoes_equipamentos",
  "configuracoes",
  "documentos",
  "documento_itens",
  "documento_referencias",
  "inventarios",
  "inventario_itens",
  "inteligencia_acoes",
  "manutencoes_equipamentos",
  "manutencao_documentos",
  "apropriacoes_financeiras_equipamentos",
  "consumos_equipamentos",
  "regras_consumo_equipamentos",
  "perfis_parametros_custos",
  "substituicoes_equipamentos",
  "biometrias_faciais",
  "clientes_face_api",
] as const;

const ABA_PARA_TABELA: Record<string, string> = {
  // Nomes canônicos usados pela exportação atual.
  PROJETOS: "projetos",
  CATEGORIAS: "categorias",
  CATEGORIAS_EQUIPAMENTOS: "categorias_equipamentos",
  UNIDADES: "unidades",
  EMPRESAS: "empresas",
  FUNCIONARIOS: "funcionarios",
  LOCAIS: "locais",
  PRODUTOS: "produtos",
  MOVIMENTACOES: "movimentacoes",
  EQUIPES: "equipes",
  EQUIPE_MEMBROS: "equipe_membros",
  ARQUIVOS: "arquivos",
  EQUIPAMENTOS: "equipamentos",
  ESTOQUE_EQUIPAMENTOS: "estoque_equipamentos",
  APROPRIACOES: "apropriacoes",
  MOVIMENTACOES_EQUIPAMENTOS: "movimentacoes_equipamentos",
  CONFIGURACOES: "configuracoes",
  DOCUMENTOS: "documentos",
  DOCUMENTO_ITENS: "documento_itens",
  DOCUMENTO_REFERENCIAS: "documento_referencias",
  INVENTARIOS: "inventarios",
  INVENTARIO_ITENS: "inventario_itens",
  INTELIGENCIA_ACOES: "inteligencia_acoes",
  MANUTENCOES_EQUIPAMENTOS: "manutencoes_equipamentos",
  MANUTENCAO_DOCUMENTOS: "manutencao_documentos",
  APROPRIACOES_FIN_EQUIP: "apropriacoes_financeiras_equipamentos",
  CONSUMOS_EQUIPAMENTOS: "consumos_equipamentos",
  REGRAS_CONSUMO_EQUIPAMENTOS: "regras_consumo_equipamentos",
  PERFIS_PARAMETROS_CUSTOS: "perfis_parametros_custos",
  SUBSTITUICOES_EQUIPAMENTOS: "substituicoes_equipamentos",
  BIOMETRIAS_FACIAIS: "biometrias_faciais",
  CLIENTES_FACE_API: "clientes_face_api",

  // Nomes produzidos pela versão anterior do exportador.
  PROJETO: "projetos",
  "CAT. EQUIPAMENTOS": "categorias_equipamentos",
  "MEMBROS EQUIPES": "equipe_membros",
  "ESTOQUE EQUIP.": "estoque_equipamentos",
  "MOV. EQUIPAMENTOS": "movimentacoes_equipamentos",
  "ITENS DOCUMENTOS": "documento_itens",
  "REF. DOCUMENTOS": "documento_referencias",
  "ITENS INVENTÁRIO": "inventario_itens",
  "APROPRIAÇÕES FINANCEIRAS": "apropriacoes_financeiras_equipamentos",
  CONSUMOS: "consumos_equipamentos",
  "REGRAS DE CONSUMO": "regras_consumo_equipamentos",
  "PERFIS DE PARÂMETROS": "perfis_parametros_custos",
  INTELIGÊNCIA: "inteligencia_acoes",
  MANUTENÇÕES: "manutencoes_equipamentos",
  "DOCUMENTOS DE MANUTENÇÃO": "manutencao_documentos",
};

const TABELAS_GLOBAIS = new Set(["categorias", "unidades"]);

type Linha = Record<string, unknown>;

export interface DatasetImportado {
  projetos: Projeto[];
  categorias: Categoria[];
  unidades: Unidade[];
  empresas: Empresa[];
  funcionarios: Funcionario[];
  locais: Local[];
  produtos: Produto[];
  equipes: Equipe[];
  equipeMembros: EquipeMembro[];
  movimentacoes: Movimentacao[];

  /**
   * Todas as tabelas reconhecidas. As linhas são mantidas com os campos
   * originais para que módulos novos não sejam descartados pela importação.
   */
  tabelas: Record<string, Linha[]>;
  contagens: Record<string, number>;
  problemas: string[];
  compatibilizado?: {
    idsGerados: number;
    catalogosReutilizados: number;
  };
}

const S = (valor: unknown): string =>
  valor === undefined || valor === null ? "" : String(valor).trim();

const B = (valor: unknown): boolean => {
  if (typeof valor === "boolean") return valor;

  const s = S(valor).toUpperCase();

  return ["1", "SIM", "TRUE", "VERDADEIRO", "ATIVO", "S", "YES"].includes(s);
};

const N = (valor: unknown): number => {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : 0;
  }

  const s = S(valor)
    .replace(/\s/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");

  const numero = Number(s);
  return Number.isFinite(numero) ? numero : 0;
};

const D = (valor: unknown): string => {
  if (valor instanceof Date) {
    return valor.toISOString();
  }

  if (typeof valor === "number") {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(epoch.getTime() + valor * 86_400_000);

    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }

  const s = S(valor);

  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);

  if (br) {
    return `${br[3]}-${br[2]}-${br[1]}`;
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s;
  }

  return "";
};

const CAMPOS_JSON = new Set([
  "modulos",
  "documentos",
  "estoque",
  "inventario",
  "seguranca",
  "face_api",
  "equipamentos",
  "scopes",
  "regras_origem_ids",
  "regras_substituto_ids",
]);

const CAMPOS_BOOLEANOS = new Set([
  "ativo",
  "habilitado",
  "exigir_na_entrada",
  "exigir_na_saida",
  "exigir_na_transferencia",
  "exigir_na_devolucao",
  "exigir_no_ajuste",
  "permitir_estoque_negativo",
  "permitir_ajustes",
  "exigir_justificativa_ajuste",
  "permitir_inventario_parcial",
  "exigir_responsavel",
  "ajustar_automaticamente",
]);

function normalizarValorCampo(campo: string, valor: unknown): unknown {
  const nome = campo.toLowerCase();

  if (valor === "" || valor === undefined) {
    return null;
  }

  if (CAMPOS_JSON.has(nome) && typeof valor === "string") {
    try {
      return JSON.parse(valor);
    } catch {
      return valor;
    }
  }

  if (CAMPOS_BOOLEANOS.has(nome)) {
    return B(valor);
  }

  return valor;
}

const ROTULOS_IMPORTACAO: Record<string, string> = {
  "ID do sistema": "id",
  "ID projeto": "projeto_id",
  Código: "codigo",
  Nome: "nome",
  Descrição: "descricao",
  "ID empresa": "empresa_id",
  Empresa: "empresa",
  "ID funcionário": "funcionario_id",
  Funcionário: "funcionario",
  "ID encarregado": "encarregado_id",
  Encarregado: "encarregado",
  "ID equipe": "equipe_id",
  Equipe: "equipe",
  "ID equipe raiz": "equipe_raiz_id",
  "Equipe raiz": "equipe_raiz",
  "ID produto": "produto_id",
  Produto: "produto",
  "ID categoria": "categoria_id",
  Categoria: "categoria",
  "ID unidade": "unidade_id",
  Unidade: "unidade",
  "ID local": "local_id",
  Local: "local",
  "ID local destino": "local_destino_id",
  "Local destino": "local_destino",
  Observação: "observacao",
  Observações: "observacoes",
  Matrícula: "matricula",
  CPF: "cpf",
  Função: "funcao",
  Marca: "marca",
  Modelo: "modelo",
  "Estoque mínimo": "estoque_minimo",
  Sinal: "sinal",
  "ID documento": "documento_id",
  "ID item documento": "documento_item_id",
  Número: "numero",
  Série: "serie",
  "Data emissão": "data_emissao",
  "Data entrada": "data_entrada",
  "Valor total": "valor_total",
  "Valor unitário": "valor_unitario",
  "ID documento relacionado": "documento_referenciado_id",
  "Tipo de relação": "tipo_relacao",
  "ID inventário": "inventario_id",
  "Quantidade sistema": "quantidade_sistema",
  "Quantidade contada": "quantidade_contada",
  Patrimônio: "patrimonio",
  Serial: "serial",
  Identificação: "identificacao",
  Devolvido: "devolvido",
  Baixado: "baixado",
  "Tipo de controle": "tipo_controle",
  "ID estoque equipamento": "estoque_equipamento_id",
  "Tipo origem": "tipo_origem",
  "ID origem": "origem_id",
  "Tipo destino": "tipo_destino",
  "ID destino": "destino_id",
  "Documento de referência": "referencia_documento",
  "MIME type": "mime_type",
  "Tamanho (bytes)": "tamanho",
  "Nome original": "nome_original",
  "Chave de armazenamento": "chave_r2",
  "Casas decimais": "casas_decimais",
  Fator: "fator",
  "Custo unitário": "custo_unitario",
  "Custo total": "custo_total",
  "ID perfil": "perfil_id",
  Versão: "versao",
  Ativo: "ativo",
  "ID estoque origem": "estoque_origem_id",
  "ID equipamento origem": "equipamento_origem_id",
  "ID estoque substituto": "estoque_substituto_id",
  "ID equipamento substituto": "equipamento_substituto_id",
  "ID movimentação devolução": "movimentacao_devolucao_id",
  "ID movimentação entrada": "movimentacao_entrada_id",
  "IDs regras de origem": "regras_origem_ids",
  "IDs regras do substituto": "regras_substituto_ids",
  "Nome de exibição": "display_name",
  "Client ID": "client_id",
  "Chave da API": "api_key",
  Escopos: "scopes",
};

function snakeCaseCabecalho(campo: string): string {
  return campo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizarCabecalhoImportacao(
  campo: unknown,
  nomeAba: string,
  indice: number,
  ocorrenciaStatus = 0,
): string {
  const bruto = S(campo);
  if (!bruto) return `coluna_${indice + 1}`;

  // Rótulos ambíguos precisam ser resolvidos pelo contexto antes de
  // aceitarmos o nome "Status" como um campo interno.
  //
  // - CATEGORIAS/UNIDADES exportam o campo booleano `ativo` com o rótulo
  //   legado "Status".
  // - ESTOQUE_EQUIPAMENTOS possui historicamente duas colunas "Status":
  //   `status` e `ativo`.
  if (bruto === "Status") {
    const aba = normalizarNomeAba(nomeAba);

    if (["CATEGORIAS", "UNIDADES"].includes(aba)) {
      return "ativo";
    }

    if (aba === "ESTOQUE_EQUIPAMENTOS") {
      return ocorrenciaStatus === 0 ? "status" : "ativo";
    }
  }

  // Rótulo não ambíguo usado pelo exportador corrigido.
  if (bruto === "Ativo") return "ativo";

  // Aceita também planilhas já exportadas com os nomes internos do banco.
  const canonico = bruto.toLowerCase();
  if (/^[a-z_][a-z0-9_]*$/.test(canonico)) {
    return canonico;
  }

  return ROTULOS_IMPORTACAO[bruto] ?? snakeCaseCabecalho(bruto);
}

type PlanilhaImportacao = {
  SheetNames: string[];
  Sheets: Record<string, import("xlsx").WorkSheet | undefined>;
};

function lerAba(XLSX: typeof import("xlsx"), workbook: PlanilhaImportacao, nomeAba: string): Linha[] {
  const worksheet = workbook.Sheets[nomeAba];

  if (!worksheet) {
    return [];
  }

  const primeiraLinha =
    XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: "",
      raw: true,
    })[0] ?? [];

  let ocorrenciaStatus = 0;
  const cabecalhos = primeiraLinha.map((campo, indice) => {
    const ehStatusLegado =
      S(campo) === "Status" && normalizarNomeAba(nomeAba) === "ESTOQUE_EQUIPAMENTOS";
    const mapeado = normalizarCabecalhoImportacao(
      campo,
      nomeAba,
      indice,
      ehStatusLegado ? ocorrenciaStatus : 0,
    );
    if (ehStatusLegado) ocorrenciaStatus += 1;
    return mapeado;
  });

  const linhas = XLSX.utils.sheet_to_json<Linha>(worksheet, {
    header: cabecalhos,
    range: 1,
    defval: "",
    raw: true,
  });

  return linhas
    .map((linha) => {
      const resultado: Linha = {};

      for (const [campo, valor] of Object.entries(linha)) {
        const chave = S(campo).toLowerCase();

        if (!chave) continue;

        resultado[chave] = normalizarValorCampo(chave, valor);
      }

      return resultado;
    })
    .filter((linha) => Object.values(linha).some((valor) => valor !== null && valor !== ""));
}

function normalizarNomeAba(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

function obterAba(XLSX: typeof import("xlsx"), workbook: PlanilhaImportacao, tabela: string): Linha[] {
  const candidatos = new Set<string>([
    normalizarNomeAba(tabela),
    ...Object.entries(ABA_PARA_TABELA)
      .filter(([, tabelaInterna]) => tabelaInterna === tabela)
      .map(([nome]) => normalizarNomeAba(nome)),
  ]);

  const nomeEncontrado = workbook.SheetNames.find((nome: string) =>
    candidatos.has(normalizarNomeAba(nome)),
  );

  return nomeEncontrado ? lerAba(XLSX, workbook, nomeEncontrado) : [];
}

function projetoDeLinha(linha: Linha): Projeto {
  return {
    id: S(linha["id"]) || uid(),
    codigo: S(linha["codigo"]),
    nome: S(linha["nome"]) || S(linha["codigo"]) || "Projeto importado",
    empresa_id: S(linha["empresa_id"]) || null,
    status: (S(linha["status"]).toUpperCase() || "ATIVO") as Projeto["status"],
    data_inicio: D(linha["data_inicio"]) || null,
    data_fim: D(linha["data_fim"]) || null,
    observacao: S(linha["observacao"]) || null,
  };
}

function categoriaDeLinha(linha: Linha): Categoria {
  return {
    id: S(linha["id"]) || uid(),
    nome: S(linha["nome"]),
    ativo: B(linha["ativo"]),
  };
}

function unidadeDeLinha(linha: Linha): Unidade {
  return {
    id: S(linha["id"]) || uid(),
    sigla: S(linha["sigla"]),
    descricao: S(linha["descricao"]),
    ativo: B(linha["ativo"]),
  };
}

function empresaDeLinha(linha: Linha): Empresa {
  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    nome: S(linha["nome"]),
    tipo: (S(linha["tipo"]).toUpperCase().startsWith("PR")
      ? "PROPRIA"
      : S(linha["tipo"]).toUpperCase().startsWith("FO")
        ? "FORNECEDOR"
        : "TERCEIRA") as Empresa["tipo"],
    ativo: B(linha["ativo"]),
  };
}

function funcionarioDeLinha(linha: Linha): Funcionario {
  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    matricula: S(linha["matricula"]) || null,
    cpf: S(linha["cpf"]).replace(/\D/g, "") || null,
    nome: S(linha["nome"]),
    funcao: S(linha["funcao"]) || null,
    encarregado_id: S(linha["encarregado_id"]) || null,
    empresa_id: S(linha["empresa_id"]) || null,
    equipe_raiz_id: S(linha["equipe_raiz_id"]) || null,
    status: (S(linha["status"]).toUpperCase() === "INATIVO"
      ? "INATIVO"
      : "ATIVO") as Funcionario["status"],
  };
}

function localDeLinha(linha: Linha): Local {
  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    codigo: S(linha["codigo"]) || null,
    nome: S(linha["nome"]),
    local_pai_id: S(linha["local_pai_id"]) || null,
    ativo: B(linha["ativo"]),
  };
}

function produtoDeLinha(linha: Linha): Produto {
  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    codigo: S(linha["codigo"]) || null,
    nome: S(linha["nome"]),
    descricao: S(linha["descricao"]) || null,
    categoria_id: S(linha["categoria_id"]) || null,
    unidade_id: S(linha["unidade_id"]) || null,
    marca: S(linha["marca"]) || null,
    modelo: S(linha["modelo"]) || null,
    estoque_minimo: N(linha["estoque_minimo"]),
    ativo: B(linha["ativo"]),
  };
}

function equipeDeLinha(linha: Linha): Equipe {
  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    nome: S(linha["nome"]),
    descricao: S(linha["descricao"]) || null,
    ativo: B(linha["ativo"]),
    estoque_segregado: B(linha["estoque_segregado"]),
  };
}

function equipeMembroDeLinha(linha: Linha): EquipeMembro {
  return {
    id: S(linha["id"]) || uid(),
    equipe_id: S(linha["equipe_id"]),
    funcionario_id: S(linha["funcionario_id"]),
  };
}

function movimentacaoDeLinha(linha: Linha): Movimentacao {
  const quantidadeOriginal = N(linha["quantidade"]);
  const sinalInformado = N(linha["sinal"]);
  const sinal =
    sinalInformado === -1 || sinalInformado === 1
      ? (sinalInformado as 1 | -1)
      : quantidadeOriginal < 0
        ? -1
        : 1;

  return {
    id: S(linha["id"]) || uid(),
    projeto_id: S(linha["projeto_id"]),
    data: D(linha["data"]),
    tipo: (S(linha["tipo"]).toUpperCase() || "SAIDA") as Movimentacao["tipo"],
    produto_id: S(linha["produto_id"]),
    quantidade: Math.abs(quantidadeOriginal),
    sinal,
    funcionario_id: S(linha["funcionario_id"]) || null,
    encarregado_id: S(linha["encarregado_id"]) || null,
    empresa_id: S(linha["empresa_id"]) || null,
    local_id: S(linha["local_id"]) || null,
    observacao: S(linha["observacao"]) || null,
    equipe_id: S(linha["equipe_id"]),
    ...(S(linha["local_destino_id"]) ? { local_destino_id: S(linha["local_destino_id"]) } : {}),
    ...(S(linha["movimentacao_origem_id"])
      ? { movimentacao_origem_id: S(linha["movimentacao_origem_id"]) }
      : {}),
    ...(S(linha["documento_id"]) ? { documento_id: S(linha["documento_id"]) } : {}),
    ...(S(linha["documento_item_id"]) ? { documento_item_id: S(linha["documento_item_id"]) } : {}),
  };
}

function validarDuplicados(problemas: string[], tabelas: Record<string, Linha[]>): void {
  for (const [tabela, linhas] of Object.entries(tabelas)) {
    const ids = new Set<string>();

    for (const linha of linhas) {
      const id = S(linha["id"]);

      if (!id) continue;

      if (ids.has(id)) {
        problemas.push(`${tabela}: ID duplicado ${id}`);
      }

      ids.add(id);
    }
  }
}

const TABELAS_PROJETO_DIRETO = [
  "categorias_equipamentos",
  "empresas",
  "funcionarios",
  "locais",
  "produtos",
  "movimentacoes",
  "equipes",
  "arquivos",
  "equipamentos",
  "estoque_equipamentos",
  "movimentacoes_equipamentos",
  "configuracoes",
  "documentos",
  "documento_referencias",
  "inventarios",
  "inteligencia_acoes",
  "manutencoes_equipamentos",
  "manutencao_documentos",
  "apropriacoes_financeiras_equipamentos",
  "consumos_equipamentos",
  "regras_consumo_equipamentos",
  "perfis_parametros_custos",
  "substituicoes_equipamentos",
  "biometrias_faciais",
  "clientes_face_api",
] as const;

function validarEscopoProjeto(
  problemas: string[],
  tabelas: Record<string, Linha[]>,
  projetoId: string,
): void {
  for (const tabela of TABELAS_PROJETO_DIRETO) {
    for (const [index, linha] of (tabelas[tabela] ?? []).entries()) {
      const registroProjetoId = S(linha["projeto_id"]);
      if (registroProjetoId !== projetoId) {
        problemas.push(`${tabela}[${index}]: projeto_id deve ser ${projetoId}`);
      }
    }
  }
}

/**
 * Compatibilidade com exportações feitas antes da regra de encerramento por
 * vínculo existir. Nessas planilhas, alguns equipamentos alugados ou
 * emprestados podem aparecer com uma movimentação BAIXA. Ao importar o
 * próprio projeto, preservamos o histórico, mas corrigimos o significado
 * operacional para DEVOLUCAO_FORNECEDOR antes da validação e da gravação.
 *
 * A regra continua sendo rigorosa nas novas movimentações: a migração só
 * acontece no importador e somente quando o vínculo do estoque é conhecido
 * como não próprio.
 */
function migrarBaixasLegadasDeEquipamentosNaoProprios(tabelas: Record<string, Linha[]>): {
  tabelas: Record<string, Linha[]>;
  migradas: number;
} {
  const estoques = new Map(
    (tabelas["estoque_equipamentos"] ?? []).map((linha) => [S(linha["id"]), linha]),
  );
  let migradas = 0;

  const movimentacoes = (tabelas["movimentacoes_equipamentos"] ?? []).map((linha) => {
    if (S(linha["tipo"]).toUpperCase() !== "BAIXA") return linha;

    const estoque = estoques.get(S(linha["estoque_equipamento_id"]));
    const vinculo = normalizar(S(estoque?.["vinculo"]));
    const vinculoNaoProprio = ["ALUGADO", "EMPRESTIMO"].includes(vinculo);

    if (!estoque || !vinculoNaoProprio) return linha;

    migradas += 1;
    const observacaoAtual = S(linha["observacoes"]);
    const observacaoMigracao =
      "Compatibilidade de importação: baixa histórica convertida em devolução ao fornecedor.";

    return {
      ...linha,
      tipo: "DEVOLUCAO_FORNECEDOR",
      tipo_origem: "EQUIPE",
      tipo_destino: "EMPRESA",
      destino_id: S(estoque["empresa_id"]) || linha["destino_id"],
      observacoes: observacaoAtual
        ? `${observacaoAtual} ${observacaoMigracao}`
        : observacaoMigracao,
    };
  });

  return {
    tabelas: { ...tabelas, movimentacoes_equipamentos: movimentacoes },
    migradas,
  };
}

function serializarEstavel(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(serializarEstavel).join(",")}]`;
  if (valor && typeof valor === "object") {
    const objeto = valor as Record<string, unknown>;
    return `{${Object.keys(objeto)
      .sort()
      .map((chave) => `${JSON.stringify(chave)}:${serializarEstavel(objeto[chave])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valor);
}

export async function verificarCompatibilidadeImportacao(dataset: DatasetImportado): Promise<{
  compativel: boolean;
  motivo?: string;
}> {
  const projeto = dataset.projetos[0];
  if (!projeto?.id) {
    return { compativel: false, motivo: "A planilha não possui um projeto com ID válido." };
  }

  if (dataset.problemas.length > 0) {
    return { compativel: false, motivo: "A planilha possui inconsistências estruturais." };
  }

  try {
    await validarConflitosInterprojetos(dataset.tabelas, projeto.id, true);
    return { compativel: true };
  } catch (error) {
    return {
      compativel: false,
      motivo: error instanceof Error ? error.message : "Existe conflito com dados já armazenados.",
    };
  }
}

async function validarConflitosInterprojetos(
  tabelas: Record<string, Linha[]>,
  projetoDestinoId: string,
  importacaoExterna: boolean,
): Promise<void> {
  const db = getDB();

  if (importacaoExterna && (await db.projetos.get(projetoDestinoId))) {
    throw new Error(
      `O projeto ${projetoDestinoId} já existe neste dispositivo. A importação externa foi bloqueada para impedir substituição acidental de outro projeto.`,
    );
  }

  const verificarTabela = async (tabela: string) => {
    if (!getDB().tables.some((item) => item.name === tabela)) return;
    const existentes = (await db.table(tabela).toArray()) as Linha[];
    const porId = new Map(existentes.map((item) => [S(item["id"]), item]));

    for (const linha of tabelas[tabela] ?? []) {
      const id = S(linha["id"]);
      if (!id) continue;
      const existente = porId.get(id);
      if (!existente) continue;

      const projetoExistente = S(existente["projeto_id"]);
      if (projetoExistente !== projetoDestinoId) {
        throw new Error(
          `Conflito interprojetos: ${tabela} com ID ${id} já pertence ao projeto ${projetoExistente}. A importação foi bloqueada para proteger esse projeto.`,
        );
      }
    }
  };

  for (const tabela of TABELAS_PROJETO_DIRETO) {
    await verificarTabela(tabela);
  }

  const relacionamentos: Array<[string, string, string]> = [
    ["equipe_membros", "equipe_id", "equipes"],
    ["documento_itens", "documento_id", "documentos"],
    ["inventario_itens", "inventario_id", "inventarios"],
    ["apropriacoes", "estoque_equipamento_id", "estoque_equipamentos"],
  ];

  for (const [tabela, campoPai, tabelaPai] of relacionamentos) {
    if (!getDB().tables.some((item) => item.name === tabela)) continue;
    const pais = new Map(
      ((await db.table(tabelaPai).toArray()) as Linha[]).map((item) => [
        S(item["id"]),
        S(item["projeto_id"]),
      ]),
    );
    const existentes = (await db.table(tabela).toArray()) as Linha[];
    const idsNovos = new Set((tabelas[tabela] ?? []).map((item) => S(item["id"])).filter(Boolean));
    for (const existente of existentes) {
      const id = S(existente["id"]);
      if (!idsNovos.has(id)) continue;
      const projetoPai = pais.get(S(existente[campoPai]));
      if (projetoPai !== projetoDestinoId) {
        throw new Error(
          `Conflito interprojetos: ${tabela} com ID ${id} está ligado ao projeto ${projetoPai}. A importação foi bloqueada.`,
        );
      }
    }
  }

  for (const tabela of TABELAS_GLOBAIS) {
    const existentes = (await db.table(tabela).toArray()) as Linha[];
    const porId = new Map(existentes.map((item) => [S(item["id"]), item]));
    for (const linha of tabelas[tabela] ?? []) {
      const id = S(linha["id"]);
      const existente = porId.get(id);
      if (!id || !existente) continue;
      if (serializarEstavel(existente) !== serializarEstavel(linha)) {
        throw new Error(
          `Conflito no catálogo global “${tabela}”: o ID ${id} já existe com conteúdo diferente. A importação foi bloqueada.`,
        );
      }
    }
  }
}

function validarReferencias(problemas: string[], tabelas: Record<string, Linha[]>): void {
  const ids = (tabela: string) =>
    new Set((tabelas[tabela] ?? []).map((linha) => S(linha["id"])).filter(Boolean));

  const produtos = ids("produtos");
  const funcionarios = ids("funcionarios");
  const empresas = ids("empresas");
  const equipes = ids("equipes");
  const locais = ids("locais");
  const equipamentos = ids("equipamentos");
  const estoquesEquipamentos = ids("estoque_equipamentos");
  const estoquesEquipamentosPorId = new Map(
    (tabelas["estoque_equipamentos"] ?? []).map((linha) => [S(linha["id"]), linha]),
  );
  const documentos = ids("documentos");
  const documentoItens = ids("documento_itens");
  const inventarios = ids("inventarios");
  const manutencoes = ids("manutencoes_equipamentos");
  const movimentacoesEquipamentos = ids("movimentacoes_equipamentos");
  const movimentacoesMateriais = ids("movimentacoes");
  const unidades = ids("unidades");
  const categoriasEquipamentos = ids("categorias_equipamentos");
  const regrasConsumo = ids("regras_consumo_equipamentos");

  for (const [index, linha] of (tabelas["movimentacoes"] ?? []).entries()) {
    if (!produtos.has(S(linha["produto_id"]))) {
      problemas.push(`movimentacoes[${index}]: produto_id inexistente`);
    }

    if (S(linha["funcionario_id"]) && !funcionarios.has(S(linha["funcionario_id"]))) {
      problemas.push(`movimentacoes[${index}]: funcionario_id inexistente`);
    }

    if (S(linha["empresa_id"]) && !empresas.has(S(linha["empresa_id"]))) {
      problemas.push(`movimentacoes[${index}]: empresa_id inexistente`);
    }

    if (S(linha["equipe_id"]) && !equipes.has(S(linha["equipe_id"]))) {
      problemas.push(`movimentacoes[${index}]: equipe_id inexistente`);
    }

    if (S(linha["local_id"]) && !locais.has(S(linha["local_id"]))) {
      problemas.push(`movimentacoes[${index}]: local_id inexistente`);
    }

    if (S(linha["local_destino_id"]) && !locais.has(S(linha["local_destino_id"]))) {
      problemas.push(`movimentacoes[${index}]: local_destino_id inexistente`);
    }

    if (S(linha["documento_id"]) && !documentos.has(S(linha["documento_id"]))) {
      problemas.push(`movimentacoes[${index}]: documento_id inexistente`);
    }

    if (S(linha["documento_item_id"]) && !documentoItens.has(S(linha["documento_item_id"]))) {
      problemas.push(`movimentacoes[${index}]: documento_item_id inexistente`);
    }

    if (
      S(linha["movimentacao_origem_id"]) &&
      !movimentacoesMateriais.has(S(linha["movimentacao_origem_id"]))
    ) {
      problemas.push(`movimentacoes[${index}]: movimentacao_origem_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["equipamentos"] ?? []).entries()) {
    if (S(linha["categoria_id"]) && !categoriasEquipamentos.has(S(linha["categoria_id"]))) {
      problemas.push(`equipamentos[${index}]: categoria_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["estoque_equipamentos"] ?? []).entries()) {
    if (!equipamentos.has(S(linha["equipamento_id"]))) {
      problemas.push(`estoque_equipamentos[${index}]: equipamento_id inexistente`);
    }

    if (!empresas.has(S(linha["empresa_id"]))) {
      problemas.push(`estoque_equipamentos[${index}]: empresa_id inexistente`);
    }

    if (S(linha["equipe_id"]) && !equipes.has(S(linha["equipe_id"]))) {
      problemas.push(`estoque_equipamentos[${index}]: equipe_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["movimentacoes_equipamentos"] ?? []).entries()) {
    if (!estoquesEquipamentos.has(S(linha["estoque_equipamento_id"]))) {
      problemas.push(`movimentacoes_equipamentos[${index}]: estoque_equipamento_id inexistente`);
    }

    const tipo = S(linha["tipo"]).toUpperCase();
    const origem = S(linha["tipo_origem"]).toUpperCase();
    const destino = S(linha["tipo_destino"]).toUpperCase();
    const origemId = S(linha["origem_id"]);
    const destinoId = S(linha["destino_id"]);
    const estoque = estoquesEquipamentosPorId.get(S(linha["estoque_equipamento_id"]));
    const vinculo = normalizar(S(estoque?.["vinculo"]));

    if (
      ![
        "ENTRADA",
        "SAIDA",
        "DEVOLUCAO",
        "TRANSFERENCIA",
        "SINALIZAR_MANUTENCAO",
        "MANUTENCAO",
        "ENVIO",
        "RETIRADA_MANUTENCAO",
        "RETORNO_MANUTENCAO",
        "BAIXA",
        "DEVOLUCAO_FORNECEDOR",
        "REENTRADA",
      ].includes(tipo)
    ) {
      problemas.push(`movimentacoes_equipamentos[${index}]: tipo inválido (${tipo})`);
      continue;
    }

    if (!["EMPRESA", "EQUIPE", "FUNCIONARIO"].includes(origem)) {
      problemas.push(`movimentacoes_equipamentos[${index}]: tipo_origem inválido (${origem})`);
    }

    if (!["EMPRESA", "EQUIPE", "FUNCIONARIO"].includes(destino)) {
      problemas.push(`movimentacoes_equipamentos[${index}]: tipo_destino inválido (${destino})`);
    }

    if (origem && origemId) {
      const existe =
        origem === "EMPRESA"
          ? empresas.has(origemId)
          : origem === "EQUIPE"
            ? equipes.has(origemId)
            : funcionarios.has(origemId);
      if (!existe) problemas.push(`movimentacoes_equipamentos[${index}]: origem_id inexistente`);
    } else {
      problemas.push(`movimentacoes_equipamentos[${index}]: origem e origem_id são obrigatórios`);
    }

    if (destino && destinoId) {
      const existe =
        destino === "EMPRESA"
          ? empresas.has(destinoId)
          : destino === "EQUIPE"
            ? equipes.has(destinoId)
            : funcionarios.has(destinoId);
      if (!existe) problemas.push(`movimentacoes_equipamentos[${index}]: destino_id inexistente`);
    } else {
      problemas.push(`movimentacoes_equipamentos[${index}]: destino e destino_id são obrigatórios`);
    }
    if (tipo === "BAIXA") {
      if (vinculo !== "PROPRIO") {
        problemas.push(
          `movimentacoes_equipamentos[${index}]: BAIXA só é permitida para equipamentos próprios; equipamentos alugados ou emprestados devem ser devolvidos ao fornecedor`,
        );
      }
      if (origem !== "EQUIPE") {
        problemas.push(`movimentacoes_equipamentos[${index}]: BAIXA deve partir de uma equipe`);
      }

      const equipesAlmox = (tabelas["equipes"] ?? []).filter(
        (equipe) => normalizar(S(equipe["nome"])) === "ALMOXARIFADO",
      );
      const equipesManutencao = (tabelas["equipes"] ?? []).filter(
        (equipe) => normalizar(S(equipe["nome"])) === "MANUTENCAO",
      );

      const idsPermitidos = new Set([
        ...equipesAlmox.map((equipe) => S(equipe["id"])),
        ...equipesManutencao.map((equipe) => S(equipe["id"])),
      ]);

      if (!idsPermitidos.has(origemId)) {
        problemas.push(
          `movimentacoes_equipamentos[${index}]: BAIXA deve partir do Almoxarifado ou da Manutenção`,
        );
      }

      if (destino !== "EMPRESA" || !empresas.has(destinoId)) {
        problemas.push(
          `movimentacoes_equipamentos[${index}]: BAIXA deve ter uma empresa como destino`,
        );
      }
    }

    if (tipo === "ENTRADA" && (origem !== "EMPRESA" || destino !== "EQUIPE")) {
      problemas.push(`movimentacoes_equipamentos[${index}]: ENTRADA deve ser Empresa → Equipe`);
    }

    if (tipo === "SAIDA" && (origem !== "EQUIPE" || destino !== "FUNCIONARIO")) {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: SAIDA deve ser Almoxarifado → Funcionário`,
      );
    }

    if (tipo === "DEVOLUCAO" && (origem !== "FUNCIONARIO" || destino !== "EQUIPE")) {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: DEVOLUCAO deve ser Funcionário → Equipe`,
      );
    }

    if (
      tipo === "TRANSFERENCIA" &&
      (origem !== "FUNCIONARIO" || destino !== "FUNCIONARIO" || origemId === destinoId)
    ) {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: TRANSFERENCIA deve ser Funcionário → Funcionário com participantes diferentes`,
      );
    }

    if (tipo === "RETORNO_MANUTENCAO" && destino !== "EQUIPE") {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: RETORNO_MANUTENCAO deve retornar para uma equipe`,
      );
    }

    if (tipo === "DEVOLUCAO_FORNECEDOR" && (origem !== "EQUIPE" || destino !== "EMPRESA")) {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: DEVOLUCAO_FORNECEDOR deve ser Equipe → Empresa`,
      );
    }
    if (tipo === "DEVOLUCAO_FORNECEDOR" && vinculo === "PROPRIO") {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: DEVOLUCAO_FORNECEDOR não é permitida para equipamentos próprios; use BAIXA`,
      );
    }
    if (
      (tipo === "BAIXA" || tipo === "DEVOLUCAO_FORNECEDOR") &&
      destino === "EMPRESA" &&
      estoque &&
      destinoId !== S(estoque["empresa_id"])
    ) {
      problemas.push(
        `movimentacoes_equipamentos[${index}]: o destino deve ser a empresa proprietária do registro de estoque`,
      );
    }
  }

  for (const [index, linha] of (tabelas["apropriacoes"] ?? []).entries()) {
    if (!estoquesEquipamentos.has(S(linha["estoque_equipamento_id"]))) {
      problemas.push(`apropriacoes[${index}]: estoque_equipamento_id inexistente`);
    }

    if (!funcionarios.has(S(linha["funcionario_id"]))) {
      problemas.push(`apropriacoes[${index}]: funcionario_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["substituicoes_equipamentos"] ?? []).entries()) {
    const referencias: Array<[string, Set<string>]> = [
      ["estoque_origem_id", estoquesEquipamentos],
      ["estoque_substituto_id", estoquesEquipamentos],
      ["equipamento_origem_id", equipamentos],
      ["equipamento_substituto_id", equipamentos],
      ["movimentacao_devolucao_id", movimentacoesEquipamentos],
      ["movimentacao_entrada_id", movimentacoesEquipamentos],
    ];

    for (const [campo, conjunto] of referencias) {
      if (!conjunto.has(S(linha[campo]))) {
        problemas.push(`substituicoes_equipamentos[${index}]: ${campo} inexistente`);
      }
    }

    for (const campo of ["regras_origem_ids", "regras_substituto_ids"]) {
      const valores = Array.isArray(linha[campo]) ? linha[campo] : [];
      for (const valor of valores) {
        if (!regrasConsumo.has(S(valor))) {
          problemas.push(`substituicoes_equipamentos[${index}]: ${campo} contém regra inexistente`);
        }
      }
    }
  }

  for (const [index, linha] of (tabelas["documento_itens"] ?? []).entries()) {
    if (!documentos.has(S(linha["documento_id"]))) {
      problemas.push(`documento_itens[${index}]: documento_id inexistente`);
    }

    if (S(linha["produto_id"]) && !produtos.has(S(linha["produto_id"]))) {
      problemas.push(`documento_itens[${index}]: produto_id inexistente`);
    }

    if (S(linha["equipe_destino_id"]) && !equipes.has(S(linha["equipe_destino_id"]))) {
      problemas.push(`documento_itens[${index}]: equipe_destino_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["inventario_itens"] ?? []).entries()) {
    if (!inventarios.has(S(linha["inventario_id"]))) {
      problemas.push(`inventario_itens[${index}]: inventario_id inexistente`);
    }

    if (!produtos.has(S(linha["produto_id"]))) {
      problemas.push(`inventario_itens[${index}]: produto_id inexistente`);
    }

    if (S(linha["equipe_id"]) && !equipes.has(S(linha["equipe_id"]))) {
      problemas.push(`inventario_itens[${index}]: equipe_id inexistente`);
    }
  }

  for (const [index, linha] of (tabelas["manutencoes_equipamentos"] ?? []).entries()) {
    if (!estoquesEquipamentos.has(S(linha["estoque_equipamento_id"]))) {
      problemas.push(`manutencoes_equipamentos[${index}]: estoque_equipamento_id inexistente`);
    }

    if (!equipamentos.has(S(linha["equipamento_id"]))) {
      problemas.push(`manutencoes_equipamentos[${index}]: equipamento_id inexistente`);
    }

    if (S(linha["empresa_id"]) && !empresas.has(S(linha["empresa_id"]))) {
      problemas.push(`manutencoes_equipamentos[${index}]: empresa_id inexistente`);
    }
  }

  validarIntegridadeManutencoes(
    tabelas["manutencoes_equipamentos"] ?? [],
    tabelas["movimentacoes_equipamentos"] ?? [],
    (mensagem) => problemas.push(mensagem),
  );

  for (const [index, linha] of (tabelas["regras_consumo_equipamentos"] ?? []).entries()) {
    if (!equipamentos.has(S(linha["equipamento_id"]))) {
      problemas.push(`regras_consumo_equipamentos[${index}]: equipamento_id inexistente`);
    }

    if (!produtos.has(S(linha["produto_id"]))) {
      problemas.push(`regras_consumo_equipamentos[${index}]: produto_id inexistente`);
    }

    if (
      !unidades.has(S(linha["unidade_base_id"])) ||
      !unidades.has(S(linha["unidade_consumo_id"]))
    ) {
      problemas.push(`regras_consumo_equipamentos[${index}]: unidade de referência inexistente`);
    }
  }

  void manutencoes;
}

export async function compatibilizarDataset(dataset: DatasetImportado): Promise<DatasetImportado> {
  if (dataset.projetos.length !== 1) {
    throw new Error("A planilha precisa conter exatamente um projeto para ser compatibilizada.");
  }

  const projetoOrigem = dataset.projetos[0];
  if (!projetoOrigem) {
    throw new Error("A planilha não contém um projeto válido.");
  }

  // Usa as entidades tipadas para preencher IDs que eventualmente não vieram
  // na planilha. As abas avançadas continuam sendo preservadas integralmente.
  const tabelas: Record<string, Linha[]> = Object.fromEntries(
    TABELAS_IMPORTACAO.map((tabela) => [
      tabela,
      (dataset.tabelas[tabela] ?? []).map((linha) => ({ ...linha })),
    ]),
  );

  tabelas["projetos"] = dataset.projetos.map((item) => ({ ...item }) as Linha);
  tabelas["categorias"] = dataset.categorias.map((item) => ({ ...item }) as Linha);
  tabelas["unidades"] = dataset.unidades.map((item) => ({ ...item }) as Linha);
  tabelas["empresas"] = dataset.empresas.map((item) => ({ ...item }) as Linha);
  tabelas["funcionarios"] = dataset.funcionarios.map((item) => ({ ...item }) as Linha);
  tabelas["locais"] = dataset.locais.map((item) => ({ ...item }) as Linha);
  tabelas["produtos"] = dataset.produtos.map((item) => ({ ...item }) as Linha);
  tabelas["equipes"] = dataset.equipes.map((item) => ({ ...item }) as Linha);
  tabelas["equipe_membros"] = dataset.equipeMembros.map((item) => ({ ...item }) as Linha);
  tabelas["movimentacoes"] = dataset.movimentacoes.map((item) => ({ ...item }) as Linha);

  const mapas = new Map<string, Map<string, string>>();
  let idsGerados = 0;
  let catalogosReutilizados = 0;

  const criarMapa = (tabela: string) => {
    const mapa = new Map<string, string>();
    mapas.set(tabela, mapa);
    return mapa;
  };

  const mapearIds = (tabela: string, linhas: Linha[]) => {
    const mapa = criarMapa(tabela);
    for (const linha of linhas) {
      const antigo = S(linha["id"]);
      if (antigo) {
        if (mapa.has(antigo)) continue;
        mapa.set(antigo, uid());
        idsGerados += 1;
        continue;
      }

      // Arquivos antigos podem ter linhas sem ID. Atribuímos o ID antes de
      // remapear as relações para que a própria linha também fique estável.
      const gerado = uid();
      linha["id"] = gerado;
      mapa.set(gerado, gerado);
      idsGerados += 1;
    }
    return mapa;
  };

  const projetoIds = mapearIds("projetos", tabelas["projetos"]);
  const novoProjetoId = projetoIds.get(S(projetoOrigem.id)) ?? uid();
  if (!projetoIds.has(S(projetoOrigem.id))) {
    projetoIds.set(S(projetoOrigem.id), novoProjetoId);
    idsGerados += 1;
  }

  const tabelasProjeto = TABELAS_PROJETO_DIRETO;
  for (const tabela of tabelasProjeto) {
    mapearIds(tabela, tabelas[tabela] ?? []);
  }

  const tabelasRelacionadas = [
    "equipe_membros",
    "apropriacoes",
    "documento_itens",
    "documento_referencias",
    "inventario_itens",
  ];
  for (const tabela of tabelasRelacionadas) {
    mapearIds(tabela, tabelas[tabela] ?? []);
  }

  // Todos os registros avançados também têm identidade própria.
  for (const tabela of ["manutencao_documentos", "apropriacoes_financeiras_equipamentos"]) {
    mapearIds(tabela, tabelas[tabela] ?? []);
  }

  for (const tabela of ["substituicoes_equipamentos", "clientes_face_api"]) {
    mapearIds(tabela, tabelas[tabela] ?? []);
  }

  // Perfis possuem duas identidades: o registro da versão e a família do perfil.
  const perfilIds = mapearIds(
    "perfis_parametros_custos",
    tabelas["perfis_parametros_custos"] ?? [],
  );
  const perfilFamiliaIds = new Map<string, string>();
  for (const linha of tabelas["perfis_parametros_custos"] ?? []) {
    const antigo = S(linha["perfil_id"]);
    if (antigo && !perfilFamiliaIds.has(antigo)) {
      perfilFamiliaIds.set(antigo, uid());
      idsGerados += 1;
    }
  }

  // Catálogos globais: reutiliza o registro existente por identidade humana.
  const db = getDB();
  const categoriasExistentes = (await db.categorias.toArray()) as unknown as Linha[];
  const unidadesExistentes = (await db.unidades.toArray()) as unknown as Linha[];
  const categoriasPorNome = new Map(
    categoriasExistentes.map((item) => [normalizar(S(item["nome"])), S(item["id"])]),
  );
  const unidadesPorSigla = new Map(
    unidadesExistentes.map((item) => [normalizar(S(item["sigla"])), S(item["id"])]),
  );

  const categoriasMap = criarMapa("categorias");
  for (const linha of tabelas["categorias"] ?? []) {
    const antigo = S(linha["id"]);
    if (!antigo) continue;
    const chave = normalizar(S(linha["nome"]));
    const existente = chave ? categoriasPorNome.get(chave) : undefined;
    if (existente) {
      categoriasMap.set(antigo, existente);
      catalogosReutilizados += 1;
    } else {
      categoriasMap.set(antigo, uid());
      idsGerados += 1;
    }
  }

  const unidadesMap = criarMapa("unidades");
  for (const linha of tabelas["unidades"] ?? []) {
    const antigo = S(linha["id"]);
    if (!antigo) continue;
    const chave = normalizar(S(linha["sigla"]));
    const existente = chave ? unidadesPorSigla.get(chave) : undefined;
    if (existente) {
      unidadesMap.set(antigo, existente);
      catalogosReutilizados += 1;
    } else {
      unidadesMap.set(antigo, uid());
      idsGerados += 1;
    }
  }

  const novoId = (tabela: string, antigo: unknown): string => {
    const valor = S(antigo);
    if (!valor) return "";
    return mapas.get(tabela)?.get(valor) ?? valor;
  };

  const projetoId = (antigo: unknown): string => {
    const valor = S(antigo);
    return projetoIds.get(valor) ?? novoProjetoId;
  };

  const remapDireto = (tabela: string) => {
    tabelas[tabela] = (tabelas[tabela] ?? []).map((linha) => ({
      ...linha,
      id: novoId(tabela, linha["id"]),
      projeto_id: projetoId(linha["projeto_id"]),
    }));
  };

  for (const tabela of tabelasProjeto) remapDireto(tabela);

  tabelas["projetos"] = (tabelas["projetos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("projetos", linha["id"]),
    ...(S(linha["empresa_id"])
      ? { empresa_id: novoId("empresas", linha["empresa_id"]) }
      : { empresa_id: null }),
  }));

  tabelas["categorias"] = (tabelas["categorias"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("categorias", linha["id"]),
  }));

  tabelas["unidades"] = (tabelas["unidades"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("unidades", linha["id"]),
  }));

  tabelas["empresas"] = tabelas["empresas"].map((linha) => ({
    ...linha,
    id: novoId("empresas", linha["id"]),
    projeto_id: novoProjetoId,
  }));

  tabelas["funcionarios"] = tabelas["funcionarios"].map((linha) => ({
    ...linha,
    id: novoId("funcionarios", linha["id"]),
    projeto_id: novoProjetoId,
    empresa_id: S(linha["empresa_id"]) ? novoId("empresas", linha["empresa_id"]) : null,
    encarregado_id: S(linha["encarregado_id"])
      ? novoId("funcionarios", linha["encarregado_id"])
      : null,
    equipe_raiz_id: S(linha["equipe_raiz_id"]) ? novoId("equipes", linha["equipe_raiz_id"]) : null,
  }));

  tabelas["biometrias_faciais"] = (tabelas["biometrias_faciais"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("biometrias_faciais", linha["id"]),
    projeto_id: novoProjetoId,
    funcionario_id: novoId("funcionarios", linha["funcionario_id"]),
  }));

  tabelas["locais"] = tabelas["locais"].map((linha) => ({
    ...linha,
    id: novoId("locais", linha["id"]),
    projeto_id: novoProjetoId,
    local_pai_id: S(linha["local_pai_id"]) ? novoId("locais", linha["local_pai_id"]) : null,
  }));

  tabelas["produtos"] = tabelas["produtos"].map((linha) => ({
    ...linha,
    id: novoId("produtos", linha["id"]),
    projeto_id: novoProjetoId,
    categoria_id: S(linha["categoria_id"]) ? novoId("categorias", linha["categoria_id"]) : null,
    unidade_id: S(linha["unidade_id"]) ? novoId("unidades", linha["unidade_id"]) : null,
  }));

  tabelas["equipes"] = tabelas["equipes"].map((linha) => ({
    ...linha,
    id: novoId("equipes", linha["id"]),
    projeto_id: novoProjetoId,
  }));

  tabelas["movimentacoes"] = tabelas["movimentacoes"].map((linha) => ({
    ...linha,
    id: novoId("movimentacoes", linha["id"]),
    projeto_id: novoProjetoId,
    produto_id: novoId("produtos", linha["produto_id"]),
    funcionario_id: S(linha["funcionario_id"])
      ? novoId("funcionarios", linha["funcionario_id"])
      : null,
    encarregado_id: S(linha["encarregado_id"])
      ? novoId("funcionarios", linha["encarregado_id"])
      : null,
    empresa_id: S(linha["empresa_id"]) ? novoId("empresas", linha["empresa_id"]) : null,
    local_id: S(linha["local_id"]) ? novoId("locais", linha["local_id"]) : null,
    local_destino_id: S(linha["local_destino_id"])
      ? novoId("locais", linha["local_destino_id"])
      : undefined,
    equipe_id: novoId("equipes", linha["equipe_id"]),
    documento_id: S(linha["documento_id"])
      ? novoId("documentos", linha["documento_id"])
      : undefined,
    documento_item_id: S(linha["documento_item_id"])
      ? novoId("documento_itens", linha["documento_item_id"])
      : undefined,
    movimentacao_origem_id: S(linha["movimentacao_origem_id"])
      ? novoId("movimentacoes", linha["movimentacao_origem_id"])
      : undefined,
  }));

  tabelas["equipe_membros"] = (tabelas["equipe_membros"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("equipe_membros", linha["id"]),
    equipe_id: novoId("equipes", linha["equipe_id"]),
    funcionario_id: novoId("funcionarios", linha["funcionario_id"]),
  }));

  tabelas["equipamentos"] = (tabelas["equipamentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("equipamentos", linha["id"]),
    projeto_id: novoProjetoId,
    categoria_id: novoId("categorias_equipamentos", linha["categoria_id"]),
  }));

  tabelas["estoque_equipamentos"] = (tabelas["estoque_equipamentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("estoque_equipamentos", linha["id"]),
    projeto_id: novoProjetoId,
    equipamento_id: novoId("equipamentos", linha["equipamento_id"]),
    empresa_id: novoId("empresas", linha["empresa_id"]),
    equipe_id: S(linha["equipe_id"]) ? novoId("equipes", linha["equipe_id"]) : null,
  }));

  tabelas["substituicoes_equipamentos"] = (tabelas["substituicoes_equipamentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("substituicoes_equipamentos", linha["id"]),
    projeto_id: novoProjetoId,
    estoque_origem_id: novoId("estoque_equipamentos", linha["estoque_origem_id"]),
    equipamento_origem_id: novoId("equipamentos", linha["equipamento_origem_id"]),
    estoque_substituto_id: novoId("estoque_equipamentos", linha["estoque_substituto_id"]),
    equipamento_substituto_id: novoId("equipamentos", linha["equipamento_substituto_id"]),
    movimentacao_devolucao_id: novoId("movimentacoes_equipamentos", linha["movimentacao_devolucao_id"]),
    movimentacao_entrada_id: novoId("movimentacoes_equipamentos", linha["movimentacao_entrada_id"]),
    regras_origem_ids: Array.isArray(linha["regras_origem_ids"])
      ? linha["regras_origem_ids"].map((id) => novoId("regras_consumo_equipamentos", id))
      : [],
    regras_substituto_ids: Array.isArray(linha["regras_substituto_ids"])
      ? linha["regras_substituto_ids"].map((id) => novoId("regras_consumo_equipamentos", id))
      : [],
  }));

  tabelas["clientes_face_api"] = (tabelas["clientes_face_api"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("clientes_face_api", linha["id"]),
    projeto_id: novoProjetoId,
  }));

  tabelas["apropriacoes"] = (tabelas["apropriacoes"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("apropriacoes", linha["id"]),
    estoque_equipamento_id: novoId("estoque_equipamentos", linha["estoque_equipamento_id"]),
    funcionario_id: novoId("funcionarios", linha["funcionario_id"]),
  }));

  tabelas["movimentacoes_equipamentos"] = (tabelas["movimentacoes_equipamentos"] ?? []).map(
    (linha) => {
      const tipoOrigem = S(linha["tipo_origem"]).toUpperCase();
      const tipoDestino = S(linha["tipo_destino"]).toUpperCase();
      const mapaParticipante = (tipo: string) =>
        tipo === "EMPRESA" ? "empresas" : tipo === "EQUIPE" ? "equipes" : "funcionarios";

      return {
        ...linha,
        id: novoId("movimentacoes_equipamentos", linha["id"]),
        projeto_id: novoProjetoId,
        estoque_equipamento_id: novoId("estoque_equipamentos", linha["estoque_equipamento_id"]),
        origem_id: novoId(mapaParticipante(tipoOrigem), linha["origem_id"]),
        destino_id: novoId(mapaParticipante(tipoDestino), linha["destino_id"]),
      };
    },
  );

  tabelas["configuracoes"] = (tabelas["configuracoes"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("configuracoes", linha["id"]),
    projeto_id: novoProjetoId,
  }));

  tabelas["documentos"] = (tabelas["documentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("documentos", linha["id"]),
    projeto_id: novoProjetoId,
    empresa_id: S(linha["empresa_id"]) ? novoId("empresas", linha["empresa_id"]) : null,
  }));

  tabelas["documento_itens"] = (tabelas["documento_itens"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("documento_itens", linha["id"]),
    documento_id: novoId("documentos", linha["documento_id"]),
    produto_id: S(linha["produto_id"]) ? novoId("produtos", linha["produto_id"]) : null,
    equipe_destino_id: S(linha["equipe_destino_id"])
      ? novoId("equipes", linha["equipe_destino_id"])
      : null,
  }));

  tabelas["documento_referencias"] = (tabelas["documento_referencias"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("documento_referencias", linha["id"]),
    projeto_id: novoProjetoId,
    documento_id: novoId("documentos", linha["documento_id"]),
    documento_referenciado_id: novoId("documentos", linha["documento_referenciado_id"]),
  }));

  tabelas["inventarios"] = (tabelas["inventarios"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("inventarios", linha["id"]),
    projeto_id: novoProjetoId,
    equipe_id: S(linha["equipe_id"]) ? novoId("equipes", linha["equipe_id"]) : null,
    responsavel_id: S(linha["responsavel_id"])
      ? novoId("funcionarios", linha["responsavel_id"])
      : null,
  }));

  tabelas["inventario_itens"] = (tabelas["inventario_itens"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("inventario_itens", linha["id"]),
    inventario_id: novoId("inventarios", linha["inventario_id"]),
    produto_id: novoId("produtos", linha["produto_id"]),
    equipe_id: novoId("equipes", linha["equipe_id"]),
  }));

  tabelas["manutencoes_equipamentos"] = (tabelas["manutencoes_equipamentos"] ?? []).map(
    (linha) => ({
      ...linha,
      id: novoId("manutencoes_equipamentos", linha["id"]),
      projeto_id: novoProjetoId,
      estoque_equipamento_id: novoId("estoque_equipamentos", linha["estoque_equipamento_id"]),
      equipamento_id: novoId("equipamentos", linha["equipamento_id"]),
      empresa_id: S(linha["empresa_id"]) ? novoId("empresas", linha["empresa_id"]) : null,
      movimento_sinalizacao_id: S(linha["movimento_sinalizacao_id"])
        ? novoId("movimentacoes_equipamentos", linha["movimento_sinalizacao_id"])
        : null,
      movimento_envio_id: S(linha["movimento_envio_id"])
        ? novoId("movimentacoes_equipamentos", linha["movimento_envio_id"])
        : null,
      movimento_retorno_id: S(linha["movimento_retorno_id"])
        ? novoId("movimentacoes_equipamentos", linha["movimento_retorno_id"])
        : null,
    }),
  );

  tabelas["manutencao_documentos"] = (tabelas["manutencao_documentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("manutencao_documentos", linha["id"]),
    projeto_id: novoProjetoId,
    manutencao_id: novoId("manutencoes_equipamentos", linha["manutencao_id"]),
    documento_id: novoId("documentos", linha["documento_id"]),
  }));

  tabelas["apropriacoes_financeiras_equipamentos"] = (
    tabelas["apropriacoes_financeiras_equipamentos"] ?? []
  ).map((linha) => ({
    ...linha,
    id: novoId("apropriacoes_financeiras_equipamentos", linha["id"]),
    projeto_id: novoProjetoId,
    documento_id: novoId("documentos", linha["documento_id"]),
    documento_item_id: S(linha["documento_item_id"])
      ? novoId("documento_itens", linha["documento_item_id"])
      : null,
    manutencao_id: S(linha["manutencao_id"])
      ? novoId("manutencoes_equipamentos", linha["manutencao_id"])
      : null,
    estoque_equipamento_id: novoId("estoque_equipamentos", linha["estoque_equipamento_id"]),
    equipamento_id: novoId("equipamentos", linha["equipamento_id"]),
  }));

  tabelas["consumos_equipamentos"] = (tabelas["consumos_equipamentos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("consumos_equipamentos", linha["id"]),
    projeto_id: novoProjetoId,
    movimentacao_id: novoId("movimentacoes", linha["movimentacao_id"]),
    estoque_equipamento_id: novoId("estoque_equipamentos", linha["estoque_equipamento_id"]),
    equipamento_id: novoId("equipamentos", linha["equipamento_id"]),
    unidade_id: S(linha["unidade_id"]) ? novoId("unidades", linha["unidade_id"]) : null,
  }));

  tabelas["regras_consumo_equipamentos"] = (tabelas["regras_consumo_equipamentos"] ?? []).map(
    (linha) => ({
      ...linha,
      id: novoId("regras_consumo_equipamentos", linha["id"]),
      projeto_id: novoProjetoId,
      equipamento_id: novoId("equipamentos", linha["equipamento_id"]),
      estoque_equipamento_id: S(linha["estoque_equipamento_id"])
        ? novoId("estoque_equipamentos", linha["estoque_equipamento_id"])
        : null,
      produto_id: novoId("produtos", linha["produto_id"]),
      unidade_base_id: novoId("unidades", linha["unidade_base_id"]),
      unidade_consumo_id: novoId("unidades", linha["unidade_consumo_id"]),
    }),
  );

  tabelas["perfis_parametros_custos"] = (tabelas["perfis_parametros_custos"] ?? []).map(
    (linha) => ({
      ...linha,
      id: novoId("perfis_parametros_custos", linha["id"]),
      perfil_id: perfilFamiliaIds.get(S(linha["perfil_id"])) ?? uid(),
      projeto_id: novoProjetoId,
    }),
  );

  tabelas["inteligencia_acoes"] = (tabelas["inteligencia_acoes"] ?? []).map((linha) => {
    const origem = S(linha["origem"]).toUpperCase();
    const tabelaReferencia =
      origem === "VIGIA" ? "equipamentos" : origem === "INVENTARIO" ? "inventarios" : "produtos";

    return {
      ...linha,
      id: novoId("inteligencia_acoes", linha["id"]),
      projeto_id: novoProjetoId,
      produto_id: S(linha["produto_id"]) ? novoId("produtos", linha["produto_id"]) : null,
      equipe_id: S(linha["equipe_id"]) ? novoId("equipes", linha["equipe_id"]) : null,
      referencia_id: S(linha["referencia_id"])
        ? novoId(tabelaReferencia, linha["referencia_id"])
        : null,
    };
  });

  tabelas["arquivos"] = (tabelas["arquivos"] ?? []).map((linha) => ({
    ...linha,
    id: novoId("arquivos", linha["id"]),
    projeto_id: novoProjetoId,
  }));

  Object.assign(tabelas, migrarBaixasLegadasDeEquipamentosNaoProprios(tabelas).tabelas);

  const projetos = tabelas["projetos"].map((linha) => projetoDeLinha(linha));
  const categorias = tabelas["categorias"].map((linha) => categoriaDeLinha(linha));
  const unidades = tabelas["unidades"].map((linha) => unidadeDeLinha(linha));
  const empresas = tabelas["empresas"].map((linha) => empresaDeLinha(linha));
  const funcionarios = tabelas["funcionarios"].map((linha) => funcionarioDeLinha(linha));
  const locais = tabelas["locais"].map((linha) => localDeLinha(linha));
  const produtos = tabelas["produtos"].map((linha) => produtoDeLinha(linha));
  const equipes = tabelas["equipes"].map((linha) => equipeDeLinha(linha));
  const equipeMembros = tabelas["equipe_membros"].map((linha) => equipeMembroDeLinha(linha));
  const movimentacoes = tabelas["movimentacoes"].map((linha) => movimentacaoDeLinha(linha));

  const problemas: string[] = [];
  if (projetos.length !== 1) {
    problemas.push(`A planilha deve conter exatamente 1 projeto. Encontrados: ${projetos.length}.`);
  } else if (projetos[0]) {
    validarEscopoProjeto(problemas, tabelas, projetos[0].id);
  }
  validarDuplicados(problemas, tabelas);
  validarReferencias(problemas, tabelas);

  return {
    projetos,
    categorias,
    unidades,
    empresas,
    funcionarios,
    locais,
    produtos,
    equipes,
    equipeMembros,
    movimentacoes,
    tabelas,
    contagens: Object.fromEntries(
      TABELAS_IMPORTACAO.map((tabela) => [tabela, (tabelas[tabela] ?? []).length]),
    ),
    problemas,
    compatibilizado: { idsGerados, catalogosReutilizados },
  };
}

export async function lerArquivo(buffer: ArrayBuffer): Promise<DatasetImportado> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, {
    cellDates: true,
  });

  const tabelas: Record<string, Linha[]> = {};

  for (const tabela of TABELAS_IMPORTACAO) {
    tabelas[tabela] = obterAba(XLSX, workbook, tabela);
  }

  Object.assign(tabelas, migrarBaixasLegadasDeEquipamentosNaoProprios(tabelas).tabelas);

  const problemas: string[] = [];

  const projetos = (tabelas["projetos"] ?? []).map(projetoDeLinha);

  const categorias = (tabelas["categorias"] ?? []).map(categoriaDeLinha);

  const unidades = (tabelas["unidades"] ?? []).map(unidadeDeLinha);

  const empresas = (tabelas["empresas"] ?? []).map(empresaDeLinha);

  const funcionarios = (tabelas["funcionarios"] ?? []).map(funcionarioDeLinha);

  const locais = (tabelas["locais"] ?? []).map(localDeLinha);

  const produtos = (tabelas["produtos"] ?? []).map(produtoDeLinha);

  const equipes = (tabelas["equipes"] ?? []).map(equipeDeLinha);

  const equipeMembros = (tabelas["equipe_membros"] ?? []).map(equipeMembroDeLinha);

  const movimentacoes = (tabelas["movimentacoes"] ?? []).map(movimentacaoDeLinha);

  if (projetos.length !== 1) {
    problemas.push(`A planilha deve conter exatamente 1 projeto. Encontrados: ${projetos.length}.`);
  } else {
    const projeto = projetos[0];
    if (projeto) {
      validarEscopoProjeto(problemas, tabelas, projeto.id);
    }
  }

  validarDuplicados(problemas, tabelas);
  validarReferencias(problemas, tabelas);

  const nomesEmpresas = new Map<string, number>();
  for (const empresa of empresas) {
    const chave = normalizar(empresa.nome);
    nomesEmpresas.set(chave, (nomesEmpresas.get(chave) ?? 0) + 1);
  }

  const duplicidadesEmpresas = [...nomesEmpresas.values()].filter(
    (quantidade) => quantidade > 1,
  ).length;

  if (duplicidadesEmpresas > 0) {
    problemas.push(`Empresas: ${duplicidadesEmpresas} possível(is) duplicidade(s) por nome`);
  }

  const nomesProdutos = new Map<string, number>();
  for (const produto of produtos) {
    const chave = normalizar(produto.nome);
    nomesProdutos.set(chave, (nomesProdutos.get(chave) ?? 0) + 1);
  }

  const duplicidadesProdutos = [...nomesProdutos.values()].filter(
    (quantidade) => quantidade > 1,
  ).length;

  if (duplicidadesProdutos > 0) {
    problemas.push(`Produtos: ${duplicidadesProdutos} possível(is) duplicidade(s) por nome`);
  }

  return {
    projetos,
    categorias,
    unidades,
    empresas,
    funcionarios,
    locais,
    produtos,
    equipes,
    equipeMembros,
    movimentacoes,
    tabelas,
    contagens: Object.fromEntries(
      TABELAS_IMPORTACAO.map((tabela) => [tabela, (tabelas[tabela] ?? []).length]),
    ),
    problemas,
  };
}

type RegistroComId = { id?: unknown };

/**
 * Mantém o tipo da entidade recebida. O importador trabalha com entidades
 * tipadas (Produto, Equipe, Equipamento, etc.) e também com linhas dinâmicas
 * das abas novas. Não convertemos as entidades tipadas para Record<string,
 * unknown>, pois isso provoca TS2345 no strict mode.
 */
function comProjeto<T extends object>(linhas: T[], projetoId: string): T[] {
  return linhas.map((linha) => {
    if (Object.prototype.hasOwnProperty.call(linha, "projeto_id")) {
      return { ...linha, projeto_id: projetoId } as T;
    }

    return linha;
  });
}

/** Extrai IDs sem exigir que a entidade tenha index signature. */
function idsDosRegistros<T extends RegistroComId>(linhas: T[]): Set<string> {
  return new Set(linhas.map((linha) => S(linha.id)).filter(Boolean));
}

/**
 * Grava uma tabela cujo nome é resolvido em runtime. O cast fica isolado
 * neste boundary porque Dexie não consegue inferir o tipo da tabela a partir
 * de uma string dinâmica. As entidades tipadas continuam intactas no resto
 * do fluxo.
 */
async function bulkPutTabela(tabela: string, linhas: Linha[]): Promise<void> {
  if (linhas.length === 0) return;

  const db = getDB();
  await db.table(tabela).bulkPut(linhas as never[]);
}

async function apagarFilhosPorIds(tabela: string, campo: string, ids: Set<string>): Promise<void> {
  if (ids.size === 0) return;

  const db = getDB();
  const registros = await db.table(tabela).toArray();

  const removerIds = registros
    .filter((registro: Linha) => ids.has(S(registro[campo])))
    .map((registro: Linha) => S(registro["id"]))
    .filter(Boolean);

  if (removerIds.length > 0) {
    await db.table(tabela).bulkDelete(removerIds);
  }
}

/**
 * Substitui integralmente o conteúdo do projeto ativo.
 *
 * Esta é a correção mais importante em relação ao importador anterior:
 * não fazemos mais bulkPut por cima do projeto existente. Antes de gravar
 * a planilha, removemos os registros antigos do projeto e suas relações
 * sem projeto_id (apropriações, itens de documentos, itens de inventário
 * e membros de equipe).
 */
export async function salvarDataset(dataset: DatasetImportado, projetoId?: string): Promise<void> {
  const projetoOrigem = dataset.projetos[0];

  if (!projetoOrigem) {
    throw new Error("A planilha não contém um projeto para importar.");
  }

  if (dataset.problemas.length > 0) {
    throw new Error(
      `A planilha possui inconsistências e não pode ser importada:\n• ${dataset.problemas.join(
        "\n• ",
      )}`,
    );
  }

  const destinoId = projetoId || projetoOrigem.id;

  if (!destinoId) {
    throw new Error("Não foi possível determinar o projeto de destino.");
  }

  const db = getDB();

  /*
   * O projeto de destino pode existir com IDs diferentes dos dados
   * presentes na planilha. Isso é normal quando usamos a planilha para
   * carregar um projeto em um projeto ativo.
   */
  const projetoDestino: Projeto = {
    ...projetoOrigem,
    id: destinoId,
  };

  const empresas = comProjeto(
    dataset.empresas.map((linha) => ({ ...linha })),
    destinoId,
  );

  const funcionarios = comProjeto(
    dataset.funcionarios.map((funcionario) => {
      const linhaOriginal = (dataset.tabelas["funcionarios"] ?? []).find(
        (linha) => S(linha["id"]) === funcionario.id,
      );
      // Mantém campos do registro que não fazem parte do formulário básico
      // (por exemplo, hash/salt/iterações do PIN) durante a substituição.
      return { ...(linhaOriginal ?? {}), ...funcionario };
    }),
    destinoId,
  );

  const locais = comProjeto(
    dataset.locais.map((linha) => ({ ...linha })),
    destinoId,
  );

  const produtos = comProjeto(
    dataset.produtos.map((linha) => ({ ...linha })),
    destinoId,
  );

  const equipes = comProjeto(
    dataset.equipes.map((linha) => ({ ...linha })),
    destinoId,
  );

  const categoriasEquipamentos = comProjeto(
    dataset.tabelas["categorias_equipamentos"] ?? [],
    destinoId,
  );

  const arquivos = comProjeto(dataset.tabelas["arquivos"] ?? [], destinoId);

  const equipamentos = comProjeto(dataset.tabelas["equipamentos"] ?? [], destinoId);

  const estoqueEquipamentos = comProjeto(dataset.tabelas["estoque_equipamentos"] ?? [], destinoId);

  const movimentacoesEquipamentos = comProjeto(
    dataset.tabelas["movimentacoes_equipamentos"] ?? [],
    destinoId,
  );

  const configuracoes = comProjeto(dataset.tabelas["configuracoes"] ?? [], destinoId);

  const documentos = comProjeto(dataset.tabelas["documentos"] ?? [], destinoId);

  const documentoReferencias = comProjeto(
    dataset.tabelas["documento_referencias"] ?? [],
    destinoId,
  );

  const inventarios = comProjeto(dataset.tabelas["inventarios"] ?? [], destinoId);

  const inteligenciaAcoes = comProjeto(dataset.tabelas["inteligencia_acoes"] ?? [], destinoId);

  const manutencoes = comProjeto(dataset.tabelas["manutencoes_equipamentos"] ?? [], destinoId);

  const manutencaoDocumentos = comProjeto(
    dataset.tabelas["manutencao_documentos"] ?? [],
    destinoId,
  );

  const apropriacoesFinanceiras = comProjeto(
    dataset.tabelas["apropriacoes_financeiras_equipamentos"] ?? [],
    destinoId,
  );

  const consumosEquipamentos = comProjeto(
    dataset.tabelas["consumos_equipamentos"] ?? [],
    destinoId,
  );

  const regrasConsumo = comProjeto(dataset.tabelas["regras_consumo_equipamentos"] ?? [], destinoId);

  const perfisCustos = comProjeto(dataset.tabelas["perfis_parametros_custos"] ?? [], destinoId);

  const substituicoes = comProjeto(dataset.tabelas["substituicoes_equipamentos"] ?? [], destinoId);

  const biometriasFaciais = comProjeto(dataset.tabelas["biometrias_faciais"] ?? [], destinoId);

  const clientesFaceApi = comProjeto(dataset.tabelas["clientes_face_api"] ?? [], destinoId);

  const movimentacoes = comProjeto(
    dataset.movimentacoes.map((item) => ({ ...item })),
    destinoId,
  );

  const equipeMembros = dataset.equipeMembros.map((item) => ({
    ...item,
  }));

  const apropriacoes = (dataset.tabelas["apropriacoes"] ?? []).map((linha) => ({ ...linha }));

  const documentoItens = (dataset.tabelas["documento_itens"] ?? []).map((linha) => ({ ...linha }));

  const inventarioItens = (dataset.tabelas["inventario_itens"] ?? []).map((linha) => ({
    ...linha,
  }));

  /*
   * IDs antigos que precisam ser removidos antes de substituir o projeto.
   */
  const [
    empresasAntigas,
    funcionariosAntigos,
    locaisAntigos,
    produtosAntigos,
    equipesAntigas,
    categoriasEquipamentosAntigas,
    arquivosAntigos,
    equipamentosAntigos,
    estoqueEquipamentosAntigos,
    movimentacoesEquipamentosAntigas,
    configuracoesAntigas,
    documentosAntigos,
    documentoReferenciasAntigas,
    inventariosAntigos,
    inteligenciaAcoesAntigas,
    manutencoesAntigas,
    manutencaoDocumentosAntigos,
    apropriacoesFinanceirasAntigas,
    consumosEquipamentosAntigos,
    regrasConsumoAntigas,
    perfisCustosAntigos,
    substituicoesAntigas,
    biometriasFaciaisAntigas,
    clientesFaceApiAntigos,
    movimentacoesAntigas,
  ] = await Promise.all([
    db.empresas.where("projeto_id").equals(destinoId).toArray(),
    db.funcionarios.where("projeto_id").equals(destinoId).toArray(),
    db.locais.where("projeto_id").equals(destinoId).toArray(),
    db.produtos.where("projeto_id").equals(destinoId).toArray(),
    db.equipes.where("projeto_id").equals(destinoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.arquivos.where("projeto_id").equals(destinoId).toArray(),
    db.equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.estoque_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.movimentacoes_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.configuracoes.where("projeto_id").equals(destinoId).toArray(),
    db.documentos.where("projeto_id").equals(destinoId).toArray(),
    db.documento_referencias.where("projeto_id").equals(destinoId).toArray(),
    db.inventarios.where("projeto_id").equals(destinoId).toArray(),
    db.inteligencia_acoes.where("projeto_id").equals(destinoId).toArray(),
    db.manutencoes_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.manutencao_documentos.where("projeto_id").equals(destinoId).toArray(),
    db.apropriacoes_financeiras_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.consumos_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.regras_consumo_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.perfis_parametros_custos.where("projeto_id").equals(destinoId).toArray(),
    db.substituicoes_equipamentos.where("projeto_id").equals(destinoId).toArray(),
    db.biometrias_faciais.where("projeto_id").equals(destinoId).toArray(),
    db.clientes_face_api.where("projeto_id").equals(destinoId).toArray(),
    db.movimentacoes.where("projeto_id").equals(destinoId).toArray(),
  ]);

  const mesmoProjetoDeOrigem = projetoOrigem.id === destinoId;
  const credenciaisPorFuncionarioId = new Map(
    funcionariosAntigos.map((funcionario) => [funcionario.id, funcionario]),
  );
  const funcionariosComCredenciais = funcionarios.map((funcionario) => {
    const existente = mesmoProjetoDeOrigem
      ? credenciaisPorFuncionarioId.get(funcionario.id)
      : undefined;
    if (!existente) return funcionario;

    const cpfImportado = String(funcionario.cpf ?? "").replace(/\D/g, "");
    const cpfExistente = String(existente.cpf ?? "").replace(/\D/g, "");
    if (cpfImportado && cpfExistente && cpfImportado !== cpfExistente) return funcionario;

    return {
      ...funcionario,
      pin_hash: funcionario.pin_hash ?? existente.pin_hash ?? null,
      pin_salt: funcionario.pin_salt ?? existente.pin_salt ?? null,
      pin_iteracoes: funcionario.pin_iteracoes ?? existente.pin_iteracoes ?? null,
    };
  });

  const clientesFaceApiAntigosPorId = new Map(
    clientesFaceApiAntigos.map((cliente) => [cliente.id, cliente]),
  );
  const clientesFaceApiComChaves = clientesFaceApi
    .map((cliente) => {
      if (!mesmoProjetoDeOrigem) return cliente;
      const existente = clientesFaceApiAntigosPorId.get(String(cliente["id"] ?? ""));
      if (!existente || existente.client_id !== cliente["client_id"]) return cliente;
      return { ...cliente, api_key: cliente["api_key"] || existente.api_key };
    })
    .filter((cliente) => typeof cliente["api_key"] === "string" && cliente["api_key"].length > 0);

  const configuracoesAntigasPorId = new Map(
    configuracoesAntigas.map((configuracao) => [configuracao.id, configuracao]),
  );
  const configuracoesComFaceApi = configuracoes.map((configuracao) => {
    if (!mesmoProjetoDeOrigem) {
      const faceApi = configuracao["face_api"];
      if (!faceApi || typeof faceApi !== "object" || Array.isArray(faceApi)) return configuracao;
      const dadosFaceApi = faceApi as Record<string, unknown>;
      const clientes = (Array.isArray(dadosFaceApi["clientes"]) ? dadosFaceApi["clientes"] : [])
        .filter((cliente) => !!cliente && typeof cliente === "object" &&
          typeof (cliente as Record<string, unknown>)["api_key"] === "string" &&
          String((cliente as Record<string, unknown>)["api_key"]).length > 0);
      const clientIdAtivo = clientes.some(
        (cliente) => (cliente as Record<string, unknown>)["client_id"] === dadosFaceApi["client_id_ativo"],
      ) ? dadosFaceApi["client_id_ativo"] : "";
      return {
        ...configuracao,
        face_api: { ...dadosFaceApi, clientes, client_id_ativo: clientIdAtivo },
      };
    }
    const existente = configuracoesAntigasPorId.get(String(configuracao["id"] ?? ""));
    if (!existente) return configuracao;

    const faceApiNova = configuracao["face_api"];
    const faceApiAnterior = existente.face_api;
    if (
      !faceApiNova || typeof faceApiNova !== "object" || Array.isArray(faceApiNova) ||
      !faceApiAnterior || typeof faceApiAnterior !== "object" || Array.isArray(faceApiAnterior)
    ) {
      return { ...configuracao, face_api: faceApiAnterior };
    }

    const nova = faceApiNova as Record<string, unknown>;
    const anterior = faceApiAnterior as Record<string, unknown>;
    const chavesPorClientId = new Map(
      (Array.isArray(anterior["clientes"]) ? anterior["clientes"] : [])
        .filter((cliente): cliente is Record<string, unknown> => !!cliente && typeof cliente === "object")
        .map((cliente) => [String(cliente["client_id"] ?? ""), cliente["api_key"]]),
    );
    const clientesComChaves = (Array.isArray(nova["clientes"]) ? nova["clientes"] : []).map((cliente) => {
      if (!cliente || typeof cliente !== "object" || Array.isArray(cliente)) return cliente;
      const item = cliente as Record<string, unknown>;
      return {
        ...item,
        api_key: item["api_key"] || chavesPorClientId.get(String(item["client_id"] ?? "")) || "",
      };
    });
    const clientes: unknown[] = mesmoProjetoDeOrigem
      ? clientesComChaves.length
        ? clientesComChaves
        : Array.isArray(anterior["clientes"])
          ? anterior["clientes"]
          : []
      : clientesComChaves.filter(
          (cliente) => !!cliente && typeof cliente === "object" &&
            typeof (cliente as Record<string, unknown>)["api_key"] === "string" &&
            String((cliente as Record<string, unknown>)["api_key"]).length > 0,
        );

    return {
      ...configuracao,
      face_api: {
        ...nova,
        client_id_ativo: clientes.some(
          (cliente) => !!cliente && typeof cliente === "object" &&
            (cliente as Record<string, unknown>)["client_id"] === nova["client_id_ativo"],
        ) ? nova["client_id_ativo"] : anterior["client_id_ativo"] || "",
        clientes,
        subject_ids_autorizados:
          nova["subject_ids_autorizados"] ?? anterior["subject_ids_autorizados"] ?? [],
      },
    };
  });

  const equipesAntigasIds = idsDosRegistros(equipesAntigas);
  const equipesNovasIds = idsDosRegistros(equipes);

  const estoqueAntigoIds = idsDosRegistros(estoqueEquipamentosAntigos);
  const estoqueNovoIds = idsDosRegistros(estoqueEquipamentos);

  const documentosAntigosIds = idsDosRegistros(documentosAntigos);
  const documentosNovosIds = idsDosRegistros(documentos);

  const inventariosAntigosIds = idsDosRegistros(inventariosAntigos);
  const inventariosNovosIds = idsDosRegistros(inventarios);

  /*
   * Todas as tabelas usadas na transação precisam ser incluídas.
   * O banco não possui FK relacional do IndexedDB; a integridade é
   * controlada pelo fluxo de domínio.
   */
  await validarConflitosInterprojetos(dataset.tabelas, destinoId, !projetoId);

  const tabelasTransacao = [
    db.projetos,
    db.categorias,
    db.unidades,
    db.empresas,
    db.funcionarios,
    db.locais,
    db.produtos,
    db.movimentacoes,
    db.equipes,
    db.equipe_membros,
    db.categorias_equipamentos,
    db.arquivos,
    db.equipamentos,
    db.estoque_equipamentos,
    db.apropriacoes,
    db.movimentacoes_equipamentos,
    db.configuracoes,
    db.documentos,
    db.documento_itens,
    db.documento_referencias,
    db.inventarios,
    db.inventario_itens,
    db.inteligencia_acoes,
    db.manutencoes_equipamentos,
    db.manutencao_documentos,
    db.apropriacoes_financeiras_equipamentos,
    db.consumos_equipamentos,
    db.regras_consumo_equipamentos,
    db.perfis_parametros_custos,
    db.substituicoes_equipamentos,
    db.biometrias_faciais,
    db.clientes_face_api,
  ];

  await db.transaction("rw", tabelasTransacao, async () => {
    /*
     * 1. Apaga relações filhas sem projeto_id.
     *
     * Fazemos isso antes dos pais para não deixar apropriações,
     * itens ou membros apontando para registros antigos.
     */
    await apagarFilhosPorIds(
      "equipe_membros",
      "equipe_id",
      new Set([...equipesAntigasIds, ...equipesNovasIds]),
    );

    await apagarFilhosPorIds(
      "apropriacoes",
      "estoque_equipamento_id",
      new Set([...estoqueAntigoIds, ...estoqueNovoIds]),
    );

    await apagarFilhosPorIds(
      "documento_itens",
      "documento_id",
      new Set([...documentosAntigosIds, ...documentosNovosIds]),
    );

    await apagarFilhosPorIds(
      "inventario_itens",
      "inventario_id",
      new Set([...inventariosAntigosIds, ...inventariosNovosIds]),
    );

    /*
     * 2. Remove todo o conteúdo anterior do projeto.
     */
    const apagarPorId = async <T extends RegistroComId>(
      tabela: string,
      registros: T[],
    ): Promise<void> => {
      const ids = idsDosRegistros(registros);

      if (ids.size > 0) {
        await db.table(tabela).bulkDelete([...ids]);
      }
    };

    await apagarPorId("empresas", empresasAntigas);
    await apagarPorId("funcionarios", funcionariosAntigos);
    await apagarPorId("locais", locaisAntigos);
    await apagarPorId("produtos", produtosAntigos);
    await apagarPorId("equipes", equipesAntigas);
    await apagarPorId("categorias_equipamentos", categoriasEquipamentosAntigas);
    await apagarPorId("arquivos", arquivosAntigos);
    await apagarPorId("equipamentos", equipamentosAntigos);
    await apagarPorId("estoque_equipamentos", estoqueEquipamentosAntigos);
    await apagarPorId("movimentacoes_equipamentos", movimentacoesEquipamentosAntigas);
    await apagarPorId("configuracoes", configuracoesAntigas);
    await apagarPorId("documentos", documentosAntigos);
    await apagarPorId("documento_referencias", documentoReferenciasAntigas);
    await apagarPorId("inventarios", inventariosAntigos);
    await apagarPorId("inteligencia_acoes", inteligenciaAcoesAntigas);
    await apagarPorId("manutencoes_equipamentos", manutencoesAntigas);
    await apagarPorId("manutencao_documentos", manutencaoDocumentosAntigos);
    await apagarPorId("apropriacoes_financeiras_equipamentos", apropriacoesFinanceirasAntigas);
    await apagarPorId("consumos_equipamentos", consumosEquipamentosAntigos);
    await apagarPorId("regras_consumo_equipamentos", regrasConsumoAntigas);
    await apagarPorId("perfis_parametros_custos", perfisCustosAntigos);
    await apagarPorId("substituicoes_equipamentos", substituicoesAntigas);
    await apagarPorId("biometrias_faciais", biometriasFaciaisAntigas);
    await apagarPorId("clientes_face_api", clientesFaceApiAntigos);
    await apagarPorId("movimentacoes", movimentacoesAntigas);

    /*
     * 3. Projeto e catálogos globais.
     */
    await db.projetos.put(projetoDestino);

    if (dataset.categorias.length > 0) {
      await db.categorias.bulkPut(dataset.categorias);
    }

    if (dataset.unidades.length > 0) {
      await db.unidades.bulkPut(dataset.unidades);
    }

    /*
     * 4. Pais.
     */
    if (empresas.length > 0) {
      await db.empresas.bulkPut(empresas);
    }

    if (funcionariosComCredenciais.length > 0) {
      await db.funcionarios.bulkPut(funcionariosComCredenciais);
    }

    if (locais.length > 0) {
      await db.locais.bulkPut(locais);
    }

    if (produtos.length > 0) {
      await db.produtos.bulkPut(produtos);
    }

    if (equipes.length > 0) {
      await db.equipes.bulkPut(equipes);
    }

    if (categoriasEquipamentos.length > 0) {
      await bulkPutTabela("categorias_equipamentos", categoriasEquipamentos);
    }

    if (arquivos.length > 0) {
      await bulkPutTabela("arquivos", arquivos);
    }

    if (equipamentos.length > 0) {
      await bulkPutTabela("equipamentos", equipamentos);
    }

    if (estoqueEquipamentos.length > 0) {
      await bulkPutTabela("estoque_equipamentos", estoqueEquipamentos);
    }

    /*
     * 5. Relações e histórico.
     */
    if (equipeMembros.length > 0) {
      await db.equipe_membros.bulkPut(equipeMembros);
    }

    if (apropriacoes.length > 0) {
      await bulkPutTabela("apropriacoes", apropriacoes);
    }

    if (movimentacoes.length > 0) {
      await bulkPutTabela("movimentacoes", movimentacoes);
    }

    if (movimentacoesEquipamentos.length > 0) {
      await bulkPutTabela("movimentacoes_equipamentos", movimentacoesEquipamentos);
    }

    if (configuracoesComFaceApi.length > 0) {
      await bulkPutTabela("configuracoes", configuracoesComFaceApi);
    }

    if (documentos.length > 0) {
      await bulkPutTabela("documentos", documentos);
    }

    if (documentoItens.length > 0) {
      await bulkPutTabela("documento_itens", documentoItens);
    }

    if (documentoReferencias.length > 0) {
      await bulkPutTabela("documento_referencias", documentoReferencias);
    }

    if (inventarios.length > 0) {
      await bulkPutTabela("inventarios", inventarios);
    }

    if (inventarioItens.length > 0) {
      await bulkPutTabela("inventario_itens", inventarioItens);
    }

    if (inteligenciaAcoes.length > 0) {
      await bulkPutTabela("inteligencia_acoes", inteligenciaAcoes);
    }

    if (manutencoes.length > 0) {
      await bulkPutTabela("manutencoes_equipamentos", manutencoes);
    }

    if (manutencaoDocumentos.length > 0) {
      await bulkPutTabela("manutencao_documentos", manutencaoDocumentos);
    }

    if (apropriacoesFinanceiras.length > 0) {
      await bulkPutTabela("apropriacoes_financeiras_equipamentos", apropriacoesFinanceiras);
    }

    if (consumosEquipamentos.length > 0) {
      await bulkPutTabela("consumos_equipamentos", consumosEquipamentos);
    }

    if (regrasConsumo.length > 0) {
      await bulkPutTabela("regras_consumo_equipamentos", regrasConsumo);
    }

    if (perfisCustos.length > 0) {
      await bulkPutTabela("perfis_parametros_custos", perfisCustos);
    }

    if (substituicoes.length > 0) {
      await bulkPutTabela("substituicoes_equipamentos", substituicoes);
    }

    if (biometriasFaciais.length > 0) {
      await bulkPutTabela("biometrias_faciais", biometriasFaciais);
    }

    if (clientesFaceApiComChaves.length > 0) {
      await bulkPutTabela("clientes_face_api", clientesFaceApiComChaves);
    }

    // Verificação pós-gravação ainda dentro da transação. Qualquer divergência
    // lança erro e faz o IndexedDB desfazer toda a importação.
    const verificarQuantidadeProjeto = async (tabela: string, esperado: number) => {
      const registros = (await db.table(tabela).toArray()) as Linha[];
      return registros.filter((item) => S(item["projeto_id"]) === destinoId).length === esperado;
    };

    const verificacoesDiretas: Array<[string, number]> = [
      ["empresas", empresas.length],
      ["funcionarios", funcionarios.length],
      ["locais", locais.length],
      ["produtos", produtos.length],
      ["equipes", equipes.length],
      ["categorias_equipamentos", categoriasEquipamentos.length],
      ["arquivos", arquivos.length],
      ["equipamentos", equipamentos.length],
      ["estoque_equipamentos", estoqueEquipamentos.length],
      ["movimentacoes", movimentacoes.length],
      ["movimentacoes_equipamentos", movimentacoesEquipamentos.length],
      ["configuracoes", configuracoes.length],
      ["documentos", documentos.length],
      ["documento_referencias", documentoReferencias.length],
      ["inventarios", inventarios.length],
      ["inteligencia_acoes", inteligenciaAcoes.length],
      ["manutencoes_equipamentos", manutencoes.length],
      ["manutencao_documentos", manutencaoDocumentos.length],
      ["apropriacoes_financeiras_equipamentos", apropriacoesFinanceiras.length],
      ["consumos_equipamentos", consumosEquipamentos.length],
      ["regras_consumo_equipamentos", regrasConsumo.length],
      ["perfis_parametros_custos", perfisCustos.length],
      ["substituicoes_equipamentos", substituicoes.length],
      ["biometrias_faciais", biometriasFaciais.length],
      ["clientes_face_api", clientesFaceApi.length],
    ];

    for (const [tabela, esperado] of verificacoesDiretas) {
      if (!(await verificarQuantidadeProjeto(tabela, esperado))) {
        throw new Error(
          `Falha de integridade após a importação: a tabela ${tabela} não contém a quantidade esperada de registros do projeto.`,
        );
      }
    }

    const verificarRelacionada = async (
      tabela: string,
      campo: string,
      pais: Set<string>,
      esperado: number,
    ) => {
      const registros = (await db.table(tabela).toArray()) as Linha[];
      const quantidade = registros.filter((item) => pais.has(S(item[campo]))).length;
      if (quantidade !== esperado) {
        throw new Error(
          `Falha de integridade após a importação: a tabela ${tabela} contém ${quantidade} registros relacionados, mas eram esperados ${esperado}.`,
        );
      }
    };

    await verificarRelacionada(
      "equipe_membros",
      "equipe_id",
      equipesNovasIds,
      equipeMembros.length,
    );
    await verificarRelacionada(
      "apropriacoes",
      "estoque_equipamento_id",
      estoqueNovoIds,
      apropriacoes.length,
    );
    await verificarRelacionada(
      "documento_itens",
      "documento_id",
      documentosNovosIds,
      documentoItens.length,
    );
    await verificarRelacionada(
      "inventario_itens",
      "inventario_id",
      inventariosNovosIds,
      inventarioItens.length,
    );
  });
}

/**
 * Função auxiliar para inspeção manual/automação:
 * informa quantos registros cada aba contém sem alterar o banco.
 */
export function resumirDataset(dataset: DatasetImportado): string {
  return TABELAS_IMPORTACAO.map((tabela) => `${tabela}: ${dataset.contagens[tabela] ?? 0}`).join(
    "\n",
  );
}
