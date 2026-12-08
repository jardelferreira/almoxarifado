import { getDB } from "@/db/db";
import {
  criarContextoCalculoEstado,
  estadoEquipamentosRepo,
  type EstadoEstoqueEquipamento,
} from "@/services/equipamentos/estado-repo";
import type {
  CategoriaEquipamento,
  Equipamento,
  EstoqueEquipamento,
  Equipe,
  Empresa,
  Funcionario,
  MovimentacaoEquipamento,
} from "@/types";
import { formatarCpf } from "@/utils/seguranca";

export type SituacaoEquipamento = "DISPONIVEL" | "EM_USO" | "MANUTENCAO" | "ENCERRADO" | "MISTO";

export type RelatorioEquipamentoLinha = {
  estoque: EstoqueEquipamento;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  empresa: Empresa | undefined;
  equipe: Equipe | undefined;
  equipesAtuais: Equipe[];
  responsaveis: Funcionario[];
  estado: EstadoEstoqueEquipamento;
  situacao: SituacaoEquipamento;
};

export type ResumoSituacao = {
  total: number;
  disponivel: number;
  emUso: number;
  manutencao: number;
  encerrado: number;
};

export type RelatorioEquipamentosSituacao = {
  projetoId: string;
  linhas: RelatorioEquipamentoLinha[];
  resumo: ResumoSituacao;
};

export function rotuloTipoMovimentacao(
  tipo: import("@/types").MovimentacaoEquipamento["tipo"],
): string {
  const labels: Record<import("@/types").MovimentacaoEquipamento["tipo"], string> = {
    ENTRADA: "Entrada no estoque",
    SAIDA: "Saída para funcionário",
    DEVOLUCAO: "Devolução do funcionário",
    TRANSFERENCIA: "Transferência entre funcionários",
    SINALIZAR_MANUTENCAO: "Sinalizar para manutenção",
    ENVIO: "Envio para manutenção",
    RETORNO_MANUTENCAO: "Retorno da manutenção",
    DEVOLUCAO_FORNECEDOR: "Devolução ao fornecedor",
    BAIXA: "Baixa definitiva",
    REENTRADA: "Reentrada no estoque",
    MANUTENCAO: "Manutenção (histórico)",
    RETIRADA_MANUTENCAO: "Envio para manutenção (histórico)",
  };
  return labels[tipo];
}

function situacaoDaLinha(estado: EstadoEstoqueEquipamento): SituacaoEquipamento {
  if (estado.saldo <= 0) return "ENCERRADO";

  const partes = [estado.disponivel > 0, estado.apropriado > 0, estado.manutencao > 0].filter(
    Boolean,
  ).length;

  if (partes > 1) return "MISTO";
  if (estado.apropriado > 0) return "EM_USO";
  if (estado.manutencao > 0) return "MANUTENCAO";
  return "DISPONIVEL";
}

export async function consultarRelatorioEquipamentosSituacao(
  projetoId: string,
): Promise<RelatorioEquipamentosSituacao> {
  const db = getDB();

  const [equipamentos, estoques, categorias, empresas, equipes, funcionarios, movimentacoes] = await Promise.all([
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.empresas.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
    db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const contextoEstado = criarContextoCalculoEstado({
    equipamentos,
    estoques,
    equipesProjeto: equipes,
    movimentacoes: movimentacoes as MovimentacaoEquipamento[],
  });

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));
  const empresaPorId = new Map(empresas.map((item) => [item.id, item]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));

  const linhas: RelatorioEquipamentoLinha[] = [];

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = await estadoEquipamentosRepo.calcular(projetoId, estoque.id, contextoEstado);

    const responsaveis = [...estado.funcionarios.entries()]
      .filter(([, quantidade]) => quantidade > 0)
      .map(([id]) => funcionarioPorId.get(id))
      .filter((item): item is Funcionario => Boolean(item));

    /*
     * O estado atual é derivado do histórico. As equipes de operação não
     * ficam armazenadas no EstadoEstoqueEquipamento; quando o equipamento
     * está com um funcionário, a equipe atual vem do funcionário.
     */
    const equipesAtuais = responsaveis
      .map((funcionario) =>
        funcionario.equipe_raiz_id ? equipePorId.get(funcionario.equipe_raiz_id) : undefined,
      )
      .filter((item): item is Equipe => Boolean(item));

    linhas.push({
      estoque,
      equipamento,
      categoria: categoriaPorId.get(equipamento.categoria_id),
      empresa: empresaPorId.get(estoque.empresa_id),
      equipe: equipesAtuais[0],
      equipesAtuais,
      responsaveis,
      estado,
      situacao: situacaoDaLinha(estado),
    });
  }

  const resumo = linhas.reduce<ResumoSituacao>(
    (acc, linha) => {
      acc.total += linha.estado.saldo;
      acc.disponivel += linha.estado.disponivel;
      acc.emUso += linha.estado.apropriado;
      acc.manutencao += linha.estado.manutencao;
      acc.encerrado += linha.estado.devolvido + linha.estado.baixado;
      return acc;
    },
    { total: 0, disponivel: 0, emUso: 0, manutencao: 0, encerrado: 0 },
  );

  return { projetoId, linhas, resumo };
}

export function situacaoLabel(situacao: SituacaoEquipamento): string {
  switch (situacao) {
    case "DISPONIVEL":
      return "Disponível";
    case "EM_USO":
      return "Em uso";
    case "MANUTENCAO":
      return "Manutenção";
    case "ENCERRADO":
      return "Encerrado";
    case "MISTO":
      return "Misto";
  }
}

export function localizacaoLinha(linha: RelatorioEquipamentoLinha): string {
  if (linha.responsaveis.length) {
    return linha.responsaveis.map((item) => item.nome).join(", ");
  }
  if (linha.equipesAtuais.length) {
    return linha.equipesAtuais.map((item) => item.nome).join(", ");
  }
  if (linha.estado.empresa > 0) return "Manutenção externa";
  if (linha.estado.manutencao > 0) return "Manutenção";
  if (linha.estado.disponivel > 0) return "Almoxarifado";
  if (linha.equipe) return linha.equipe.nome;
  return "—";
}

type RelatorioFormato = "xlsx" | "csv";

type RelatorioPlanilhaConfig = {
  nomeAba: string;
  arquivo: string;
  colunas: string[];
  linhas: Array<Record<string, unknown>>;
  larguras?: Record<string, number>;
  formatosNumero?: string[];
};

function formatarDataRelatorio(valor: string | Date | null | undefined): string {
  if (!valor) return "—";

  // Datas do domínio são frequentemente armazenadas como YYYY-MM-DD.
  // Construí-las no fuso local evita que o navegador recue um dia no pt-BR.
  const data =
    typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)
      ? (() => {
          const [ano = 0, mes = 1, dia = 1] = valor.split("-").map(Number);
          return new Date(ano, mes - 1, dia);
        })()
      : valor instanceof Date
        ? valor
        : new Date(valor);

  if (Number.isNaN(data.getTime())) return String(valor);
  return new Intl.DateTimeFormat("pt-BR").format(data);
}

export function formatarDataHoraRelatorio(valor: string | Date | null | undefined): string {
  if (!valor) return "—";
  const data = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(data.getTime())) return String(valor);
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(data);
}

