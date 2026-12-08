import { getDB } from "@/db/db";
import {
  criarContextoCalculoEstado,
  estadoEquipamentosRepo,
} from "@/services/equipamentos/estado-repo";
import { tituloMovimento } from "@/services/equipamentos/historico";
import type { MovimentacaoEquipamento, PainelEquipamentosDados, PainelEquipamentoItem } from "@/types";

function nomeOu(valor: string | null | undefined, padrao: string): string {
  return valor?.trim() || padrao;
}

function localizacao(
  movimento: MovimentacaoEquipamento | undefined,
  nomes: { equipes: Map<string, string>; funcionarios: Map<string, string>; empresas: Map<string, string> },
): string[] {
  if (!movimento) return [];
  const resolver = (tipo: MovimentacaoEquipamento["tipo_origem"], id: string) =>
    tipo === "EQUIPE"
      ? `Equipe: ${nomes.equipes.get(id) ?? "não localizada"}`
      : tipo === "FUNCIONARIO"
        ? `Funcionário: ${nomes.funcionarios.get(id) ?? "não localizado"}`
        : `Empresa: ${nomes.empresas.get(id) ?? "não localizada"}`;
  return [resolver(movimento.tipo_destino, movimento.destino_id)];
}

export async function montarPublicacaoPainelEquipamentos(projetoId: string): Promise<PainelEquipamentosDados> {
  const db = getDB();
  const [projeto, equipamentos, categorias, empresas, equipes, estoques, movimentacoes, funcionarios] = await Promise.all([
    db.projetos.get(projetoId),
    db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.empresas.where("projeto_id").equals(projetoId).toArray(),
    db.equipes.where("projeto_id").equals(projetoId).toArray(),
    db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
  ]);
  if (!projeto) throw new Error("Projeto ativo não localizado.");

  const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
  const contextoEstado = criarContextoCalculoEstado({
    estoques,
    equipamentos,
    equipesProjeto: equipes,
    movimentacoes,
  });
  const categoriaPorId = new Map(categorias.map((item) => [item.id, item.nome]));
  const empresaPorId = new Map(empresas.map((item) => [item.id, item.nome]));
  const equipePorId = new Map(equipes.map((item) => [item.id, item.nome]));
  const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item.nome]));
  const estoquesPorEquipamento = new Map<string, typeof estoques>();
  for (const estoque of estoques) {
    const lista = estoquesPorEquipamento.get(estoque.equipamento_id) ?? [];
    lista.push(estoque);
    estoquesPorEquipamento.set(estoque.equipamento_id, lista);
  }
  const movimentacoesPorEstoque = new Map<string, typeof movimentacoes>();
  for (const movimentacao of movimentacoes) {
    const historico = movimentacoesPorEstoque.get(movimentacao.estoque_equipamento_id) ?? [];
    historico.push(movimentacao);
    movimentacoesPorEstoque.set(movimentacao.estoque_equipamento_id, historico);
  }

  const itens: PainelEquipamentoItem[] = [];
  for (const estoque of estoques.filter((item) => item.ativo !== false)) {
    const equipamento = equipamentoPorId.get(estoque.equipamento_id);
    if (!equipamento) continue;
    const estado = await estadoEquipamentosRepo.calcular(projetoId, estoque.id, contextoEstado);
    const responsaveis = [...estado.funcionarios.entries()]
      .filter(([, quantidade]) => quantidade > 0)
      .map(([id]) => funcionarioPorId.get(id) ?? "Funcionário não localizado");
    const historico = [...(movimentacoesPorEstoque.get(estoque.id) ?? [])]
      .sort((a, b) => `${b.data}|${b.criado_em}|${b.id}`.localeCompare(`${a.data}|${a.criado_em}|${a.id}`));
    const ultima = historico[0];
    const status: PainelEquipamentoItem["status"] = estado.saldo <= 0
      ? "SEM_SALDO"
      : estado.apropriado > 0
        ? "EM_USO"
        : estado.manutencao > 0
          ? "MANUTENCAO"
          : estado.almoxarifado > 0
            ? "ALMOXARIFADO"
            : "OUTRO";
    itens.push({
      id: estoque.id,
      equipamento_id: equipamento.id,
      nome: equipamento.nome,
      categoria: categoriaPorId.get(equipamento.categoria_id) ?? null,
      marca: equipamento.marca ?? null,
      modelo: equipamento.modelo ?? null,
      descricao: equipamento.descricao ?? null,
      controle: equipamento.tipo_controle,
      proprietario: empresaPorId.get(estoque.empresa_id) ?? null,
      equipe_proprietaria: equipePorId.get(estoque.equipe_id ?? "") ?? null,
      vinculo: estoque.vinculo,
      identificacao: estoque.identificacao ?? null,
      serial: estoque.serial ?? null,
      patrimonio: estoque.patrimonio ?? null,
      quantidade: estado.quantidade,
      saldo: estado.saldo,
      almoxarifado: estado.almoxarifado,
      em_uso: estado.apropriado,
      manutencao: estado.manutencao,
      status,
      responsaveis: [...new Set(responsaveis)],
      localizacao: localizacao(ultima, { equipes: equipePorId, funcionarios: funcionarioPorId, empresas: empresaPorId }),
      ultima_movimentacao: ultima
        ? { tipo: tituloMovimento(ultima.tipo), data: ultima.data, observacoes: ultima.observacoes ?? null }
        : null,
    });
  }

  // Equipamentos sem lote físico continuam visíveis no catálogo, mas não
  // interferem no saldo nem na origem dos registros físicos.
  for (const equipamento of equipamentos.filter((item) => !estoquesPorEquipamento.has(item.id) && item.ativo !== false)) {
    itens.push({
      id: `${equipamento.id}:catalogo`, equipamento_id: equipamento.id, nome: equipamento.nome,
      categoria: categoriaPorId.get(equipamento.categoria_id) ?? null, marca: equipamento.marca ?? null,
      modelo: equipamento.modelo ?? null, descricao: equipamento.descricao ?? null,
      controle: equipamento.tipo_controle, proprietario: null, equipe_proprietaria: null, vinculo: "PROPRIO",
      identificacao: null, serial: null, patrimonio: null, quantidade: 0, saldo: 0,
      almoxarifado: 0, em_uso: 0, manutencao: 0, status: "SEM_SALDO", responsaveis: [], localizacao: [], ultima_movimentacao: null,
    });
  }

  return {
    formato: "ALMOXARIFADO_PAINEL_EQUIPAMENTOS", versao: 1, projeto_id: projetoId,
    projeto_nome: projeto.nome, atualizado_em: new Date().toISOString(),
    itens: itens.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id)),
  };
}