async function criarPlanilhaRelatorio(config: RelatorioPlanilhaConfig, formato: RelatorioFormato): Promise<void> {
  const XLSX = await import("xlsx");
  const formatosNumero = new Set(config.formatosNumero ?? []);
  const linhasDados = config.linhas.map((linha) => config.colunas.map((coluna) => linha[coluna] ?? ""));
  const linhaTotal = config.linhas.length > 0
    ? config.colunas.map((coluna, indice) => {
        if (indice === 0) return "TOTAL";
        if (!formatosNumero.has(coluna)) return "";
        return config.linhas.reduce((total, linha) => total + (typeof linha[coluna] === "number" ? Number(linha[coluna]) : 0), 0);
      })
    : null;
  const linhas = linhaTotal ? [...linhasDados, linhaTotal] : linhasDados;
  const worksheet = XLSX.utils.aoa_to_sheet([config.colunas, ...linhas]);

  worksheet["!autofilter"] = { ref: worksheet["!ref"] ?? "A1" };
  worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
  worksheet["!cols"] = config.colunas.map((coluna) => ({
    wch: config.larguras?.[coluna] ?? 18,
  }));

  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  for (let coluna = range.s.c; coluna <= range.e.c; coluna += 1) {
    const celula = worksheet[XLSX.utils.encode_cell({ r: 0, c: coluna })];
    if (celula) {
      celula.s = {
        fill: { fgColor: { rgb: "17324D" } },
        font: { bold: true, color: { rgb: "FFFFFF" } },
        alignment: { vertical: "center", horizontal: "left" },
        border: {
          bottom: { style: "medium", color: { rgb: "17324D" } },
        },
      };
    }
  }

  for (let linha = 1; linha <= range.e.r; linha += 1) {
    for (let coluna = range.s.c; coluna <= range.e.c; coluna += 1) {
      const chave = config.colunas[coluna];
      const celula = worksheet[XLSX.utils.encode_cell({ r: linha, c: coluna })];
      if (!chave) continue;
      if (!celula) continue;

      if (linha % 2 === 0) {
        celula.s = {
          ...(celula.s ?? {}),
          fill: { fgColor: { rgb: "F7F9FB" } },
        };
      }

      if (linhaTotal && linha === range.e.r) {
        celula.s = {
          ...(celula.s ?? {}),
          fill: { fgColor: { rgb: "DCEAF2" } },
          font: { bold: true, color: { rgb: "17324D" } },
          border: { top: { style: "medium", color: { rgb: "17324D" } } },
        };
      }

      if (formatosNumero.has(chave) && typeof celula.v === "number") {
        celula.z = "#,##0.##";
        celula.s = {
          ...(celula.s ?? {}),
          alignment: { horizontal: "right", vertical: "center" },
        };
      }
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, config.nomeAba.slice(0, 31));

  if (formato === "csv") {
    XLSX.writeFile(workbook, `${config.arquivo}.csv`, { bookType: "csv" });
  } else {
    XLSX.writeFile(workbook, `${config.arquivo}.xlsx`, { bookType: "xlsx" });
  }
}

export async function exportarRelatorioEquipamentosSituacao(
  linhas: RelatorioEquipamentoLinha[],
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Por situação",
      arquivo: `relatorio_equipamentos_por_situacao_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "EQUIPAMENTO",
        "CATEGORIA",
        "IDENTIFICACAO",
        "PATRIMONIO",
        "SERIAL",
        "PROPRIETARIO",
        "LOCALIZACAO_ATUAL",
        "SITUACAO",
        "QUANTIDADE",
        "DISPONIVEL",
        "EM_USO",
        "MANUTENCAO",
        "OBSERVACOES",
      ],
      linhas: linhas.map((linha) => ({
        EQUIPAMENTO: linha.equipamento.nome,
        CATEGORIA: linha.categoria?.nome ?? "—",
        IDENTIFICACAO: linha.estoque.identificacao ?? "—",
        PATRIMONIO: linha.estoque.patrimonio ?? "—",
        SERIAL: linha.estoque.serial ?? "—",
        PROPRIETARIO: linha.empresa?.nome ?? "—",
        LOCALIZACAO_ATUAL: localizacaoLinha(linha),
        SITUACAO: situacaoLabel(linha.situacao),
        QUANTIDADE: linha.estado.saldo,
        DISPONIVEL: linha.estado.disponivel,
        EM_USO: linha.estado.apropriado,
        MANUTENCAO: linha.estado.manutencao,
        OBSERVACOES: linha.estoque.observacoes ?? "",
      })),
      larguras: {
        EQUIPAMENTO: 32,
        CATEGORIA: 22,
        IDENTIFICACAO: 20,
        PATRIMONIO: 18,
        SERIAL: 20,
        PROPRIETARIO: 28,
        LOCALIZACAO_ATUAL: 30,
        SITUACAO: 16,
        QUANTIDADE: 12,
        DISPONIVEL: 12,
        EM_USO: 12,
        MANUTENCAO: 14,
        OBSERVACOES: 42,
      },
      formatosNumero: ["QUANTIDADE", "DISPONIVEL", "EM_USO", "MANUTENCAO"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Baixados / encerrados                                           */
/* -------------------------------------------------------------------------- */

export type MotivoEncerramentoEquipamento = "BAIXA" | "DEVOLUCAO_FORNECEDOR" | "BAIXA_E_DEVOLUCAO";

export type RelatorioEquipamentoEncerradoLinha = {
  estoqueId: string;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  estoque: EstoqueEquipamento;
  empresa: Empresa | undefined;
  motivo: MotivoEncerramentoEquipamento;
  quantidadeOriginal: number;
  baixado: number;
  devolvido: number;
};

export type RelatorioEquipamentosEncerrados = {
  projetoId: string;
  linhas: RelatorioEquipamentoEncerradoLinha[];
  totalRegistros: number;
  quantidadeEncerrada: number;
  baixados: number;
  devolvidos: number;
};

export function motivoEncerramentoLabel(motivo: MotivoEncerramentoEquipamento): string {
  switch (motivo) {
    case "BAIXA":
      return "Baixa definitiva";
    case "DEVOLUCAO_FORNECEDOR":
      return "Devolução ao fornecedor";
    case "BAIXA_E_DEVOLUCAO":
      return "Baixa e devolução";
  }
}

export async function consultarRelatorioEquipamentosEncerrados(
  projetoId: string,
): Promise<RelatorioEquipamentosEncerrados> {
  const db = getDB();

  const [estoques, equipamentos, categorias, empresas] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.empresas.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));
  const empresaPorId = new Map(empresas.map((item) => [item.id, item]));

  const linhas: RelatorioEquipamentoEncerradoLinha[] = [];
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques, equipamentos },
  );

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = estadosPorEstoque.get(estoque.id)!;

    if (!estado.encerrado) continue;

    let motivo: MotivoEncerramentoEquipamento;
    if (estado.baixado > 0 && estado.devolvido > 0) {
      motivo = "BAIXA_E_DEVOLUCAO";
    } else if (estado.baixado > 0) {
      motivo = "BAIXA";
    } else {
      motivo = "DEVOLUCAO_FORNECEDOR";
    }

    linhas.push({
      estoqueId: estoque.id,
      equipamento,
      categoria: categoriaPorId.get(equipamento.categoria_id),
      estoque,
      empresa: empresaPorId.get(estoque.empresa_id),
      motivo,
      quantidadeOriginal: estado.quantidade,
      baixado: estado.baixado,
      devolvido: estado.devolvido,
    });
  }

  linhas.sort((a, b) => {
    const equipamento = a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR");
    if (equipamento !== 0) return equipamento;

    const identificacaoA =
      a.estoque.identificacao || a.estoque.patrimonio || a.estoque.serial || "";
    const identificacaoB =
      b.estoque.identificacao || b.estoque.patrimonio || b.estoque.serial || "";

    return identificacaoA.localeCompare(identificacaoB, "pt-BR");
  });

  return {
    projetoId,
    linhas,
    totalRegistros: linhas.length,
    quantidadeEncerrada: linhas.reduce((total, linha) => total + linha.quantidadeOriginal, 0),
    baixados: linhas.reduce((total, linha) => total + linha.baixado, 0),
    devolvidos: linhas.reduce((total, linha) => total + linha.devolvido, 0),
  };
}

export async function exportarRelatorioEquipamentosEncerrados(
  linhas: RelatorioEquipamentoEncerradoLinha[],
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Baixados e encerrados",
      arquivo: `relatorio_equipamentos_baixados_encerrados_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "EQUIPAMENTO",
        "CATEGORIA",
        "IDENTIFICACAO",
        "PATRIMONIO",
        "SERIAL",
        "PROPRIETARIO",
        "MOTIVO",
        "QUANTIDADE_ORIGINAL",
        "BAIXADO",
        "DEVOLVIDO",
        "OBSERVACOES",
      ],
      linhas: linhas.map((linha) => ({
        EQUIPAMENTO: linha.equipamento.nome,
        CATEGORIA: linha.categoria?.nome ?? "—",
        IDENTIFICACAO: linha.estoque.identificacao ?? "—",
        PATRIMONIO: linha.estoque.patrimonio ?? "—",
        SERIAL: linha.estoque.serial ?? "—",
        PROPRIETARIO: linha.empresa?.nome ?? "—",
        MOTIVO: motivoEncerramentoLabel(linha.motivo),
        QUANTIDADE_ORIGINAL: linha.quantidadeOriginal,
        BAIXADO: linha.baixado,
        DEVOLVIDO: linha.devolvido,
        OBSERVACOES: linha.estoque.observacoes ?? "",
      })),
      larguras: {
        EQUIPAMENTO: 32,
        CATEGORIA: 22,
        IDENTIFICACAO: 20,
        PATRIMONIO: 18,
        SERIAL: 20,
        PROPRIETARIO: 28,
        MOTIVO: 24,
        QUANTIDADE_ORIGINAL: 18,
        BAIXADO: 12,
        DEVOLVIDO: 12,
        OBSERVACOES: 42,
      },
      formatosNumero: ["QUANTIDADE_ORIGINAL", "BAIXADO", "DEVOLVIDO"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório por equipe                                                       */
/* -------------------------------------------------------------------------- */

export type RelatorioEquipeLinha = {
  equipeId: string | null;
  equipeNome: string;
  total: number;
  disponivel: number;
  emUso: number;
  manutencao: number;
  encerrado: number;
};

export type RelatorioEquipamentosEquipe = {
  projetoId: string;
  linhas: RelatorioEquipeLinha[];
  resumo: ResumoSituacao;
};

function acumularEquipe(
  mapa: Map<string, RelatorioEquipeLinha>,
  equipeId: string | null,
  equipeNome: string,
  campo: "disponivel" | "emUso" | "manutencao" | "encerrado",
  quantidade: number,
) {
  if (quantidade <= 0) return;

  const chave = equipeId ?? `__LOCAL__:${equipeNome}`;
  const linha = mapa.get(chave) ?? {
    equipeId,
    equipeNome,
    total: 0,
    disponivel: 0,
    emUso: 0,
    manutencao: 0,
    encerrado: 0,
  };

  linha[campo] += quantidade;
  linha.total = linha.disponivel + linha.emUso + linha.manutencao + linha.encerrado;

  mapa.set(chave, linha);
}

export async function consultarRelatorioEquipamentosEquipe(
  projetoId: string,
): Promise<RelatorioEquipamentosEquipe> {
  const db = getDB();

  const [estoques, equipes, funcionarios] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const nomesEquipes = new Map(equipes.map((equipe) => [equipe.id, equipe.nome]));

  const equipeDoFuncionario = new Map(
    funcionarios.map((funcionario) => [funcionario.id, funcionario.equipe_raiz_id ?? null]),
  );

  const mapa = new Map<string, RelatorioEquipeLinha>();

  const resumo: ResumoSituacao = {
    total: 0,
    disponivel: 0,
    emUso: 0,
    manutencao: 0,
    encerrado: 0,
  };
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques, equipesProjeto: equipes },
  );

  for (const estoque of estoques) {
    const estado = estadosPorEstoque.get(estoque.id)!;

    resumo.total += estado.saldo;
    resumo.disponivel += estado.disponivel;
    resumo.emUso += estado.apropriado;
    resumo.manutencao += estado.manutencao;
    resumo.encerrado += estado.devolvido + estado.baixado;

    /*
     * Equipamentos apropriados a funcionários pertencem, para fins deste
     * relatório, à equipe raiz atual de cada funcionário.
     */
    for (const [funcionarioId, quantidade] of estado.funcionarios) {
      const equipeId = equipeDoFuncionario.get(funcionarioId) ?? null;

      acumularEquipe(
        mapa,
        equipeId,
        equipeId ? (nomesEquipes.get(equipeId) ?? "Equipe não encontrada") : "Sem equipe",
        "emUso",
        quantidade,
      );
    }

    /* O disponível está fisicamente no Almoxarifado. */
    if (estado.disponivel > 0) {
      acumularEquipe(mapa, null, "Almoxarifado", "disponivel", estado.disponivel);
    }

    /* A manutenção é uma localização própria do controle de equipamentos. */
    if (estado.manutencao > 0) {
      acumularEquipe(mapa, null, "Manutenção", "manutencao", estado.manutencao);
    }
  }

  const ordemLocal = (nome: string) => {
    if (nome === "Almoxarifado") return 1;
    if (nome === "Manutenção") return 2;
    if (nome === "Sem equipe") return 3;
    return 0;
  };

  const linhas = Array.from(mapa.values()).sort((a, b) => {
    const prioridade = ordemLocal(a.equipeNome) - ordemLocal(b.equipeNome);
    if (prioridade !== 0) return prioridade;
    return a.equipeNome.localeCompare(b.equipeNome, "pt-BR");
  });

  return {
    projetoId,
    linhas,
    resumo,
  };
}

export async function exportarRelatorioEquipamentosEquipe(
  relatorio: RelatorioEquipamentosEquipe,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Por equipe",
      arquivo: `relatorio_equipamentos_por_equipe_${new Date().toISOString().slice(0, 10)}`,
      colunas: ["EQUIPE", "TOTAL", "DISPONIVEL", "EM_USO", "MANUTENCAO", "ENCERRADO"],
      linhas: relatorio.linhas.map((linha) => ({
        EQUIPE: linha.equipeNome,
        TOTAL: linha.total,
        DISPONIVEL: linha.disponivel,
        EM_USO: linha.emUso,
        MANUTENCAO: linha.manutencao,
        ENCERRADO: linha.encerrado,
      })),
      larguras: {
        EQUIPE: 34,
        TOTAL: 12,
        DISPONIVEL: 14,
        EM_USO: 12,
        MANUTENCAO: 14,
        ENCERRADO: 14,
      },
      formatosNumero: ["TOTAL", "DISPONIVEL", "EM_USO", "MANUTENCAO", "ENCERRADO"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório por proprietário                                                  */
/* -------------------------------------------------------------------------- */

export type RelatorioEquipamentosProprietario = RelatorioEquipamentosEquipe;

export async function consultarRelatorioEquipamentosProprietario(
  projetoId: string,
): Promise<RelatorioEquipamentosProprietario> {
  const db = getDB();
  const [estoques, empresas] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.empresas.where("projeto_id").equals(projetoId).toArray(),
  ]);
  const nomesEmpresas = new Map(empresas.map((empresa) => [empresa.id, empresa.nome]));
  const mapa = new Map<string, RelatorioEquipeLinha>();
  const resumo: ResumoSituacao = { total: 0, disponivel: 0, emUso: 0, manutencao: 0, encerrado: 0 };
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques },
  );

  for (const estoque of estoques) {
    const estado = estadosPorEstoque.get(estoque.id)!;
    const proprietarioId = estoque.empresa_id || null;
    const proprietarioNome = proprietarioId
      ? nomesEmpresas.get(proprietarioId) ?? "Proprietário não localizado"
      : "Proprietário não informado";

    resumo.total += estado.saldo;
    resumo.disponivel += estado.disponivel;
    resumo.emUso += estado.apropriado;
    resumo.manutencao += estado.manutencao;
    resumo.encerrado += estado.devolvido + estado.baixado;

    acumularEquipe(mapa, proprietarioId, proprietarioNome, "disponivel", estado.disponivel);
    acumularEquipe(mapa, proprietarioId, proprietarioNome, "emUso", estado.apropriado);
    acumularEquipe(mapa, proprietarioId, proprietarioNome, "manutencao", estado.manutencao);
    acumularEquipe(mapa, proprietarioId, proprietarioNome, "encerrado", estado.devolvido + estado.baixado);
  }

  return { projetoId, linhas: [...mapa.values()].sort((a, b) => a.equipeNome.localeCompare(b.equipeNome, "pt-BR")), resumo };
}

export async function exportarRelatorioEquipamentosProprietario(
  relatorio: RelatorioEquipamentosProprietario,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Por proprietário",
      arquivo: `relatorio_equipamentos_por_proprietario_${new Date().toISOString().slice(0, 10)}`,
      colunas: ["PROPRIETARIO", "TOTAL", "DISPONIVEL", "EM_USO", "MANUTENCAO", "ENCERRADO"],
      linhas: relatorio.linhas.map((linha) => ({
        PROPRIETARIO: linha.equipeNome,
        TOTAL: linha.total,
        DISPONIVEL: linha.disponivel,
        EM_USO: linha.emUso,
        MANUTENCAO: linha.manutencao,
        ENCERRADO: linha.encerrado,
      })),
      larguras: { PROPRIETARIO: 36, TOTAL: 12, DISPONIVEL: 14, EM_USO: 12, MANUTENCAO: 14, ENCERRADO: 14 },
      formatosNumero: ["TOTAL", "DISPONIVEL", "EM_USO", "MANUTENCAO", "ENCERRADO"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Em Uso                                                           */
/* -------------------------------------------------------------------------- */

export type RelatorioEquipamentoEmUsoLinha = {
  estoqueId: string;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  estoque: EstoqueEquipamento;
  funcionario: Funcionario;
  equipe: Equipe | undefined;
  quantidade: number;
  identificacao: string;
};

export type RelatorioEquipamentosEmUso = {
  projetoId: string;
  linhas: RelatorioEquipamentoEmUsoLinha[];
  totalRegistros: number;
  quantidade: number;
  responsaveis: number;
  equipes: number;
};

export async function consultarRelatorioEquipamentosEmUso(
  projetoId: string,
): Promise<RelatorioEquipamentosEmUso> {
  const db = getDB();

  const [estoques, equipamentos, categorias, funcionarios, equipes] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item]));

  const linhas: RelatorioEquipamentoEmUsoLinha[] = [];
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques, equipamentos, equipesProjeto: equipes },
  );

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = estadosPorEstoque.get(estoque.id)!;

    for (const [funcionarioId, quantidade] of estado.funcionarios) {
      if (quantidade <= 0) continue;

      const funcionario = funcionarioPorId.get(funcionarioId);
      if (!funcionario) continue;

      linhas.push({
        estoqueId: estoque.id,
        equipamento,
        categoria: categoriaPorId.get(equipamento.categoria_id),
        estoque,
        funcionario,
        equipe: funcionario.equipe_raiz_id
          ? equipePorId.get(funcionario.equipe_raiz_id)
          : undefined,
        quantidade,
        identificacao:
          estoque.identificacao || estoque.patrimonio || estoque.serial || "Sem identificação",
      });
    }
  }

  linhas.sort((a, b) => {
    const equipamento = a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR");

    if (equipamento !== 0) return equipamento;

    return a.funcionario.nome.localeCompare(b.funcionario.nome, "pt-BR");
  });

  return {
    projetoId,
    linhas,
    totalRegistros: linhas.length,
    quantidade: linhas.reduce((total, linha) => total + linha.quantidade, 0),
    responsaveis: new Set(linhas.map((linha) => linha.funcionario.id)).size,
    equipes: new Set(
      linhas.map((linha) => linha.equipe?.id).filter((id): id is string => Boolean(id)),
    ).size,
  };
}

export async function exportarRelatorioEquipamentosEmUso(
  relatorio: RelatorioEquipamentosEmUso,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Em uso",
      arquivo: `relatorio_equipamentos_em_uso_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "EQUIPAMENTO",
        "CATEGORIA",
        "IDENTIFICACAO",
        "RESPONSAVEL",
        "EQUIPE",
        "QUANTIDADE",
        "OBSERVACOES",
      ],
      linhas: relatorio.linhas.map((linha) => ({
        EQUIPAMENTO: linha.equipamento.nome,
        CATEGORIA: linha.categoria?.nome ?? "—",
        IDENTIFICACAO: linha.identificacao,
        RESPONSAVEL: linha.funcionario.nome,
        EQUIPE: linha.equipe?.nome ?? "Sem equipe",
        QUANTIDADE: linha.quantidade,
        OBSERVACOES: linha.estoque.observacoes ?? "",
      })),
      larguras: {
        EQUIPAMENTO: 32,
        CATEGORIA: 22,
        IDENTIFICACAO: 20,
        RESPONSAVEL: 32,
        EQUIPE: 28,
        QUANTIDADE: 12,
        OBSERVACOES: 42,
      },
      formatosNumero: ["QUANTIDADE"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Por responsável                                                  */
/* -------------------------------------------------------------------------- */

export type RelatorioEquipamentoPorResponsavelLinha = {
  estoqueId: string;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  estoque: EstoqueEquipamento;
  funcionario: Funcionario;
  equipe: Equipe | undefined;
  quantidade: number;
  identificacao: string;
};

export type RelatorioResponsavelLinha = {
  funcionario: Funcionario;
  equipe: Equipe | undefined;
  registros: number;
  quantidade: number;
  equipamentos: RelatorioEquipamentoPorResponsavelLinha[];
};

export type RelatorioEquipamentosPorResponsavel = {
  projetoId: string;
  linhas: RelatorioResponsavelLinha[];
  totalResponsaveis: number;
  totalRegistros: number;
  quantidade: number;
};

export async function consultarRelatorioEquipamentosPorResponsavel(
  projetoId: string,
): Promise<RelatorioEquipamentosPorResponsavel> {
  const db = getDB();

  const [estoques, equipamentos, categorias, funcionarios, equipes] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item]));

  const porFuncionario = new Map<string, RelatorioResponsavelLinha>();
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques, equipamentos, equipesProjeto: equipes },
  );

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = estadosPorEstoque.get(estoque.id)!;

    for (const [funcionarioId, quantidade] of estado.funcionarios) {
      if (quantidade <= 0) continue;

      const funcionario = funcionarioPorId.get(funcionarioId);
      if (!funcionario) continue;

      const linhaEquipamento: RelatorioEquipamentoPorResponsavelLinha = {
        estoqueId: estoque.id,
        equipamento,
        categoria: categoriaPorId.get(equipamento.categoria_id),
        estoque,
        funcionario,
        equipe: funcionario.equipe_raiz_id
          ? equipePorId.get(funcionario.equipe_raiz_id)
          : undefined,
        quantidade,
        identificacao:
          estoque.identificacao || estoque.patrimonio || estoque.serial || "Sem identificação",
      };

      const existente = porFuncionario.get(funcionarioId);

      if (existente) {
        existente.registros += 1;
        existente.quantidade += quantidade;
        existente.equipamentos.push(linhaEquipamento);
      } else {
        porFuncionario.set(funcionarioId, {
          funcionario,
          equipe: funcionario.equipe_raiz_id
            ? equipePorId.get(funcionario.equipe_raiz_id)
            : undefined,
          registros: 1,
          quantidade,
          equipamentos: [linhaEquipamento],
        });
      }
    }
  }

  const linhas = Array.from(porFuncionario.values());

  for (const linha of linhas) {
    linha.equipamentos.sort((a, b) => {
      const equipamento = a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR");

      if (equipamento !== 0) return equipamento;

      return a.identificacao.localeCompare(b.identificacao, "pt-BR");
    });
  }

  linhas.sort((a, b) => a.funcionario.nome.localeCompare(b.funcionario.nome, "pt-BR"));

  return {
    projetoId,
    linhas,
    totalResponsaveis: linhas.length,
    totalRegistros: linhas.reduce((total, linha) => total + linha.registros, 0),
    quantidade: linhas.reduce((total, linha) => total + linha.quantidade, 0),
  };
}

export async function exportarRelatorioEquipamentosPorResponsavel(
  relatorio: RelatorioEquipamentosPorResponsavel,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Por responsável",
      arquivo: `relatorio_equipamentos_por_responsavel_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "RESPONSAVEL",
        "CPF",
        "EQUIPE",
        "EQUIPAMENTO",
        "CATEGORIA",
        "IDENTIFICACAO",
        "QUANTIDADE",
        "OBSERVACOES",
      ],
      linhas: relatorio.linhas.flatMap((responsavel) =>
        responsavel.equipamentos.map((linha) => ({
          RESPONSAVEL: linha.funcionario.nome,
          CPF: formatarCpf(linha.funcionario.cpf) || "—",
          EQUIPE: linha.equipe?.nome ?? "Sem equipe",
          EQUIPAMENTO: linha.equipamento.nome,
          CATEGORIA: linha.categoria?.nome ?? "—",
          IDENTIFICACAO: linha.identificacao,
          QUANTIDADE: linha.quantidade,
          OBSERVACOES: linha.estoque.observacoes ?? "",
        })),
      ),
      larguras: {
        RESPONSAVEL: 32,
        CPF: 18,
        EQUIPE: 28,
        EQUIPAMENTO: 32,
        CATEGORIA: 22,
        IDENTIFICACAO: 20,
        QUANTIDADE: 12,
        OBSERVACOES: 42,
      },
      formatosNumero: ["QUANTIDADE"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Disponibilidade                                                  */
/* -------------------------------------------------------------------------- */

export type RelatorioDisponibilidadeLinha = {
  estoqueId: string;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  estoque: EstoqueEquipamento;
  quantidadeEstoque: number;
  disponivel: number;
  emUso: number;
  manutencao: number;
  identificacao: string;
};

export type RelatorioEquipamentosDisponibilidade = {
  projetoId: string;
  linhas: RelatorioDisponibilidadeLinha[];
  totalEquipamentos: number;
  quantidadeEstoque: number;
  disponivel: number;
  emUso: number;
  manutencao: number;
};

export async function consultarRelatorioEquipamentosDisponibilidade(
  projetoId: string,
): Promise<RelatorioEquipamentosDisponibilidade> {
  const db = getDB();

  const [estoques, equipamentos, categorias] = await Promise.all([
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));

  const linhas: RelatorioDisponibilidadeLinha[] = [];
  const estadosPorEstoque = await estadoEquipamentosRepo.calcularVarios(
    projetoId,
    estoques.map((item) => item.id),
    { estoques, equipamentos },
  );

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = estadosPorEstoque.get(estoque.id)!;

    if (estado.saldo <= 0 && estado.disponivel <= 0 && estado.apropriado <= 0) {
      continue;
    }

    linhas.push({
      estoqueId: estoque.id,
      equipamento,
      categoria: categoriaPorId.get(equipamento.categoria_id),
      estoque,
      quantidadeEstoque: estado.saldo,
      disponivel: estado.disponivel,
      emUso: estado.apropriado,
      manutencao: estado.manutencao,
      identificacao:
        estoque.identificacao || estoque.patrimonio || estoque.serial || "Sem identificação",
    });
  }

  linhas.sort((a, b) => a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR"));

  return {
    projetoId,
    linhas,
    totalEquipamentos: linhas.length,
    quantidadeEstoque: linhas.reduce((total, linha) => total + linha.quantidadeEstoque, 0),
    disponivel: linhas.reduce((total, linha) => total + linha.disponivel, 0),
    emUso: linhas.reduce((total, linha) => total + linha.emUso, 0),
    manutencao: linhas.reduce((total, linha) => total + linha.manutencao, 0),
  };
}

export async function exportarRelatorioEquipamentosDisponibilidade(
  relatorio: RelatorioEquipamentosDisponibilidade,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Disponibilidade",
      arquivo: `relatorio_equipamentos_disponibilidade_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "EQUIPAMENTO",
        "CATEGORIA",
        "IDENTIFICACAO",
        "ESTOQUE",
        "DISPONIVEL",
        "EM_USO",
        "MANUTENCAO",
        "OBSERVACOES",
      ],
      linhas: relatorio.linhas.map((linha) => ({
        EQUIPAMENTO: linha.equipamento.nome,
        CATEGORIA: linha.categoria?.nome ?? "—",
        IDENTIFICACAO: linha.identificacao,
        ESTOQUE: linha.quantidadeEstoque,
        DISPONIVEL: linha.disponivel,
        EM_USO: linha.emUso,
        MANUTENCAO: linha.manutencao,
        OBSERVACOES: linha.estoque.observacoes ?? "",
      })),
      larguras: {
        EQUIPAMENTO: 34,
        CATEGORIA: 22,
        IDENTIFICACAO: 20,
        ESTOQUE: 12,
        DISPONIVEL: 14,
        EM_USO: 12,
        MANUTENCAO: 14,
        OBSERVACOES: 42,
      },
      formatosNumero: ["ESTOQUE", "DISPONIVEL", "EM_USO", "MANUTENCAO"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Manutenção                                                       */
/* -------------------------------------------------------------------------- */

export type RelatorioManutencaoLinha = {
  estoqueId: string;
  equipamento: Equipamento;
  categoria: CategoriaEquipamento | undefined;
  estoque: EstoqueEquipamento;
  quantidade: number;
  identificacao: string;
  numeroSerie: string | null;
  patrimonio: string | null;
  origem: "ALMOXARIFADO" | "FUNCIONARIO";
  funcionario: Funcionario | undefined;
  equipe: Equipe | undefined;
  empresa: Empresa | undefined;
  equipeProprietaria: Equipe | undefined;
  statusManutencao: string | null;
  dataAbertura: string | null;
  dataEnvio: string | null;
  dataRetorno: string | null;
  observacaoInicial: string | null;
  observacaoManutencao: string | null;
};

export type RelatorioEquipamentosManutencao = {
  projetoId: string;
  linhas: RelatorioManutencaoLinha[];
  totalRegistros: number;
  quantidade: number;
};

export async function consultarRelatorioEquipamentosManutencao(
  projetoId: string,
): Promise<RelatorioEquipamentosManutencao> {
  const db = getDB();

  const [estoques, equipamentos, categorias, funcionarios, equipes, movimentacoes, manutencoes] =
    await Promise.all([
      db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
      db.equipes.where("projeto_id").equals(projetoId).toArray(),
      db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.manutencoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    ]);

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item]));
  const empresas = await db.empresas.where("projeto_id").equals(projetoId).toArray();
  const empresaPorId = new Map(empresas.map((item) => [item.id, item]));
  const movimentacaoPorId = new Map(movimentacoes.map((item) => [item.id, item]));
  const manutencoesPorEstoque = new Map<string, typeof manutencoes>();
  for (const manutencao of manutencoes) {
    const anteriores = manutencoesPorEstoque.get(manutencao.estoque_equipamento_id) ?? [];
    anteriores.push(manutencao);
    manutencoesPorEstoque.set(manutencao.estoque_equipamento_id, anteriores);
  }
  const contextoEstado = criarContextoCalculoEstado({
    estoques,
    equipamentos,
    equipesProjeto: equipes,
    movimentacoes,
  });

  const linhas: RelatorioManutencaoLinha[] = [];

  for (const estoque of estoques) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;

    const estado = await estadoEquipamentosRepo.calcular(projetoId, estoque.id, contextoEstado);

    if (estado.manutencao <= 0) continue;

    const movimentosDoEstoque = (contextoEstado.movimentacoesPorEstoque.get(estoque.id) ?? [])
      .sort((a, b) =>
        `${a.data}|${a.criado_em}|${a.id}`.localeCompare(`${b.data}|${b.criado_em}|${b.id}`),
      );
    const observacoesCronologicas = movimentosDoEstoque
      .map((movimento) => movimento.observacoes?.trim())
      .filter((observacao): observacao is string => Boolean(observacao));
    const primeiraObservacao = estoque.observacoes?.trim() || observacoesCronologicas[0] || null;
    const ocorrenciaAberta = (manutencoesPorEstoque.get(estoque.id) ?? [])
      .filter(
        (item) =>
          item.status_operacional === "AGUARDANDO_ENVIO" ||
          item.status_operacional === "EM_MANUTENCAO",
      )
      .sort((a, b) => `${b.data_abertura}|${b.id}`.localeCompare(`${a.data_abertura}|${a.id}`))[0];
    const movimentoSinalizacao = ocorrenciaAberta?.movimento_sinalizacao_id
      ? movimentacaoPorId.get(ocorrenciaAberta.movimento_sinalizacao_id)
      : [...movimentosDoEstoque]
          .reverse()
          .find(
            (movimento) =>
              movimento.tipo === "SINALIZAR_MANUTENCAO" ||
              movimento.tipo === "MANUTENCAO" ||
              movimento.tipo === "ENVIO" ||
              movimento.tipo === "RETIRADA_MANUTENCAO",
          );
    const movimentoEnvio = ocorrenciaAberta?.movimento_envio_id
      ? movimentacaoPorId.get(ocorrenciaAberta.movimento_envio_id)
      : [...movimentosDoEstoque]
          .reverse()
          .find((movimento) => movimento.tipo === "ENVIO" || movimento.tipo === "RETIRADA_MANUTENCAO");
    const observacaoManutencao =
      movimentoEnvio?.observacoes?.trim() ||
      movimentoSinalizacao?.observacoes?.trim() ||
      ocorrenciaAberta?.motivo?.trim() ||
      null;
    const origemMovimento = movimentoSinalizacao ?? movimentoEnvio;

    linhas.push({
      estoqueId: estoque.id,
      equipamento,
      categoria: categoriaPorId.get(equipamento.categoria_id),
      estoque,
      quantidade: estado.manutencao,
      identificacao:
        estoque.identificacao || estoque.patrimonio || estoque.serial || "Sem identificação",
      numeroSerie: estoque.serial || null,
      patrimonio: estoque.patrimonio || null,
      origem: estado.apropriado > 0 ? "FUNCIONARIO" : "ALMOXARIFADO",
      funcionario: origemMovimento?.tipo_origem === "FUNCIONARIO" ? funcionarioPorId.get(origemMovimento.origem_id) : undefined,
      equipe: origemMovimento?.tipo_origem === "EQUIPE" ? equipePorId.get(origemMovimento.origem_id) : undefined,
      empresa: empresaPorId.get(estoque.empresa_id),
      equipeProprietaria: estoque.equipe_id ? equipePorId.get(estoque.equipe_id) : undefined,
      statusManutencao: ocorrenciaAberta?.status_operacional ?? "EM_MANUTENCAO",
      dataAbertura: ocorrenciaAberta?.data_abertura ?? null,
      dataEnvio: ocorrenciaAberta?.data_envio ?? movimentoEnvio?.data ?? null,
      dataRetorno: ocorrenciaAberta?.data_retorno ?? null,
      observacaoInicial: primeiraObservacao,
      observacaoManutencao,
    });
  }

  // A origem física pode envolver mais de um funcionário. Para o relatório,
  // mantemos uma linha consolidada por estoque e identificamos a origem
  // predominantemente como funcionário quando há apropriação.
  linhas.sort((a, b) => a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR"));

  return {
    projetoId,
    linhas,
    totalRegistros: linhas.length,
    quantidade: linhas.reduce((total, linha) => total + linha.quantidade, 0),
  };
}

export async function exportarRelatorioEquipamentosManutencao(
  relatorio: RelatorioEquipamentosManutencao,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Manutenção",
      arquivo: `relatorio_equipamentos_manutencao_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "EQUIPAMENTO",
        "IDENTIFICACAO",
        "PROPRIETARIO",
        "EQUIPE_PROPRIETARIA",
        "QUANTIDADE",
        "STATUS",
        "DATA_ABERTURA",
        "DATA_ENVIO",
        "DATA_RETORNO",
        "OBSERVACAO_INICIAL",
        "SINALIZACAO_MANUTENCAO",
      ],
      linhas: relatorio.linhas.map((linha) => ({
        EQUIPAMENTO: linha.equipamento.nome,
        IDENTIFICACAO: [
          `Identificação: ${linha.identificacao}`,
          `Número de série: ${linha.numeroSerie ?? "—"}`,
          `Patrimônio: ${linha.patrimonio ?? "—"}`,
        ].join("\n"),
        PROPRIETARIO: linha.empresa?.nome ?? "—",
        EQUIPE_PROPRIETARIA: linha.equipeProprietaria?.nome ?? "Projeto inteiro",
        QUANTIDADE: linha.quantidade,
        STATUS: linha.statusManutencao ?? "—",
        DATA_ABERTURA: linha.dataAbertura ?? "",
        DATA_ENVIO: linha.dataEnvio ?? "",
        DATA_RETORNO: linha.dataRetorno ?? "",
        OBSERVACAO_INICIAL: linha.observacaoInicial ?? "",
        SINALIZACAO_MANUTENCAO: linha.observacaoManutencao ?? "",
      })),
      larguras: {
        EQUIPAMENTO: 34,
        IDENTIFICACAO: 32,
        PROPRIETARIO: 28,
        EQUIPE_PROPRIETARIA: 28,
        QUANTIDADE: 12,
        STATUS: 20,
        DATA_ABERTURA: 16,
        DATA_ENVIO: 16,
        DATA_RETORNO: 16,
        OBSERVACAO_INICIAL: 42,
        SINALIZACAO_MANUTENCAO: 52,
      },
      formatosNumero: ["QUANTIDADE"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Relatório Movimentações                                                    */
/* -------------------------------------------------------------------------- */

export type RelatorioMovimentacaoLinha = {
  movimentacao: import("@/types").MovimentacaoEquipamento;
  equipamento: Equipamento | undefined;
  estoque: EstoqueEquipamento | undefined;
  funcionarioOrigem: Funcionario | undefined;
  funcionarioDestino: Funcionario | undefined;
  equipeOrigem: Equipe | undefined;
  equipeDestino: Equipe | undefined;
};

export type RelatorioEquipamentosMovimentacoes = {
  projetoId: string;
  linhas: RelatorioMovimentacaoLinha[];
  totalMovimentacoes: number;
  quantidade: number;
};

export async function consultarRelatorioEquipamentosMovimentacoes(
  projetoId: string,
): Promise<RelatorioEquipamentosMovimentacoes> {
  const db = getDB();

  const [movimentacoes, estoques, equipamentos, funcionarios, equipes] = await Promise.all([
    db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
  ]);

  const estoquePorId = new Map(estoques.map((item) => [item.id, item]));
  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item]));

  const linhas: RelatorioMovimentacaoLinha[] = movimentacoes.map((movimentacao) => {
    const estoque = estoquePorId.get(movimentacao.estoque_equipamento_id);

    const funcionarioOrigem =
      movimentacao.tipo_origem === "FUNCIONARIO"
        ? funcionarioPorId.get(movimentacao.origem_id)
        : undefined;

    const funcionarioDestino =
      movimentacao.tipo_destino === "FUNCIONARIO"
        ? funcionarioPorId.get(movimentacao.destino_id)
        : undefined;

    return {
      movimentacao,
      equipamento: estoque ? equipamentoPorId.get(estoque.equipamento_id) : undefined,
      estoque,
      funcionarioOrigem,
      funcionarioDestino,
      equipeOrigem:
        movimentacao.tipo_origem === "EQUIPE"
          ? equipePorId.get(movimentacao.origem_id)
          : funcionarioOrigem?.equipe_raiz_id
            ? equipePorId.get(funcionarioOrigem.equipe_raiz_id)
            : undefined,
      equipeDestino:
        movimentacao.tipo_destino === "EQUIPE"
          ? equipePorId.get(movimentacao.destino_id)
          : funcionarioDestino?.equipe_raiz_id
            ? equipePorId.get(funcionarioDestino.equipe_raiz_id)
            : undefined,
    };
  });

  linhas.sort((a, b) =>
    `${b.movimentacao.criado_em}|${b.movimentacao.id}`.localeCompare(
      `${a.movimentacao.criado_em}|${a.movimentacao.id}`,
    ),
  );

  return {
    projetoId,
    linhas,
    totalMovimentacoes: linhas.length,
    quantidade: linhas.reduce((total, linha) => total + linha.movimentacao.quantidade, 0),
  };
}

export async function exportarRelatorioEquipamentosMovimentacoes(
  relatorio: RelatorioEquipamentosMovimentacoes,
  formato: "xlsx" | "csv",
) {
  await criarPlanilhaRelatorio(
    {
      nomeAba: "Movimentações",
      arquivo: `relatorio_equipamentos_movimentacoes_${new Date().toISOString().slice(0, 10)}`,
      colunas: [
        "DATA",
        "TIPO",
        "EQUIPAMENTO",
        "IDENTIFICACAO",
        "QUANTIDADE",
        "ORIGEM",
        "DESTINO",
        "DOCUMENTO",
        "OBSERVACOES",
      ],
      linhas: relatorio.linhas.map((linha) => ({
        DATA: formatarDataHoraRelatorio(linha.movimentacao.criado_em),
        TIPO: rotuloTipoMovimentacao(linha.movimentacao.tipo),
        EQUIPAMENTO: linha.equipamento?.nome ?? "—",
        IDENTIFICACAO:
          linha.estoque?.identificacao ||
          linha.estoque?.patrimonio ||
          linha.estoque?.serial ||
          "Sem identificação",
        QUANTIDADE: linha.movimentacao.quantidade,
        ORIGEM:
          linha.funcionarioOrigem?.nome ||
          linha.equipeOrigem?.nome ||
          linha.movimentacao.tipo_origem,
        DESTINO:
          linha.funcionarioDestino?.nome ||
          linha.equipeDestino?.nome ||
          linha.movimentacao.tipo_destino,
        DOCUMENTO: linha.estoque?.referencia_documento ?? "",
        OBSERVACOES: linha.movimentacao.observacoes ?? "",
      })),
      larguras: {
        DATA: 14,
        TIPO: 24,
        EQUIPAMENTO: 32,
        IDENTIFICACAO: 20,
        QUANTIDADE: 12,
        ORIGEM: 30,
        DESTINO: 30,
        DOCUMENTO: 22,
        OBSERVACOES: 48,
      },
      formatosNumero: ["QUANTIDADE"],
    },
    formato,
  );
}

/* -------------------------------------------------------------------------- */
/* Impressão / PDF                                                            */
/* -------------------------------------------------------------------------- */

function escaparHtmlRelatorio(valor: unknown): string {
  return String(valor ?? "—")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
    .replaceAll("\n", "<br />");
}

type CartaoResumo = { label: string; valor: string | number };

function imprimirTabelaRelatorioEquipamentos(
  titulo: string,
  projetoNome: string,
  cabecalhos: string[],
  linhas: Array<Array<unknown>>,
  resumo: CartaoResumo[] = [],
  orientacao: "portrait" | "landscape" = "landscape",
) {
  const janela = window.open("", "_blank", "width=1280,height=900");
  if (!janela) return;

  const dataEmissao = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  const cabecalhosHtml = cabecalhos
    .map((cabecalho) => `<th>${escaparHtmlRelatorio(cabecalho)}</th>`)
    .join("");

  const linhasHtml = linhas.length
    ? linhas
        .map(
          (linha, indice) => `
        <tr class="${indice % 2 === 1 ? "alt" : ""}">
          ${linha
            .map((valor, coluna) => {
              const numero = typeof valor === "number";
              return `<td class="${numero ? "num" : ""}">${escaparHtmlRelatorio(valor)}</td>`;
            })
            .join("")}
        </tr>`,
        )
        .join("")
    : `<tr><td class="empty" colspan="${cabecalhos.length}">Nenhum registro encontrado.</td></tr>`;

  const cardsHtml = resumo.length
    ? `<section class="summary">${resumo
        .map(
          (item) => `
        <div class="summary-card">
          <span>${escaparHtmlRelatorio(item.label)}</span>
          <strong>${escaparHtmlRelatorio(item.valor)}</strong>
        </div>`,
        )
        .join("")}</section>`
    : "";

  janela.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaparHtmlRelatorio(titulo)} — ${escaparHtmlRelatorio(projetoNome)}</title>
<style>
  @page { size: A4 ${orientacao}; margin: 12mm 11mm 15mm; }
  :root {
    color-scheme: light;
    --navy: #17324D;
    --navy-2: #24445F;
    --amber: #D9A441;
    --ink: #243447;
    --muted: #667788;
    --line: #D9E0E7;
    --soft: #F4F7F9;
  }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--ink); background: #fff; font-family: "IBM Plex Sans", Arial, Helvetica, sans-serif; font-size: 9px; line-height: 1.4; }
  .report { width: 100%; }
  .topbar { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding: 0 0 12px; border-bottom: 3px solid var(--navy); }
  .brand { color: var(--navy); font-size: 9px; font-weight: 800; letter-spacing: 1.8px; text-transform: uppercase; }
  h1 { margin: 4px 0 3px; color: var(--navy); font-family: "Barlow Condensed", Arial, sans-serif; font-size: 22px; line-height: 1.05; letter-spacing: .2px; }
  .subtitle { color: var(--muted); font-size: 9px; }
  .meta { min-width: 180px; text-align: right; color: var(--muted); font-size: 8px; }
  .meta strong { display: block; color: var(--navy); font-size: 9px; margin-bottom: 3px; }
  .summary { display: grid; grid-template-columns: repeat(${Math.min(Math.max(resumo.length, 1), 5)}, 1fr); gap: 7px; margin: 12px 0 13px; }
  .summary-card { border: 1px solid var(--line); border-left: 3px solid var(--amber); border-radius: 6px; padding: 7px 9px; background: var(--soft); }
  .summary-card span { display: block; color: var(--muted); font-size: 7px; font-weight: 700; letter-spacing: .55px; text-transform: uppercase; }
  .summary-card strong { display: block; margin-top: 2px; color: var(--navy); font-family: "Barlow Condensed", Arial, sans-serif; font-size: 17px; line-height: 1; }
  .section-title { display: flex; align-items: center; gap: 7px; margin: 0 0 7px; color: var(--navy); font-size: 10px; font-weight: 800; }
  .section-title::before { content: ""; width: 3px; height: 13px; border-radius: 2px; background: var(--amber); }
  table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: ${cabecalhos.length >= 8 ? "7.5" : cabecalhos.length >= 6 ? "8" : "8.5"}px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { padding: 6px 5px; background: var(--navy); color: #fff; border: 1px solid var(--navy-2); text-align: left; font-size: 7px; font-weight: 800; letter-spacing: .45px; text-transform: uppercase; vertical-align: middle; }
  td { padding: 5px; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
  tbody tr.alt td { background: var(--soft); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .empty { padding: 18px !important; text-align: center; color: var(--muted); }
  .note { margin-top: 11px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--soft); color: var(--muted); font-size: 8px; }
  .footer { display: flex; justify-content: space-between; gap: 20px; margin-top: 14px; padding-top: 7px; border-top: 1px solid var(--line); color: var(--muted); font-size: 7px; }
  .actions { position: fixed; top: 14px; right: 14px; display: flex; gap: 7px; z-index: 10; }
  .actions button { border: 1px solid #C8D1DA; border-radius: 6px; padding: 7px 10px; background: #fff; color: var(--navy); font-weight: 700; cursor: pointer; }
  .actions .primary { border-color: var(--navy); background: var(--navy); color: #fff; }
  @media screen { body { background: #EEF1F4; padding: 28px; } .report { max-width: 1120px; margin: 0 auto; padding: 24px 26px; background: #fff; box-shadow: 0 10px 32px rgba(20,35,50,.09); } }
  @media print { .actions { display: none !important; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .note, .footer { break-inside: avoid; } }
</style>
</head>
<body>
<div class="actions"><button id="fechar-relatorio" type="button">Fechar</button><button id="imprimir-relatorio" class="primary" type="button">Imprimir / Salvar PDF</button></div>
<main class="report">
  <header class="topbar">
    <div><div class="brand">ALMOXARIFADO · Gestão local-first</div><h1>${escaparHtmlRelatorio(titulo)}</h1><div class="subtitle">Projeto: ${escaparHtmlRelatorio(projetoNome)}</div></div>
    <div class="meta"><strong>Relatório de equipamentos</strong>Emitido em ${escaparHtmlRelatorio(dataEmissao)}</div>
  </header>
  ${cardsHtml}
  <section><h2 class="section-title">Dados do relatório</h2><table><thead><tr>${cabecalhosHtml}</tr></thead><tbody>${linhasHtml}</tbody></table></section>
  <div class="note">Documento gerado a partir dos registros atuais do projeto. Os valores refletem o estado calculado no momento da emissão.</div>
  <footer class="footer"><span>ALMOXARIFADO · Gestão local-first</span><span>${escaparHtmlRelatorio(titulo)} · ${escaparHtmlRelatorio(new Date().toLocaleDateString("pt-BR"))}</span></footer>
</main>
</body></html>`);
  janela.document.close();
  janela.document.getElementById("fechar-relatorio")?.addEventListener("click", () => janela.close());
  janela.document.getElementById("imprimir-relatorio")?.addEventListener("click", () => {
    janela.focus();
    janela.print();
  });
  janela.focus();
}

export function imprimirRelatorioEquipamentosSituacao(
  projetoNome: string,
  linhas: RelatorioEquipamentoLinha[],
  resumo: ResumoSituacao,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos por situação",
    projetoNome,
    [
      "Equipamento",
      "Categoria",
      "Identificação",
      "Localização / Responsável",
      "Situação",
      "Saldo",
      "Disponível",
      "Em uso",
      "Manutenção",
      "Observações",
    ],
    linhas.map((linha) => [
      linha.equipamento.nome,
      linha.categoria?.nome ?? "—",
      linha.estoque.identificacao || linha.estoque.patrimonio || linha.estoque.serial || "—",
      localizacaoLinha(linha),
      situacaoLabel(linha.situacao),
      linha.estado.saldo,
      linha.estado.disponivel,
      linha.estado.apropriado,
      linha.estado.manutencao,
      linha.estoque.observacoes ?? "",
    ]),
    [
      { label: "Total", valor: resumo.total },
      { label: "Disponível", valor: resumo.disponivel },
      { label: "Em uso", valor: resumo.emUso },
      { label: "Manutenção", valor: resumo.manutencao },
      { label: "Encerrado", valor: resumo.encerrado },
    ],
  );
}

export function imprimirRelatorioEquipamentosEquipe(
  relatorio: RelatorioEquipamentosEquipe,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos por equipe",
    projetoNome,
    ["Equipe", "Total", "Disponível", "Em uso", "Manutenção", "Encerrado"],
    relatorio.linhas.map((linha) => [
      linha.equipeNome,
      linha.total,
      linha.disponivel,
      linha.emUso,
      linha.manutencao,
      linha.encerrado,
    ]),
    [
      { label: "Total", valor: relatorio.resumo.total },
      { label: "Disponível", valor: relatorio.resumo.disponivel },
      { label: "Em uso", valor: relatorio.resumo.emUso },
      { label: "Manutenção", valor: relatorio.resumo.manutencao },
      { label: "Encerrado", valor: relatorio.resumo.encerrado },
    ],
  );
}

export function imprimirRelatorioEquipamentosProprietario(
  relatorio: RelatorioEquipamentosProprietario,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos por proprietário",
    projetoNome,
    ["Proprietário", "Total", "Disponível", "Em uso", "Manutenção", "Encerrado"],
    relatorio.linhas.map((linha) => [
      linha.equipeNome,
      linha.total,
      linha.disponivel,
      linha.emUso,
      linha.manutencao,
      linha.encerrado,
    ]),
    [
      { label: "Proprietários", valor: relatorio.linhas.length },
      { label: "Total", valor: relatorio.resumo.total },
      { label: "Disponível", valor: relatorio.resumo.disponivel },
      { label: "Em uso", valor: relatorio.resumo.emUso },
      { label: "Manutenção", valor: relatorio.resumo.manutencao },
    ],
  );
}

export function imprimirRelatorioEquipamentosEmUso(
  relatorio: RelatorioEquipamentosEmUso,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos em uso",
    projetoNome,
    [
      "Equipamento",
      "Categoria",
      "Identificação",
      "Responsável",
      "Equipe",
      "Quantidade",
      "Observações",
    ],
    relatorio.linhas.map((linha) => [
      linha.equipamento.nome,
      linha.categoria?.nome ?? "—",
      linha.identificacao,
      linha.funcionario.nome,
      linha.equipe?.nome ?? "Sem equipe",
      linha.quantidade,
      linha.estoque.observacoes ?? "",
    ]),
    [
      { label: "Registros", valor: relatorio.totalRegistros },
      { label: "Quantidade", valor: relatorio.quantidade },
      { label: "Responsáveis", valor: relatorio.responsaveis },
      { label: "Equipes", valor: relatorio.equipes },
    ],
  );
}

export function imprimirRelatorioEquipamentosPorResponsavel(
  relatorio: RelatorioEquipamentosPorResponsavel,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos por responsável",
    projetoNome,
    [
      "Responsável",
      "CPF",
      "Equipe",
      "Equipamento",
      "Categoria",
      "Identificação",
      "Quantidade",
      "Observações",
    ],
    relatorio.linhas.flatMap((responsavel) =>
      responsavel.equipamentos.map((linha) => [
        responsavel.funcionario.nome,
        formatarCpf(responsavel.funcionario.cpf) || "—",
        responsavel.equipe?.nome ?? "Sem equipe",
        linha.equipamento.nome,
        linha.categoria?.nome ?? "—",
        linha.identificacao,
        linha.quantidade,
        linha.estoque.observacoes ?? "",
      ]),
    ),
    [
      { label: "Responsáveis", valor: relatorio.totalResponsaveis },
      { label: "Registros", valor: relatorio.totalRegistros },
      { label: "Quantidade", valor: relatorio.quantidade },
    ],
  );
}

export function imprimirRelatorioEquipamentosDisponibilidade(
  relatorio: RelatorioEquipamentosDisponibilidade,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Disponibilidade de equipamentos",
    projetoNome,
    [
      "Equipamento",
      "Categoria",
      "Identificação",
      "Estoque",
      "Disponível",
      "Em uso",
      "Manutenção",
      "Observações",
    ],
    relatorio.linhas.map((linha) => [
      linha.equipamento.nome,
      linha.categoria?.nome ?? "—",
      linha.identificacao,
      linha.quantidadeEstoque,
      linha.disponivel,
      linha.emUso,
      linha.manutencao,
      linha.estoque.observacoes ?? "",
    ]),
    [
      { label: "Equipamentos", valor: relatorio.totalEquipamentos },
      { label: "Estoque", valor: relatorio.quantidadeEstoque },
      { label: "Disponível", valor: relatorio.disponivel },
      { label: "Em uso", valor: relatorio.emUso },
      { label: "Manutenção", valor: relatorio.manutencao },
    ],
  );
}

export function imprimirRelatorioEquipamentosManutencao(
  relatorio: RelatorioEquipamentosManutencao,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos em manutenção",
    projetoNome,
    ["Equipamento", "Identificação / série / patrimônio", "Proprietário / equipe", "Quantidade", "Status", "Abertura", "Envio", "Retorno", "Observação inicial", "Última observação da manutenção"],
    relatorio.linhas.map((linha) => [
      linha.equipamento.nome,
      [
        `Identificação: ${linha.identificacao}`,
        `Número de série: ${linha.numeroSerie ?? "—"}`,
        `Patrimônio: ${linha.patrimonio ?? "—"}`,
      ].join("\n"),
      [linha.empresa?.nome ?? "—", linha.equipeProprietaria?.nome ?? "Projeto inteiro"].join(" / "),
      linha.quantidade,
      linha.statusManutencao ?? "—",
      linha.dataAbertura ?? "—",
      linha.dataEnvio ?? "—",
      linha.dataRetorno ?? "—",
      linha.observacaoInicial ?? "—",
      linha.observacaoManutencao ?? "—",
    ]),
    [
      { label: "Registros", valor: relatorio.totalRegistros },
      { label: "Quantidade", valor: relatorio.quantidade },
    ],
  );
}

export function imprimirRelatorioEquipamentosMovimentacoes(
  relatorio: RelatorioEquipamentosMovimentacoes,
  projetoNome: string,
) {
  imprimirTabelaRelatorioEquipamentos(
    "Movimentações de equipamentos",
    projetoNome,
    [
      "Data",
      "Tipo",
      "Equipamento",
      "Identificação",
      "Origem",
      "Destino",
      "Quantidade",
      "Documento",
      "Observações",
    ],
    relatorio.linhas.map((linha) => [
      formatarDataHoraRelatorio(linha.movimentacao.criado_em),
      rotuloTipoMovimentacao(linha.movimentacao.tipo),
      linha.equipamento?.nome ?? "—",
      linha.estoque?.identificacao ||
        linha.estoque?.patrimonio ||
        linha.estoque?.serial ||
        "Sem identificação",
      linha.funcionarioOrigem?.nome || linha.equipeOrigem?.nome || linha.movimentacao.tipo_origem,
      linha.funcionarioDestino?.nome ||
        linha.equipeDestino?.nome ||
        linha.movimentacao.tipo_destino,
      linha.movimentacao.quantidade,
      linha.estoque?.referencia_documento ?? "",
      linha.movimentacao.observacoes ?? "",
    ]),
    [
      { label: "Movimentações", valor: relatorio.totalMovimentacoes },
      { label: "Quantidade", valor: relatorio.quantidade },
    ],
  );
}

export function imprimirRelatorioEquipamentosEncerrados(
  projetoNome: string,
  linhas: RelatorioEquipamentoEncerradoLinha[],
) {
  imprimirTabelaRelatorioEquipamentos(
    "Equipamentos baixados / encerrados",
    projetoNome,
    [
      "Equipamento",
      "Categoria",
      "Identificação",
      "Proprietário",
      "Motivo",
      "Quantidade original",
      "Baixado",
      "Devolvido",
      "Observações",
    ],
    linhas.map((linha) => [
      linha.equipamento.nome,
      linha.categoria?.nome ?? "—",
      linha.estoque.identificacao || linha.estoque.patrimonio || linha.estoque.serial || "—",
      linha.empresa?.nome ?? "—",
      motivoEncerramentoLabel(linha.motivo),
      linha.quantidadeOriginal,
      linha.baixado,
      linha.devolvido,
      linha.estoque.observacoes ?? "",
    ]),
    [
      { label: "Registros", valor: linhas.length },
      {
        label: "Quantidade encerrada",
        valor: linhas.reduce((total, linha) => total + linha.quantidadeOriginal, 0),
      },
      {
        label: "Baixado",
        valor: linhas.reduce((total, linha) => total + linha.baixado, 0),
      },
      {
        label: "Devolvido",
        valor: linhas.reduce((total, linha) => total + linha.devolvido, 0),
      },
    ],
  );
}
