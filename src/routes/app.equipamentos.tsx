import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Check,
  ChevronsUpDown,
  Eye,
  ClipboardList,
  Warehouse,
  Wrench,
  UserRound,
  PackageCheck,
  PackageOpen,
  ArrowRightLeft,
  Truck,
  Building2,
  CircleAlert,
  CircleCheck,
  Ban,
  Pencil,
  Plus,
  Search,
  Trash2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  FileText,
  FileSpreadsheet,
  Printer,
  Link2,
  Unlink2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Combobox } from "@/components/common/Combobox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useProjetoAtivoId } from "@/hooks/useAppData";
import { useLiveQuery } from "dexie-react-hooks";
import { configuracoesRepo } from "@/services/configuracoes-repo";
import { getDB } from "@/db/db";
import { equipamentosRepo } from "@/services/equipamentos/repo";
import { categoriasEquipamentosRepo } from "@/services/equipamentos/categorias-repo";
import { estoqueEquipamentosRepo } from "@/services/equipamentos/estoque-repo";
import { movimentacoesEquipamentosRepo } from "@/services/equipamentos/movimentacoes-repo";
import { manutencoesEquipamentosRepo } from "@/services/equipamentos/manutencoes-repo";
import { documentosRepo } from "@/services/documentos-repo";
import { financeiroDocumentosEquipamentosRepo } from "@/services/equipamentos/financeiro-documentos-repo";
import {
  resolverCustoRecorrenteUnitario,
  resolverValorUnitario,
} from "@/services/equipamentos/custos";

import type {
  CategoriaEquipamento,
  Empresa,
  Equipe,
  Equipamento,
  EquipamentoTipoControle,
  EquipamentoVinculo,
  EstoqueEquipamento,
  MovimentacaoEquipamento,
  Funcionario,
  ManutencaoEquipamento,
  ManutencaoEquipamentoTipo,
  Documento,
  DocumentoItem,
  ManutencaoDocumento,
  ApropriacaoFinanceiraEquipamento,
} from "@/types";
import {
  manutencaoEquipamentoTipoLabel,
  manutencaoEquipamentoStatusLabel,
  manutencaoEquipamentoDetalhamentoLabel,
} from "@/types";

export const Route = createFileRoute("/app/equipamentos")({
  ssr: false,
  component: EquipamentosPage,
});

type Formulario = {
  situacao: "ATIVO" | "PLANEJADO";
  nome: string;
  categoria_id: string;
  tipo_controle: EquipamentoTipoControle;
  marca: string;
  modelo: string;
  descricao: string;
  valor_referencia: string;
  custo_recorrente: string;
  vida_util_meses: string;
  periodicidade_custo: "HORA" | "DIA" | "SEMANA" | "MES" | "ANO" | "";
};

type EstoqueEquipamentoUI = EstoqueEquipamento & { ativo?: boolean };
type EstoqueEdicaoFormulario = Pick<EstoqueEquipamento, "patrimonio" | "identificacao" | "serial" | "referencia_documento" | "observacoes">;

type ManutencaoFormulario = {
  tipo: ManutencaoEquipamentoTipo;
  motivo: string;
  descricao_servico: string;
  empresa_id: string;
  data_previsao_retorno: string;
  resultado: string;
  observacoes: string;
};

type ManutencaoRetroativaFormulario = ManutencaoFormulario & {
  estoque_equipamento_id: string;
  quantidade: string;
  data_abertura: string;
  data_envio: string;
  data_retorno: string;
};

type EstoqueFormulario = {
  equipamento_id: string;
  empresa_id: string;
  vinculo: EquipamentoVinculo;
  equipe_id: string;
  quantidade: string;
  patrimonio: string;
  identificacao: string;
  serial: string;
  data_entrada: string;
  referencia_documento: string;
  observacoes: string;
  valor_unitario: string;
  custo_recorrente_unitario: string;
  periodicidade_custo: "HORA" | "DIA" | "SEMANA" | "MES" | "ANO" | "";
};

// Dados restaurados/importados podem conter identificadores numéricos
// (principalmente serial e patrimônio). A interface sempre os trata como
// texto, preservando zeros à esquerda e evitando chamadas de trim em valores
// que não sejam string.
function textoSeguro(valor: unknown): string {
  return valor == null ? "" : String(valor);
}

const formularioInicial: Formulario = {
  situacao: "ATIVO",
  nome: "",
  categoria_id: "",
  tipo_controle: "INDIVIDUAL",
  marca: "",
  modelo: "",
  descricao: "",
  valor_referencia: "",
  custo_recorrente: "",
  vida_util_meses: "",
  periodicidade_custo: "",
};

function manutencaoFormularioInicial(): ManutencaoFormulario {
  return {
    tipo: "CORRETIVA",
    motivo: "",
    descricao_servico: "",
    empresa_id: "",
    data_previsao_retorno: "",
    resultado: "",
    observacoes: "",
  };
}

function manutencaoRetroativaFormularioInicial(estoqueId = ""): ManutencaoRetroativaFormulario {
  return {
    ...manutencaoFormularioInicial(),
    estoque_equipamento_id: estoqueId,
    quantidade: "1",
    data_abertura: new Date().toISOString().slice(0, 10),
    data_envio: "",
    data_retorno: "",
  };
}

function estoqueFormularioInicial(equipamentoId = ""): EstoqueFormulario {
  return {
    equipamento_id: equipamentoId,
    empresa_id: "",
    vinculo: "PROPRIO",
    equipe_id: "",
    quantidade: "1",
    patrimonio: "",
    identificacao: "",
    serial: "",
    data_entrada: new Date().toISOString().slice(0, 10),
    referencia_documento: "",
    observacoes: "",
    valor_unitario: "",
    custo_recorrente_unitario: "",
    periodicidade_custo: "",
  };
}

function FiltroMultiplo({
  label,
  opcoes,
  selecionados,
  onChange,
}: {
  label: string;
  opcoes: Array<{ value: string; label: string }>;
  selecionados: string[];
  onChange: (valores: string[]) => void;
}) {
  const alternar = (valor: string) => {
    onChange(
      selecionados.includes(valor)
        ? selecionados.filter((item) => item !== valor)
        : [...selecionados, valor],
    );
  };

  const resumo = selecionados.length === 0
    ? "Todos"
    : selecionados.length === 1
      ? opcoes.find((item) => item.value === selecionados[0])?.label ?? "1 selecionado"
      : `${selecionados.length} selecionados`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="h-10 min-w-[170px] justify-between gap-2 bg-background">
          <span className="truncate text-left">{label}: {resumo}</span>
          {selecionados.length > 0 ? (
            <Badge variant="secondary" className="shrink-0 px-1.5">{selecionados.length}</Badge>
          ) : (
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(300px,calc(100vw-2rem))] p-2">
        <div className="flex items-center justify-between border-b px-2 pb-2">
          <span className="text-sm font-semibold">{label}</span>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange([])} disabled={selecionados.length === 0}>
            Limpar
          </Button>
        </div>
        <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {opcoes.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">Nenhum item presente nos dados exibidos.</p> : opcoes.map((opcao) => {
            const marcado = selecionados.includes(opcao.value);
            return (
              <button key={opcao.value} type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => alternar(opcao.value)}>
                <span className={`flex size-4 shrink-0 items-center justify-center rounded-sm border ${marcado ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>
                  {marcado && <Check className="size-3" />}
                </span>
                <span className="min-w-0 flex-1 break-words">{opcao.label}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function escaparHtmlEquipamentos(valor: unknown): string {
  return String(valor ?? "—")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
    .replaceAll("\n", "<br />");
}

function EquipamentosPage() {
  const [paginaCatalogo, setPaginaCatalogo] = useState(0);
  const [itensPorPagina, setItensPorPagina] = useState(25);
  const [projetoId] = useProjetoAtivoId();
  const configuracao = useLiveQuery(
    () => (projetoId ? configuracoesRepo.obter(projetoId) : undefined),
    [projetoId],
  );
  const financeiroEquipamentosAtivo = configuracao?.modulos.financeiro_equipamentos === true;
  const manutencaoEquipamentosAtivo = configuracao?.modulos.manutencao_equipamentos === true;
  const documentosEquipamentosAtivo = configuracao?.modulos.documentos === true && configuracao?.documentos.habilitado === true;
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([]);
  const [estoques, setEstoques] = useState<EstoqueEquipamentoUI[]>([]);
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoEquipamento[]>([]);
  const [manutencoes, setManutencoes] = useState<ManutencaoEquipamento[]>([]);
  const [categorias, setCategorias] = useState<CategoriaEquipamento[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [manutencaoDocumentos, setManutencaoDocumentos] = useState<Map<string, ManutencaoDocumento[]>>(new Map());
  const [apropriacoesFinanceiras, setApropriacoesFinanceiras] = useState<ApropriacaoFinanceiraEquipamento[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroOperacionais, setFiltroOperacionais] = useState<Array<"almoxarifado" | "emUso" | "manutencao">>([]);
  const [filtroCategorias, setFiltroCategorias] = useState<string[]>([]);
  const [filtroProprietarios, setFiltroProprietarios] = useState<string[]>([]);
  const [filtroEquipes, setFiltroEquipes] = useState<string[]>([]);
  const [filtroControles, setFiltroControles] = useState<string[]>([]);
  const [filtroVinculos, setFiltroVinculos] = useState<string[]>([]);
  const [filtroSituacoes, setFiltroSituacoes] = useState<string[]>([]);
  const [formulario, setFormulario] = useState<Formulario>(formularioInicial);
  const [estoqueFormulario, setEstoqueFormulario] = useState<EstoqueFormulario>(estoqueFormularioInicial());
  const [editando, setEditando] = useState<Equipamento | null>(null);
  const [equipamentoDetalhe, setEquipamentoDetalhe] = useState<Equipamento | null>(null);
  const [equipamentoExclusaoPendente, setEquipamentoExclusaoPendente] = useState<Equipamento | null>(null);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [dialogEstoque, setDialogEstoque] = useState(false);
  const [dialogNovaCategoria, setDialogNovaCategoria] = useState(false);
  const [novaCategoria, setNovaCategoria] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [historicosAbertos, setHistoricosAbertos] = useState<Set<string>>(new Set());
  const [estoqueFinanceiroEditando, setEstoqueFinanceiroEditando] = useState<EstoqueEquipamentoUI | null>(null);
  const [estoqueEditando, setEstoqueEditando] = useState<EstoqueEquipamentoUI | null>(null);
  const [estoqueEdicaoFormulario, setEstoqueEdicaoFormulario] = useState<EstoqueEdicaoFormulario>({ patrimonio: "", identificacao: "", serial: "", referencia_documento: "", observacoes: "" });
  const [estoqueFinanceiroFormulario, setEstoqueFinanceiroFormulario] = useState({
    valor_unitario: "",
    custo_recorrente_unitario: "",
    periodicidade_custo: "" as EstoqueFormulario["periodicidade_custo"],
  });
  const [manutencaoEditando, setManutencaoEditando] = useState<ManutencaoEquipamento | null>(null);
  const [manutencaoFormulario, setManutencaoFormulario] = useState<ManutencaoFormulario>(manutencaoFormularioInicial());
  const [manutencaoRetroativaFormulario, setManutencaoRetroativaFormulario] = useState<ManutencaoRetroativaFormulario>(manutencaoRetroativaFormularioInicial());
  const [dialogManutencao, setDialogManutencao] = useState(false);
  const [dialogManutencaoRetroativa, setDialogManutencaoRetroativa] = useState(false);
  const [dialogDocumentosManutencao, setDialogDocumentosManutencao] = useState(false);
  const [documentosManutencaoEditando, setDocumentosManutencaoEditando] = useState<ManutencaoEquipamento | null>(null);
  const [documentoSelecionadoId, setDocumentoSelecionadoId] = useState("");
  const [apropriacaoDocumentoId, setApropriacaoDocumentoId] = useState("");
  const [apropriacaoDocumentoItemId, setApropriacaoDocumentoItemId] = useState("");
  const [apropriacaoDocumentosItens, setApropriacaoDocumentosItens] = useState<DocumentoItem[]>([]);
  const [valorApropriacao, setValorApropriacao] = useState("");

  const carregar = useCallback(async () => {
    if (!projetoId) return;
    const db = getDB();
    const [
      equipamentosData,
      estoquesData,
      movimentacoesData,
      manutencoesData,
      documentosManutencoesData,
      categoriasData,
      empresasData,
      equipesData,
      funcionariosData,
      documentosData,
      apropriacoesData,
    ] = await Promise.all([
      db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      manutencoesEquipamentosRepo.listar(projetoId),
      documentosEquipamentosAtivo
        ? financeiroDocumentosEquipamentosRepo.listarDocumentosDasManutencoesDoProjeto(projetoId)
        : Promise.resolve([] as ManutencaoDocumento[]),
      categoriasEquipamentosRepo.listar(projetoId),
      db.empresas.where("projeto_id").equals(projetoId).filter((e) => e.ativo).toArray(),
      db.equipes.where("projeto_id").equals(projetoId).filter((e) => e.ativo).toArray(),
      db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
      documentosEquipamentosAtivo ? documentosRepo.listar(projetoId) : Promise.resolve([] as Documento[]),
      financeiroEquipamentosAtivo ? financeiroDocumentosEquipamentosRepo.listarApropriacoes(projetoId) : Promise.resolve([] as ApropriacaoFinanceiraEquipamento[]),
    ]);
    const estoquesNormalizados = estoquesData.map((estoque) =>
      estoque.ativo === undefined ? { ...estoque, ativo: true } : estoque,
    );
    const legados = estoquesNormalizados.filter((estoque) => estoque.ativo === true && estoquesData.find((item) => item.id === estoque.id)?.ativo === undefined);
    if (legados.length) {
      await db.estoque_equipamentos.bulkPut(legados);
    }

    setEquipamentos(equipamentosData);
    setEstoques(estoquesNormalizados);
    setMovimentacoes(movimentacoesData);
    setManutencoes(manutencoesData);
    setCategorias(categoriasData.filter((c) => c.ativo));
    setEmpresas(empresasData);
    setEquipes(equipesData);
    setFuncionarios(funcionariosData);
    setDocumentos(documentosData);
    setApropriacoesFinanceiras(apropriacoesData);

    const documentosPorManutencao = new Map<string, ManutencaoDocumento[]>();
    for (const vinculo of documentosManutencoesData) {
      const vinculos = documentosPorManutencao.get(vinculo.manutencao_id) ?? [];
      vinculos.push(vinculo);
      documentosPorManutencao.set(vinculo.manutencao_id, vinculos);
    }
    setManutencaoDocumentos(documentosPorManutencao);
  }, [projetoId, documentosEquipamentosAtivo, financeiroEquipamentosAtivo]);

  useEffect(() => { void carregar(); }, [carregar]);

  const categoriaPorId = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias]);
  const empresaPorId = useMemo(() => new Map(empresas.map((e) => [e.id, e.nome])), [empresas]);
  const marcasCadastradas = useMemo(() => {
    const marcas = new Map<string, string>();

    for (const equipamento of equipamentos) {
      const marca = textoSeguro(equipamento.marca).trim();
      if (!marca) continue;

      const chave = marca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (!marcas.has(chave)) marcas.set(chave, marca);
    }

    return [...marcas.values()].sort((a, b) =>
      a.localeCompare(b, "pt-BR", { sensitivity: "base" }),
    );
  }, [equipamentos]);
  const equipePorId = useMemo(() => new Map(equipes.map((e) => [e.id, e.nome])), [equipes]);
  const apropriadoPorManutencao = useMemo(() => {
    const totais = new Map<string, number>();
    for (const apropriacao of apropriacoesFinanceiras) {
      if (!apropriacao.manutencao_id) continue;
      totais.set(
        apropriacao.manutencao_id,
        (totais.get(apropriacao.manutencao_id) ?? 0) + apropriacao.valor,
      );
    }
    return totais;
  }, [apropriacoesFinanceiras]);
  const textoBuscaEquipamentoPorId = useMemo(() => {
    const textos = new Map<string, string>();
    for (const equipamento of equipamentos) {
      textos.set(
        equipamento.id,
        [
          equipamento.nome,
          equipamento.marca,
          equipamento.modelo,
          equipamento.descricao,
          categoriaPorId.get(equipamento.categoria_id),
        ].join(" ").toLowerCase(),
      );
    }
    return textos;
  }, [equipamentos, categoriaPorId]);
  const textoBuscaEstoquePorId = useMemo(() => {
    const textos = new Map<string, string>();
    for (const estoque of estoques) {
      textos.set(
        estoque.id,
        [
          empresaPorId.get(estoque.empresa_id),
          equipePorId.get(estoque.equipe_id ?? "") ?? "Projeto inteiro",
          estoque.patrimonio,
          estoque.identificacao,
          estoque.serial,
          estoque.vinculo,
        ].join(" ").toLowerCase(),
      );
    }
    return textos;
  }, [estoques, empresaPorId, equipePorId]);
  const termoBuscaEquipamentos = busca.trim().toLowerCase();
  const estoquePorEquipamento = useMemo(() => {
    const map = new Map<string, EstoqueEquipamento[]>();
    for (const estoque of estoques) {
      let grupo = map.get(estoque.equipamento_id);
      if (!grupo) {
        grupo = [];
        map.set(estoque.equipamento_id, grupo);
      }
      grupo.push(estoque);
    }
    return map;
  }, [estoques]);
  type ResumoEstoque = {
    quantidade: number;
    saldo: number;
    almoxarifado: number;
    manutencao: number;
    apropriado: number;
    disponivel: number;
  };

  const resumoPorEstoque = useMemo(() => {
    const resultado = new Map<string, ResumoEstoque>();

    for (const estoque of estoques) {
      if (estoque.ativo === false) continue;
      resultado.set(estoque.id, {
        quantidade: estoque.quantidade,
        saldo: estoque.quantidade,
        almoxarifado: estoque.quantidade,
        manutencao: 0,
        apropriado: 0,
        disponivel: estoque.quantidade,
      });
    }

    const movimentos = [...movimentacoes].sort((a, b) =>
      `${a.criado_em}|${a.id}`.localeCompare(`${b.criado_em}|${b.id}`),
    );

    for (const movimento of movimentos) {
      const estado = resultado.get(movimento.estoque_equipamento_id);
      if (!estado) continue;
      const q = Math.max(0, movimento.quantidade);

      const retirarDaOrigem = (parte: MovimentacaoEquipamento["tipo_origem"], id: string) => {
        if (parte === "EQUIPE") {
          const equipe = equipes.find((item) => item.id === id);
          const nome = equipe?.nome.trim().toLowerCase();
          if (nome === "almoxarifado") estado.almoxarifado -= q;
          if (nome === "manutenção") estado.manutencao -= q;
        } else if (parte === "FUNCIONARIO") {
          estado.apropriado -= q;
        }
      };

      const adicionarAoDestino = (parte: MovimentacaoEquipamento["tipo_destino"], id: string) => {
        if (parte === "EQUIPE") {
          const equipe = equipes.find((item) => item.id === id);
          const nome = equipe?.nome.trim().toLowerCase();
          if (nome === "almoxarifado") estado.almoxarifado += q;
          if (nome === "manutenção") estado.manutencao += q;
        } else if (parte === "FUNCIONARIO") {
          estado.apropriado += q;
        }
      };

      switch (movimento.tipo) {
        case "ENTRADA":
          break;
        case "SINALIZAR_MANUTENCAO":
          retirarDaOrigem(movimento.tipo_origem, movimento.origem_id);
          adicionarAoDestino(movimento.tipo_destino, movimento.destino_id);
          break;
        case "ENVIO":
          if (movimento.tipo_origem === "EQUIPE") {
            const origem = equipes.find((item) => item.id === movimento.origem_id);
            const nomeOrigem = origem?.nome.trim().toLowerCase();
            if (nomeOrigem === "almoxarifado") {
              estado.almoxarifado -= q;
              estado.manutencao += q;
            }
            // Se a origem já é Manutenção, o envio externo não altera a contagem.
          } else if (movimento.tipo_origem === "FUNCIONARIO") {
            // Compatibilidade com históricos antigos.
            estado.apropriado -= q;
            estado.manutencao += q;
          }
          break;
        case "MANUTENCAO":
          // Histórico antigo: preserva a semântica física anterior.
          if (movimento.tipo_origem === "EQUIPE" && movimento.origem_id === equipes.find((e) => e.nome.trim().toLowerCase() === "almoxarifado")?.id) {
            estado.almoxarifado -= q;
            estado.manutencao += q;
          } else if (movimento.tipo_origem === "FUNCIONARIO") {
            estado.apropriado -= q;
            estado.manutencao += q;
          }
          break;
        case "RETIRADA_MANUTENCAO":
          if (movimento.origem_id === equipes.find((e) => e.nome.trim().toLowerCase() === "almoxarifado")?.id) {
            estado.almoxarifado -= q;
            estado.manutencao += q;
          }
          // Se já estava em Manutenção, o envio externo não reduz o saldo.
          break;
        case "RETORNO_MANUTENCAO":
          estado.manutencao -= q;
          estado.almoxarifado += q;
          break;
        case "DEVOLUCAO_FORNECEDOR":
        case "BAIXA":
          retirarDaOrigem(movimento.tipo_origem, movimento.origem_id);
          break;
        default:
          retirarDaOrigem(movimento.tipo_origem, movimento.origem_id);
          adicionarAoDestino(movimento.tipo_destino, movimento.destino_id);
          break;
      }
    }

    for (const [id, estado] of resultado) {
      const estoque = estoques.find((item) => item.id === id);
      if (!estoque) continue;
      // Saldo físico considera somente devoluções/baixas ainda pendentes.
      // REENTRADA desfaz a última devolução/baixa pendente, exatamente como
      // a regra do repositório de movimentações.
      const pendencias: Array<{ tipo: "DEVOLUCAO_FORNECEDOR" | "BAIXA"; restante: number }> = [];
      for (const movimento of movimentos) {
        if (movimento.estoque_equipamento_id !== id) continue;

        if (movimento.tipo === "DEVOLUCAO_FORNECEDOR" || movimento.tipo === "BAIXA") {
          pendencias.push({ tipo: movimento.tipo, restante: Math.max(0, movimento.quantidade) });
          continue;
        }

        if (movimento.tipo === "REENTRADA") {
          let restante = Math.max(0, movimento.quantidade);
          while (restante > 0 && pendencias.length > 0) {
            const pendencia = pendencias[pendencias.length - 1];
            if (!pendencia) break;
            const aplicada = Math.min(restante, pendencia.restante);
            pendencia.restante -= aplicada;
            restante -= aplicada;
            if (pendencia.restante <= 0) pendencias.pop();
          }
        }
      }

      const devolvido = pendencias
        .filter((item) => item.tipo === "DEVOLUCAO_FORNECEDOR")
        .reduce((total, item) => total + item.restante, 0);
      const baixado = pendencias
        .filter((item) => item.tipo === "BAIXA")
        .reduce((total, item) => total + item.restante, 0);

      estado.saldo = Math.max(0, estoque.quantidade - devolvido - baixado);
      estado.quantidade = estoque.quantidade;
      estado.almoxarifado = Math.max(0, estado.almoxarifado);
      estado.manutencao = Math.max(0, estado.manutencao);
      estado.apropriado = Math.max(0, estado.apropriado);
      estado.disponivel = estado.almoxarifado;
    }

    return resultado;
  }, [estoques, movimentacoes, equipes]);

  const resumoPorEquipamento = useMemo(() => {
    const mapa = new Map<string, ResumoEstoque>();
    for (const estoque of estoques) {
      if (estoque.ativo === false) continue;
      const resumo = resumoPorEstoque.get(estoque.id);
      if (!resumo) continue;
      const atual = mapa.get(estoque.equipamento_id) ?? {
        quantidade: 0, saldo: 0, almoxarifado: 0, manutencao: 0, apropriado: 0, disponivel: 0,
      };
      atual.quantidade += resumo.quantidade;
      atual.saldo += resumo.saldo;
      atual.almoxarifado += resumo.almoxarifado;
      atual.manutencao += resumo.manutencao;
      atual.apropriado += resumo.apropriado;
      atual.disponivel += resumo.disponivel;
      mapa.set(estoque.equipamento_id, atual);
    }
    return mapa;
  }, [estoques, resumoPorEstoque]);

  const estoquesFiltradosPorEquipamento = useMemo(() => {
    const termo = termoBuscaEquipamentos;
    const resultado = new Map<string, EstoqueEquipamentoUI[]>();

    for (const equipamento of equipamentos) {
      const registrosAtivos = (estoquePorEquipamento.get(equipamento.id) ?? [])
        .filter((item) => item.ativo !== false);
      const textoEquipamento = textoBuscaEquipamentoPorId.get(equipamento.id) ?? "";
      const equipamentoAtendeBusca = !termo || textoEquipamento.includes(termo);

      if (filtroCategorias.length > 0 && !filtroCategorias.includes(equipamento.categoria_id)) continue;
      if (filtroControles.length > 0 && !filtroControles.includes(equipamento.tipo_controle)) continue;
      if (filtroSituacoes.length > 0) {
        const situacao = equipamento.ativo === false
          ? "INATIVO"
          : equipamento.situacao === "PLANEJADO"
            ? "PLANEJADO"
            : "ATIVO";
        if (!filtroSituacoes.includes(situacao)) continue;
      }

      const registros = registrosAtivos.filter((registro) => {
        if (filtroProprietarios.length > 0 && !filtroProprietarios.includes(registro.empresa_id)) return false;
        const equipeId = registro.equipe_id ?? "__projeto__";
        if (filtroEquipes.length > 0 && !filtroEquipes.includes(equipeId)) return false;
        if (filtroVinculos.length > 0 && !filtroVinculos.includes(registro.vinculo)) return false;
        if (!termo || equipamentoAtendeBusca) return true;

        return textoBuscaEstoquePorId.get(registro.id)?.includes(termo) ?? false;
      });

      const exigeLoteCorrespondente = filtroProprietarios.length > 0
        || filtroEquipes.length > 0
        || filtroVinculos.length > 0
        || (Boolean(termo) && !equipamentoAtendeBusca);

      if (exigeLoteCorrespondente && registros.length === 0) continue;
      resultado.set(equipamento.id, registros);
    }

    return resultado;
  }, [termoBuscaEquipamentos, equipamentos, estoquePorEquipamento, textoBuscaEquipamentoPorId, textoBuscaEstoquePorId, filtroCategorias, filtroControles, filtroEquipes, filtroProprietarios, filtroSituacoes, filtroVinculos]);

  const resumoFiltradoPorEquipamento = useMemo(() => {
    const resultado = new Map<string, ResumoEstoque>();
    for (const [equipamentoId, registros] of estoquesFiltradosPorEquipamento) {
      const resumo = { quantidade: 0, saldo: 0, almoxarifado: 0, manutencao: 0, apropriado: 0, disponivel: 0 };
      for (const registro of registros) {
        const estado = resumoPorEstoque.get(registro.id);
        if (!estado) continue;
        resumo.quantidade += estado.quantidade;
        resumo.saldo += estado.saldo;
        resumo.almoxarifado += estado.almoxarifado;
        resumo.manutencao += estado.manutencao;
        resumo.apropriado += estado.apropriado;
        resumo.disponivel += estado.disponivel;
      }
      resultado.set(equipamentoId, resumo);
    }
    return resultado;
  }, [estoquesFiltradosPorEquipamento, resumoPorEstoque]);

  const filtrados = useMemo(() => equipamentos.filter((equipamento) => {
    const resumo = resumoFiltradoPorEquipamento.get(equipamento.id);
    if (!resumo) return false;
    if (filtroOperacionais.length === 0) return true;
    return filtroOperacionais.some((filtro) =>
      filtro === "almoxarifado" ? resumo.almoxarifado > 0
        : filtro === "emUso" ? resumo.apropriado > 0
          : resumo.manutencao > 0,
    );
  }), [equipamentos, filtroOperacionais, resumoFiltradoPorEquipamento]);

  const totalPaginasCatalogo = Math.max(1, Math.ceil(filtrados.length / itensPorPagina));
  const paginaCatalogoSegura = Math.min(paginaCatalogo, totalPaginasCatalogo - 1);
  const equipamentosVisiveis = useMemo(() => {
    const inicio = paginaCatalogoSegura * itensPorPagina;
    return filtrados.slice(inicio, inicio + itensPorPagina);
  }, [filtrados, itensPorPagina, paginaCatalogoSegura]);

  useEffect(() => {
    setPaginaCatalogo(0);
  }, [busca, filtroOperacionais, filtroCategorias, filtroProprietarios, filtroEquipes, filtroControles, filtroVinculos, filtroSituacoes, itensPorPagina]);

  const opcoesFiltroDinamicas = useMemo(() => {
    type CampoFiltro = "categoria" | "proprietario" | "equipe" | "controle" | "vinculo" | "situacao";
    const selecionadosPorCampo: Record<CampoFiltro, string[]> = {
      categoria: filtroCategorias,
      proprietario: filtroProprietarios,
      equipe: filtroEquipes,
      controle: filtroControles,
      vinculo: filtroVinculos,
      situacao: filtroSituacoes,
    };
    const presentes = (campo: CampoFiltro) => {
      const categoriasPresentes = new Set<string>();
      const controlesPresentes = new Set<string>();
      const situacoesPresentes = new Set<string>();
      const proprietariosPresentes = new Set<string>();
      const equipesPresentes = new Set<string>();
      const vinculosPresentes = new Set<string>();

      for (const equipamento of equipamentos) {
        const situacao = equipamento.ativo === false ? "INATIVO" : equipamento.situacao === "PLANEJADO" ? "PLANEJADO" : "ATIVO";
        if (campo !== "categoria" && filtroCategorias.length && !filtroCategorias.includes(equipamento.categoria_id)) continue;
        if (campo !== "controle" && filtroControles.length && !filtroControles.includes(equipamento.tipo_controle)) continue;
        if (campo !== "situacao" && filtroSituacoes.length && !filtroSituacoes.includes(situacao)) continue;
        const registros = (estoquePorEquipamento.get(equipamento.id) ?? []).filter((registro) => {
          if (registro.ativo === false) return false;
          if (campo !== "proprietario" && filtroProprietarios.length && !filtroProprietarios.includes(registro.empresa_id)) return false;
          if (campo !== "equipe" && filtroEquipes.length && !filtroEquipes.includes(registro.equipe_id ?? "__projeto__")) return false;
          if (campo !== "vinculo" && filtroVinculos.length && !filtroVinculos.includes(registro.vinculo)) return false;
          if (!termoBuscaEquipamentos) return true;
          const textoCompleto = `${textoBuscaEquipamentoPorId.get(equipamento.id) ?? ""} ${textoBuscaEstoquePorId.get(registro.id) ?? ""}`;
          return textoCompleto.includes(termoBuscaEquipamentos);
        });
        const temRegistro = registros.length > 0 || (!filtroProprietarios.length && !filtroEquipes.length && !filtroVinculos.length && !termoBuscaEquipamentos);
        if (!temRegistro) continue;
        categoriasPresentes.add(equipamento.categoria_id);
        controlesPresentes.add(equipamento.tipo_controle);
        situacoesPresentes.add(situacao);
        for (const registro of registros) {
          proprietariosPresentes.add(registro.empresa_id);
          equipesPresentes.add(registro.equipe_id ?? "__projeto__");
          vinculosPresentes.add(registro.vinculo);
        }
      }
      return { categoriasPresentes, controlesPresentes, situacoesPresentes, proprietariosPresentes, equipesPresentes, vinculosPresentes };
    };
    const categoria = presentes("categoria");
    const proprietario = presentes("proprietario");
    const equipe = presentes("equipe");
    const controle = presentes("controle");
    const vinculo = presentes("vinculo");
    const situacao = presentes("situacao");
    const comSelecionados = (valores: string[], selecionados: string[]) => [...new Set([...valores, ...selecionados])];

    return {
      categorias: categorias.filter((item) => comSelecionados([...categoria.categoriasPresentes], selecionadosPorCampo.categoria).includes(item.id)).map((item) => ({ value: item.id, label: item.nome })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
      proprietarios: empresas.filter((item) => comSelecionados([...proprietario.proprietariosPresentes], selecionadosPorCampo.proprietario).includes(item.id)).map((item) => ({ value: item.id, label: item.nome })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
      equipes: [{ value: "__projeto__", label: "Todo o projeto" }, ...equipes.map((item) => ({ value: item.id, label: item.nome }))].filter((item) => comSelecionados([...equipe.equipesPresentes], selecionadosPorCampo.equipe).includes(item.value)).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
      controles: [{ value: "INDIVIDUAL", label: "Individual" }, { value: "QUANTITATIVO", label: "Quantitativo" }].filter((item) => comSelecionados([...controle.controlesPresentes], selecionadosPorCampo.controle).includes(item.value)),
      vinculos: [{ value: "PROPRIO", label: "Próprio" }, { value: "ALUGADO", label: "Alugado" }, { value: "EMPRESTIMO", label: "Empréstimo" }].filter((item) => comSelecionados([...vinculo.vinculosPresentes], selecionadosPorCampo.vinculo).includes(item.value)),
      situacoes: [{ value: "ATIVO", label: "Operacional" }, { value: "PLANEJADO", label: "Planejado" }, { value: "INATIVO", label: "Inativo" }].filter((item) => comSelecionados([...situacao.situacoesPresentes], selecionadosPorCampo.situacao).includes(item.value)),
    };
  }, [termoBuscaEquipamentos, textoBuscaEquipamentoPorId, textoBuscaEstoquePorId, categorias, empresas, equipes, equipamentos, estoquePorEquipamento, filtroCategorias, filtroControles, filtroEquipes, filtroProprietarios, filtroSituacoes, filtroVinculos]);

  const atualizarCampo = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) => setFormulario((atual) => ({ ...atual, [campo]: valor }));
  const atualizarEstoque = <K extends keyof EstoqueFormulario>(campo: K, valor: EstoqueFormulario[K]) => setEstoqueFormulario((atual) => ({ ...atual, [campo]: valor }));

  function abrirNovo() { setEditando(null); setFormulario(formularioInicial); setDialogAberto(true); }
  function abrirEdicao(e: Equipamento) {
    setEditando(e);
    setFormulario({
      situacao: e.situacao ?? "ATIVO",
      nome: e.nome,
      categoria_id: e.categoria_id,
      tipo_controle: e.tipo_controle,
      marca: e.marca ?? "",
      modelo: e.modelo ?? "",
      descricao: e.descricao ?? "",
      valor_referencia: e.valor_referencia == null ? "" : String(e.valor_referencia),
      custo_recorrente: e.custo_recorrente == null ? "" : String(e.custo_recorrente),
      vida_util_meses: e.vida_util_meses == null ? "" : String(e.vida_util_meses),
      periodicidade_custo: e.periodicidade_custo ?? "",
    });
    setDialogAberto(true);
  }
  async function abrirDetalhes(equipamento: Equipamento) {
    if (!projetoId) return;
    try {
      const registros = await getDB().estoque_equipamentos
        .where("projeto_id")
        .equals(projetoId)
        .toArray();
      setEstoques(registros);
      setEquipamentoDetalhe(equipamento);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar os registros de estoque.");
    }
  }

  function abrirNovoEstoque(equipamento?: Equipamento) {
    if (equipamento?.situacao === "PLANEJADO") {
      toast.error("Promova o equipamento planejado para ATIVO antes de adicionar ao estoque.");
      return;
    }
    if (equipamento?.ativo === false) {
      toast.error("Este equipamento está inativo. Ative o cadastro antes de adicionar ao estoque.");
      return;
    }
    setEstoqueFormulario(estoqueFormularioInicial(equipamento?.id));
    setDialogEstoque(true);
  }

  function abrirEdicaoFinanceiro(estoque: EstoqueEquipamentoUI) {
    setEstoqueFinanceiroEditando(estoque);
    setEstoqueFinanceiroFormulario({
      valor_unitario: estoque.valor_unitario == null ? "" : String(estoque.valor_unitario),
      custo_recorrente_unitario: estoque.custo_recorrente_unitario == null ? "" : String(estoque.custo_recorrente_unitario),
      periodicidade_custo: estoque.periodicidade_custo ?? "",
    });
  }

  function abrirEdicaoEstoque(estoque: EstoqueEquipamentoUI) {
    setEstoqueEditando(estoque);
    setEstoqueEdicaoFormulario({ patrimonio: estoque.patrimonio ?? "", identificacao: estoque.identificacao ?? "", serial: estoque.serial ?? "", referencia_documento: estoque.referencia_documento ?? "", observacoes: estoque.observacoes ?? "" });
  }

  async function salvarEdicaoEstoque() {
    if (!projetoId || !estoqueEditando) return;
    try {
      setSalvando(true);
      await estoqueEquipamentosRepo.corrigirDados(projetoId, estoqueEditando.id, estoqueEdicaoFormulario);
      await carregar();
      if (equipamentoDetalhe) await abrirDetalhes(equipamentoDetalhe);
      setEstoqueEditando(null);
      toast.success("Dados do registro físico corrigidos sem alterar o histórico operacional.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível corrigir o registro físico.");
    } finally { setSalvando(false); }
  }

  async function alternarEstoqueAtivo(estoque: EstoqueEquipamentoUI) {
    if (!projetoId) return;
    try {
      const db = getDB();
      const atual = await db.estoque_equipamentos.get(estoque.id);
      if (!atual || atual.projeto_id !== projetoId) {
        throw new Error("Registro de estoque não encontrado neste projeto.");
      }
      const ativo = estoque.ativo === false;
      await db.estoque_equipamentos.put({
        ...atual,
        ativo,
        atualizado_em: new Date().toISOString(),
      });
      await carregar();
      toast.success(ativo ? "Registro de estoque ativado." : "Registro de estoque desativado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o status do registro.");
    }
  }

  async function salvar() {
    if (!projetoId) return;
    if (!textoSeguro(formulario.nome).trim()) {
      toast.error("Informe o nome do equipamento.");
      return;
    }
    if (!formulario.categoria_id) {
      toast.error("Selecione a categoria.");
      return;
    }
    try {
      setSalvando(true);
      await equipamentosRepo.salvar(projetoId, {
        ...(editando ? { id: editando.id } : {}),
        categoria_id: formulario.categoria_id,
        nome: textoSeguro(formulario.nome).trim(),
        tipo_controle: formulario.tipo_controle,
        modelo: textoSeguro(formulario.modelo).trim() || null,
        marca: textoSeguro(formulario.marca).trim() || null,
        descricao: textoSeguro(formulario.descricao).trim() || null,
        valor_referencia: financeiroEquipamentosAtivo && textoSeguro(formulario.valor_referencia).trim() !== "" ? Number(formulario.valor_referencia) : null,
        custo_recorrente: financeiroEquipamentosAtivo && textoSeguro(formulario.custo_recorrente).trim() !== "" ? Number(formulario.custo_recorrente) : null,
        vida_util_meses: financeiroEquipamentosAtivo && textoSeguro(formulario.vida_util_meses).trim() !== "" ? Number(formulario.vida_util_meses) : null,
        metodo_depreciacao: financeiroEquipamentosAtivo && textoSeguro(formulario.vida_util_meses).trim() !== "" ? "LINEAR" : null,
        periodicidade_custo: financeiroEquipamentosAtivo && formulario.periodicidade_custo ? formulario.periodicidade_custo : null,
        fonte_valor: financeiroEquipamentosAtivo && textoSeguro(formulario.valor_referencia).trim() !== "" ? "INFORMADO" : null,
        ativo: editando?.ativo ?? true,
        situacao: formulario.situacao,
      });
      await carregar(); setDialogAberto(false); setEditando(null);
      toast.success(editando ? "Equipamento atualizado." : "Equipamento cadastrado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o equipamento."); }
    finally { setSalvando(false); }
  }
  async function salvarEstoque() {
    if (!projetoId) return;
    if (!estoqueFormulario.equipamento_id) {
      toast.error("Selecione o equipamento do cadastro.");
      return;
    }
    if (!estoqueFormulario.empresa_id) {
      toast.error("Selecione a empresa proprietária.");
      return;
    }
    if (!estoqueFormulario.data_entrada) {
      toast.error("Informe a data de entrada.");
      return;
    }

    const equipamento = equipamentos.find((e) => e.id === estoqueFormulario.equipamento_id);
    if (!equipamento) {
      toast.error("Equipamento cadastrado não encontrado.");
      return;
    }
    if (equipamento.situacao === "PLANEJADO") {
      toast.error("Promova o equipamento planejado para ATIVO antes de adicionar ao estoque.");
      return;
    }
    if (equipamento.ativo === false) {
      toast.error("Este equipamento está inativo. Ative o cadastro antes de adicionar ao estoque.");
      return;
    }

    const quantidade = equipamento.tipo_controle === "INDIVIDUAL"
      ? 1
      : Number(estoqueFormulario.quantidade);

    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      toast.error("Informe uma quantidade válida.");
    return;
    }

    if (equipamento.tipo_controle === "QUANTITATIVO" && !Number.isInteger(quantidade)) {
      toast.error("A quantidade deve ser inteira.");
    return;
    }

    const db = getDB();
    let estoqueCriado: EstoqueEquipamento | null = null;

    try {
      setSalvando(true);

      const almoxarifado = await db.equipes
        .where("projeto_id")
        .equals(projetoId)
        .filter((equipe) => equipe.ativo && equipe.nome.trim().toLowerCase() === "almoxarifado")
        .first();

      if (!almoxarifado) {
        throw new Error("A equipe Almoxarifado não foi encontrada neste projeto.");
      }

      // Adicionar ao estoque é uma ENTRADA.
      // Primeiro nasce o registro físico; depois registramos a movimentação que o levou ao Almoxarifado.
      estoqueCriado = await estoqueEquipamentosRepo.salvar(projetoId, {
        equipamento_id: equipamento.id,
        empresa_id: estoqueFormulario.empresa_id,
        vinculo: estoqueFormulario.vinculo,
        equipe_id: estoqueFormulario.equipe_id || null,
        quantidade,
        devolvido: 0,
        patrimonio: textoSeguro(estoqueFormulario.patrimonio).trim() || null,
        identificacao: textoSeguro(estoqueFormulario.identificacao).trim() || null,
        serial: textoSeguro(estoqueFormulario.serial).trim() || null,
        data_entrada: textoSeguro(estoqueFormulario.data_entrada),
        referencia_documento: textoSeguro(estoqueFormulario.referencia_documento).trim() || null,
        observacoes: textoSeguro(estoqueFormulario.observacoes).trim() || null,
        valor_unitario: financeiroEquipamentosAtivo && textoSeguro(estoqueFormulario.valor_unitario).trim() !== "" ? Number(estoqueFormulario.valor_unitario) : null,
        custo_recorrente_unitario: financeiroEquipamentosAtivo && textoSeguro(estoqueFormulario.custo_recorrente_unitario).trim() !== "" ? Number(estoqueFormulario.custo_recorrente_unitario) : null,
        periodicidade_custo: financeiroEquipamentosAtivo && estoqueFormulario.periodicidade_custo ? estoqueFormulario.periodicidade_custo : null,
        fonte_valor: financeiroEquipamentosAtivo && estoqueFormulario.valor_unitario.trim() !== "" ? "INFORMADO" : null,
      });

      // Registros físicos novos começam ativos. O campo é administrativo e não interfere no status operacional.
      await db.estoque_equipamentos.update(estoqueCriado.id, {
        ativo: true,
      });

      try {
        await movimentacoesEquipamentosRepo.salvar({
          projeto_id: projetoId,
          estoque_equipamento_id: estoqueCriado.id,
          tipo: "ENTRADA",
          quantidade,
          tipo_origem: "EMPRESA",
          origem_id: estoqueFormulario.empresa_id,
          tipo_destino: "EQUIPE",
          destino_id: almoxarifado.id,
          data: estoqueFormulario.data_entrada,
          referencia_documento: textoSeguro(estoqueFormulario.referencia_documento).trim() || null,
          observacoes: textoSeguro(estoqueFormulario.observacoes).trim() || null,
        });
      } catch (error) {
        await db.estoque_equipamentos.delete(estoqueCriado.id);
        throw error;
      }

      await carregar();
      setDialogEstoque(false);
      setEstoqueFormulario(estoqueFormularioInicial());
      toast.success("Equipamento adicionado ao estoque e entrada registrada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar a entrada do equipamento.");
    return;
    } finally {
      setSalvando(false);
    }
  }
  async function criarCategoria() {
    if (!projetoId) return;
    if (!novaCategoria.trim()) {
      toast.error("Informe o nome da categoria.");
      return;
    }
    try {
      setSalvando(true);
      const categoria = await categoriasEquipamentosRepo.salvar(projetoId, { nome: novaCategoria.trim(), ativo: true });
      setCategorias((atual) => [...atual, categoria]); atualizarCampo("categoria_id", categoria.id); setNovaCategoria(""); setDialogNovaCategoria(false); toast.success("Categoria criada.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível criar a categoria."); }
    finally { setSalvando(false); }
  }

  async function salvarFinanceiroEstoque() {
    if (!projetoId || !estoqueFinanceiroEditando) return;

    const valorUnitario = estoqueFinanceiroFormulario.valor_unitario.trim() === ""
      ? null
      : Number(estoqueFinanceiroFormulario.valor_unitario);
    const custoRecorrente = estoqueFinanceiroFormulario.custo_recorrente_unitario.trim() === ""
      ? null
      : Number(estoqueFinanceiroFormulario.custo_recorrente_unitario);

    if (valorUnitario !== null && (!Number.isFinite(valorUnitario) || valorUnitario < 0)) {
      toast.error("Informe um valor unitário válido.");
      return;
    }
    if (custoRecorrente !== null && (!Number.isFinite(custoRecorrente) || custoRecorrente < 0)) {
      toast.error("Informe um custo recorrente válido.");
      return;
    }
    if (custoRecorrente !== null && !estoqueFinanceiroFormulario.periodicidade_custo) {
      toast.error("Informe a periodicidade do custo recorrente.");
      return;
    }

    try {
      setSalvando(true);
      const atualizado = await estoqueEquipamentosRepo.atualizarFinanceiro(
        projetoId,
        estoqueFinanceiroEditando.id,
        {
          valor_unitario: valorUnitario,
          custo_recorrente_unitario: custoRecorrente,
          periodicidade_custo: custoRecorrente === null ? null : (estoqueFinanceiroFormulario.periodicidade_custo || null),
        },
      );
      setEstoques((atual) => atual.map((item) => item.id === atualizado.id ? { ...item, ...atualizado } : item));
      setEstoqueFinanceiroEditando(null);
      toast.success("Custos do registro físico atualizados.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar os custos do registro físico.");
    } finally {
      setSalvando(false);
    }
  }

  const atualizarManutencao = <K extends keyof ManutencaoFormulario>(campo: K, valor: ManutencaoFormulario[K]) =>
    setManutencaoFormulario((atual) => ({ ...atual, [campo]: valor }));

  const atualizarManutencaoRetroativa = <K extends keyof ManutencaoRetroativaFormulario>(
    campo: K,
    valor: ManutencaoRetroativaFormulario[K],
  ) => setManutencaoRetroativaFormulario((atual) => ({ ...atual, [campo]: valor }));

  function abrirEdicaoManutencao(manutencao: ManutencaoEquipamento) {
    if (!manutencaoEquipamentosAtivo) {
      toast.info("Ative o módulo de manutenção para detalhar esta ocorrência.");
      return;
    }
    setManutencaoEditando(manutencao);
    setManutencaoFormulario({
      tipo: manutencao.tipo,
      motivo: manutencao.motivo,
      descricao_servico: manutencao.descricao_servico ?? "",
      empresa_id: manutencao.empresa_id ?? "",
      data_previsao_retorno: manutencao.data_previsao_retorno ?? "",
      resultado: manutencao.resultado ?? "",
      observacoes: manutencao.observacoes ?? "",
    });
    setDialogManutencao(true);
  }

  function abrirNovaManutencaoRetroativa() {
    if (!manutencaoEquipamentosAtivo) {
      toast.info("Ative o módulo de manutenção para registrar ocorrências retroativas.");
      return;
    }
    const primeiro = estoqueSelecionado.find((item) => item.ativo !== false);
    if (!primeiro) {
      toast.error("Não há registro físico ativo para registrar a ocorrência.");
      return;
    }
    setManutencaoRetroativaFormulario(manutencaoRetroativaFormularioInicial(primeiro.id));
    setDialogManutencaoRetroativa(true);
  }

  async function salvarManutencaoDetalhamento() {
    if (!projetoId || !manutencaoEditando) return;

    try {
      setSalvando(true);
      const salva = await manutencoesEquipamentosRepo.atualizarDetalhamento(
        projetoId,
        manutencaoEditando.id,
        {
          tipo: manutencaoFormulario.tipo,
          motivo: manutencaoFormulario.motivo,
          descricao_servico: manutencaoFormulario.descricao_servico || null,
          empresa_id: manutencaoFormulario.empresa_id || null,
          data_previsao_retorno: manutencaoFormulario.data_previsao_retorno || null,
          resultado: manutencaoFormulario.resultado || null,
          observacoes: manutencaoFormulario.observacoes || null,
        },
      );
      setManutencoes((atual) => atual.map((item) => item.id === salva.id ? salva : item));
      setDialogManutencao(false);
      setManutencaoEditando(null);
      toast.success("Detalhamento da manutenção atualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o detalhamento da manutenção.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarManutencaoRetroativa() {
    if (!projetoId) return;
    const dados = manutencaoRetroativaFormulario;
    const estoque = estoques.find((item) => item.id === dados.estoque_equipamento_id);
    if (!estoque) {
      toast.error("Selecione um registro físico válido.");
      return;
    }
    const quantidade = Number(dados.quantidade);
    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      toast.error("Informe uma quantidade válida.");
      return;
    }

    try {
      setSalvando(true);
      const salva = await manutencoesEquipamentosRepo.criarRetroativa(projetoId, {
        estoque_equipamento_id: estoque.id,
        tipo: dados.tipo,
        motivo: dados.motivo,
        descricao_servico: dados.descricao_servico || null,
        empresa_id: dados.empresa_id || null,
        data_abertura: dados.data_abertura,
        data_envio: dados.data_envio || null,
        data_previsao_retorno: dados.data_previsao_retorno || null,
        data_retorno: dados.data_retorno || null,
        resultado: dados.resultado || null,
        observacoes: dados.observacoes || null,
        quantidade,
      });
      setManutencoes((atual) => [salva, ...atual.filter((item) => item.id !== salva.id)]);
      setDialogManutencaoRetroativa(false);
      toast.success("Ocorrência retroativa registrada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar a ocorrência retroativa.");
    } finally {
      setSalvando(false);
    }
  }

  function abrirDocumentosManutencao(manutencao: ManutencaoEquipamento) {
    if (!documentosEquipamentosAtivo) return;
    setDocumentosManutencaoEditando(manutencao);
    setDocumentoSelecionadoId("");
    setApropriacaoDocumentoId("");
    setApropriacaoDocumentoItemId("");
    setApropriacaoDocumentosItens([]);
    setValorApropriacao("");
    setDialogDocumentosManutencao(true);
  }

  async function vincularDocumentoManutencao() {
    if (!projetoId || !documentosManutencaoEditando || !documentoSelecionadoId) return;
    setSalvando(true);
    try {
      await financeiroDocumentosEquipamentosRepo.vincularDocumentoManutencao(
        projetoId,
        documentosManutencaoEditando.id,
        documentoSelecionadoId,
      );
      toast.success("Documento vinculado à manutenção.");
      await carregar();
      setDocumentoSelecionadoId("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível vincular o documento.");
    } finally {
      setSalvando(false);
    }
  }

  async function desvincularDocumentoManutencao(vinculoId: string) {
    if (!projetoId) return;
    setSalvando(true);
    try {
      await financeiroDocumentosEquipamentosRepo.desvincularDocumentoManutencao(projetoId, vinculoId);
      toast.success("Documento desvinculado.");
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível desvincular o documento.");
    } finally {
      setSalvando(false);
    }
  }

  async function selecionarDocumentoParaApropriacao(documentoId: string) {
    setApropriacaoDocumentoId(documentoId);
    setApropriacaoDocumentoItemId("");
    if (!documentoId) {
      setApropriacaoDocumentosItens([]);
      return;
    }
    const itens = await getDB().documento_itens.where("documento_id").equals(documentoId).toArray();
    setApropriacaoDocumentosItens(itens);
  }

  async function criarApropriacaoFinanceira() {
    if (!projetoId || !documentosManutencaoEditando || !apropriacaoDocumentoId) return;
    const valor = Number(String(valorApropriacao).replace(",", "."));
    if (!Number.isFinite(valor) || valor <= 0) {
      toast.error("Informe um valor de apropriação maior que zero.");
      return;
    }
    const estoque = estoques.find((item) => item.id === documentosManutencaoEditando.estoque_equipamento_id);
    if (!estoque) {
      toast.error("Registro físico da manutenção não encontrado.");
      return;
    }

    setSalvando(true);
    try {
      await financeiroDocumentosEquipamentosRepo.criarApropriacao(projetoId, {
        documentoId: apropriacaoDocumentoId,
        documentoItemId: apropriacaoDocumentoItemId || null,
        manutencaoId: documentosManutencaoEditando.id,
        estoqueEquipamentoId: estoque.id,
        valor,
      });
      toast.success("Custo apropriado ao equipamento.");
      setValorApropriacao("");
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar a apropriação.");
    } finally {
      setSalvando(false);
    }
  }

  async function removerApropriacaoFinanceira(apropriacaoId: string) {
    if (!projetoId) return;
    setSalvando(true);
    try {
      await financeiroDocumentosEquipamentosRepo.removerApropriacao(projetoId, apropriacaoId);
      toast.success("Apropriação removida.");
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover a apropriação.");
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo(equipamento: Equipamento) {
    if (!projetoId) return;

    try {
      await equipamentosRepo.salvar(projetoId, {
        id: equipamento.id,
        categoria_id: equipamento.categoria_id,
        nome: equipamento.nome,
        tipo_controle: equipamento.tipo_controle,
        modelo: equipamento.modelo ?? null,
        marca: equipamento.marca ?? null,
        descricao: equipamento.descricao ?? null,
        valor_referencia: equipamento.valor_referencia ?? null,
        custo_recorrente: equipamento.custo_recorrente ?? null,
        vida_util_meses: equipamento.vida_util_meses ?? null,
        metodo_depreciacao: equipamento.metodo_depreciacao ?? null,
        periodicidade_custo: equipamento.periodicidade_custo ?? null,
        fonte_valor: equipamento.fonte_valor ?? null,
        ativo: equipamento.ativo === false,
        situacao: equipamento.situacao ?? "ATIVO",
      });
      await carregar();
      setEquipamentoDetalhe((atual) =>
        atual?.id === equipamento.id
          ? { ...atual, ativo: equipamento.ativo === false }
          : atual,
      );
      toast.success(
        equipamento.ativo === false
          ? `Equipamento "${equipamento.nome}" ativado.`
          : `Equipamento "${equipamento.nome}" desativado.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível alterar o status do equipamento.",
      );
    }
  }
  function solicitarExclusao(e: Equipamento) {
    if (!projetoId) return;

    const saldo = saldoTotal(e.id);
    if (saldo > 0) {
      toast.error(
        `Não é possível excluir "${e.nome}" enquanto houver saldo físico (${saldo}). Encerre o equipamento no estoque antes de excluir o cadastro.`,
      );
      return;
    }

    setEquipamentoExclusaoPendente(e);
  }

  async function confirmarExclusao() {
    if (!projetoId || !equipamentoExclusaoPendente) return;

    try {
      setSalvando(true);
      await equipamentosRepo.excluir(projetoId, equipamentoExclusaoPendente.id);
      await carregar();
      setEquipamentoExclusaoPendente(null);
      toast.success("Cadastro excluído.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir o cadastro.");
    } finally {
      setSalvando(false);
    }
  }

  const estoqueSelecionado = equipamentoDetalhe ? estoquesFiltradosPorEquipamento.get(equipamentoDetalhe.id) ?? [] : [];
  const manutencoesSelecionadas = equipamentoDetalhe
    ? manutencoes.filter((item) => item.equipamento_id === equipamentoDetalhe.id)
    : [];
  const estoquePorId = useMemo(() => new Map(estoques.map((item) => [item.id, item])), [estoques]);
  const saldoTotal = (id: string) => resumoPorEquipamento.get(id)?.saldo ?? 0;
  const quantidadeTotal = (id: string) => resumoPorEquipamento.get(id)?.quantidade ?? 0;
  const almoxarifadoTotal = (id: string) => resumoPorEquipamento.get(id)?.almoxarifado ?? 0;
  const apropriadoTotal = (id: string) => resumoPorEquipamento.get(id)?.apropriado ?? 0;
  const manutencaoTotal = (id: string) => resumoPorEquipamento.get(id)?.manutencao ?? 0;
  const vinculoLabel = (v: EquipamentoVinculo) => v === "PROPRIO" ? "Próprio" : v === "ALUGADO" ? "Alugado" : "Empréstimo";
  const funcionarioPorId = useMemo(() => new Map(funcionarios.map((f) => [f.id, f])), [funcionarios]);
  const movimentosPorEstoque = useMemo(() => {
    const mapa = new Map<string, MovimentacaoEquipamento[]>();
    for (const movimento of movimentacoes) {
      const lista = mapa.get(movimento.estoque_equipamento_id) ?? [];
      lista.push(movimento);
      mapa.set(movimento.estoque_equipamento_id, lista);
    }
    for (const lista of mapa.values()) {
      lista.sort((a, b) => `${a.criado_em}|${a.id}`.localeCompare(`${b.criado_em}|${b.id}`));
    }
    return mapa;
  }, [movimentacoes]);
  const movimentacaoPorId = useMemo(() => new Map(movimentacoes.map((movimento) => [movimento.id, movimento])), [movimentacoes]);
  type AlocacaoAtual = {
    tipo: "EQUIPE" | "FUNCIONARIO" | "EMPRESA";
    id: string;
    quantidade: number;
  };

  const alocacoesAtuais = useMemo(() => {
    const resultado = new Map<string, AlocacaoAtual[]>();

    for (const estoque of estoques) {
      if (estoque.ativo === false) continue;

      const equipamento = equipamentos.find((item) => item.id === estoque.equipamento_id);
      const movimentos = movimentosPorEstoque.get(estoque.id) ?? [];
      const saldoAtual = resumoPorEstoque.get(estoque.id)?.saldo ?? Math.max(0, estoque.quantidade - estoque.devolvido);

      // Equipamento individual representa uma unidade física. Portanto, sua
      // localização atual deve ser única e refletir somente o estado final do
      // histórico, nunca somar localizações de movimentações passadas.
      if (equipamento?.tipo_controle === "INDIVIDUAL") {
        if (saldoAtual <= 0) {
          resultado.set(estoque.id, []);
          continue;
        }

        const almoxarifado = equipes.find((e) => e.nome.trim().toLowerCase() === "almoxarifado");
        let localAtual: AlocacaoAtual | null = almoxarifado
          ? { tipo: "EQUIPE", id: almoxarifado.id, quantidade: 1 }
          : null;

        const chaveAtual = () => localAtual ? `${localAtual.tipo}:${localAtual.id}` : null;

        for (const movimento of movimentos) {
          if (movimento.tipo === "ENTRADA") {
            localAtual = {
              tipo: movimento.tipo_destino,
              id: movimento.destino_id,
              quantidade: 1,
            };
            continue;
          }

          const origemKey = `${movimento.tipo_origem}:${movimento.origem_id}`;
          const destinoKey = `${movimento.tipo_destino}:${movimento.destino_id}`;

          // Baixa e devolução ao fornecedor encerram o saldo físico atual.
          if (movimento.tipo === "BAIXA" || movimento.tipo === "DEVOLUCAO_FORNECEDOR") {
            localAtual = null;
            continue;
          }

          // Reentrada restaura a unidade no destino (Almoxarifado quando
          // o destino não foi persistido no histórico antigo).
          if (movimento.tipo === "REENTRADA") {
            if (movimento.tipo_destino && movimento.destino_id) {
              localAtual = { tipo: movimento.tipo_destino, id: movimento.destino_id, quantidade: 1 };
            } else if (almoxarifado) {
              localAtual = { tipo: "EQUIPE", id: almoxarifado.id, quantidade: 1 };
            }
            continue;
          }

          // Para os demais movimentos, só alteramos a localização se a
          // unidade realmente estiver na origem registrada.
          if (chaveAtual() === origemKey) {
            localAtual = {
              tipo: movimento.tipo_destino,
              id: movimento.destino_id,
              quantidade: 1,
            };
          } else if (!localAtual && movimento.tipo_destino && movimento.destino_id) {
            // Compatibilidade com históricos antigos que não preservaram a
            // origem exatamente como está no registro atual.
            localAtual = {
              tipo: movimento.tipo_destino,
              id: movimento.destino_id,
              quantidade: 1,
            };
          }
        }

        resultado.set(estoque.id, localAtual ? [localAtual] : []);
        continue;
      }

      // Controle quantitativo continua usando alocações acumuladas, pois uma
      // mesma quantidade pode estar distribuída em mais de um local.
      const locais = new Map<string, AlocacaoAtual>();
      const almoxarifado = equipes.find((e) => e.nome.trim().toLowerCase() === "almoxarifado");
      if (almoxarifado && estoque.quantidade > 0) {
        locais.set(`EQUIPE:${almoxarifado.id}`, { tipo: "EQUIPE", id: almoxarifado.id, quantidade: estoque.quantidade });
      }

      for (const movimento of movimentos) {
        if (movimento.tipo === "ENTRADA") continue;
        const origemKey = `${movimento.tipo_origem}:${movimento.origem_id}`;
        const destinoKey = `${movimento.tipo_destino}:${movimento.destino_id}`;
        const origem = locais.get(origemKey);
        if (origem) {
          origem.quantidade = Math.max(0, origem.quantidade - movimento.quantidade);
          if (origem.quantidade === 0) locais.delete(origemKey);
        }
        const destino = locais.get(destinoKey);
        if (destino) destino.quantidade += movimento.quantidade;
        else locais.set(destinoKey, { tipo: movimento.tipo_destino, id: movimento.destino_id, quantidade: movimento.quantidade });
      }

      resultado.set(estoque.id, [...locais.values()].filter((item) => item.quantidade > 0));
    }
    return resultado;
  }, [estoques, equipamentos, equipes, movimentosPorEstoque, resumoPorEstoque]);

  const rotuloLocal = (alocacao: AlocacaoAtual) => {
    if (alocacao.tipo === "FUNCIONARIO") {
      const funcionario = funcionarioPorId.get(alocacao.id);
      return funcionario ? `Funcionário: ${funcionario.nome}${funcionario.matricula ? ` — ${funcionario.matricula}` : ""}` : "Funcionário não localizado";
    }
    if (alocacao.tipo === "EMPRESA") return `Empresa: ${empresaPorId.get(alocacao.id) ?? "não localizada"}`;
    return `Equipe: ${equipePorId.get(alocacao.id) ?? "não localizada"}`;
  };

  const situacaoSemLocalizacao = (estoqueId: string) => {
    const historico = movimentosPorEstoque.get(estoqueId) ?? [];
    const pendencias: Array<"DEVOLUCAO_FORNECEDOR" | "BAIXA"> = [];

    for (const movimento of historico) {
      if (movimento.tipo === "DEVOLUCAO_FORNECEDOR" || movimento.tipo === "BAIXA") {
        pendencias.push(movimento.tipo);
        continue;
      }
      if (movimento.tipo === "REENTRADA") {
        let restante = Math.max(0, movimento.quantidade);
        while (restante > 0 && pendencias.length > 0) {
          pendencias.pop();
          restante = 0;
        }
      }
    }

    const ultima = pendencias.at(-1);
    if (ultima === "DEVOLUCAO_FORNECEDOR") return "Devolvido ao fornecedor";
    if (ultima === "BAIXA") return "Baixado definitivamente";
    return "Sem localização atual";
  };

  const rotuloParticipante = (tipo: MovimentacaoEquipamento["tipo_origem"], id: string) => {
    if (tipo === "FUNCIONARIO") {
      const funcionario = funcionarioPorId.get(id);
      return funcionario ? funcionario.nome : "Funcionário não localizado";
    }
    if (tipo === "EMPRESA") return empresaPorId.get(id) ?? "Empresa não localizada";
    return equipePorId.get(id) ?? "Equipe não localizada";
  };

  const movimentacaoVisual = (tipo: MovimentacaoEquipamento["tipo"]) => {
    switch (tipo) {
      case "ENTRADA":
        return { label: "Entrada no estoque", icon: PackageCheck, iconClass: "text-emerald-600", badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700" };
      case "SAIDA":
        return { label: "Saída para funcionário", icon: PackageOpen, iconClass: "text-blue-600", badgeClass: "border-blue-200 bg-blue-50 text-blue-700" };
      case "DEVOLUCAO":
        return { label: "Devolução do funcionário", icon: ArrowRightLeft, iconClass: "text-cyan-600", badgeClass: "border-cyan-200 bg-cyan-50 text-cyan-700" };
      case "TRANSFERENCIA":
        return { label: "Transferência entre funcionários", icon: ArrowRightLeft, iconClass: "text-violet-600", badgeClass: "border-violet-200 bg-violet-50 text-violet-700" };
      case "SINALIZAR_MANUTENCAO":
        return { label: "Sinalizar para manutenção", icon: Wrench, iconClass: "text-amber-600", badgeClass: "border-amber-200 bg-amber-50 text-amber-700" };
      case "ENVIO":
        return { label: "Envio para manutenção", icon: Truck, iconClass: "text-orange-600", badgeClass: "border-orange-200 bg-orange-50 text-orange-700" };
      case "RETORNO_MANUTENCAO":
        return { label: "Retorno da manutenção", icon: Wrench, iconClass: "text-sky-600", badgeClass: "border-sky-200 bg-sky-50 text-sky-700" };
      case "DEVOLUCAO_FORNECEDOR":
        return { label: "Devolução ao fornecedor", icon: Building2, iconClass: "text-rose-600", badgeClass: "border-rose-200 bg-rose-50 text-rose-700" };
      case "BAIXA":
        return { label: "Baixa definitiva", icon: Ban, iconClass: "text-red-600", badgeClass: "border-red-200 bg-red-50 text-red-700" };
      case "REENTRADA":
        return { label: "Reentrada no estoque", icon: PackageCheck, iconClass: "text-violet-600", badgeClass: "border-violet-200 bg-violet-50 text-violet-700" };
      case "MANUTENCAO":
        return { label: "Manutenção (histórico)", icon: Wrench, iconClass: "text-amber-600", badgeClass: "border-amber-200 bg-amber-50 text-amber-700" };
      case "RETIRADA_MANUTENCAO":
        return { label: "Envio para manutenção (histórico)", icon: Truck, iconClass: "text-orange-600", badgeClass: "border-orange-200 bg-orange-50 text-orange-700" };
    }
  };

  const dataMovimentacao = (movimento: MovimentacaoEquipamento) => {
    const criado = new Date(movimento.criado_em);
    if (!Number.isNaN(criado.getTime())) {
      return new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(criado);
    }

    const [ano = "", mes = "", dia = ""] = movimento.data.split("-");
    return ano && mes && dia ? `${dia}/${mes}/${ano}` : movimento.data;
  };


  const resumoTabela = useMemo(() => {
    const resumo = { equipamentos: filtrados.length, saldo: 0, almoxarifado: 0, emUso: 0, manutencao: 0, registros: 0 };
    for (const equipamento of filtrados) {
      const item = resumoFiltradoPorEquipamento.get(equipamento.id);
      resumo.saldo += item?.saldo ?? 0;
      resumo.almoxarifado += item?.almoxarifado ?? 0;
      resumo.emUso += item?.apropriado ?? 0;
      resumo.manutencao += item?.manutencao ?? 0;
      resumo.registros += (estoquesFiltradosPorEquipamento.get(equipamento.id) ?? []).length;
    }
    return resumo;
  }, [estoquesFiltradosPorEquipamento, filtrados, resumoFiltradoPorEquipamento]);

  const cardsResumo = [
    {
      label: "Equipamentos",
      value: resumoTabela.equipamentos,
      description: "cadastros ativos",
      icon: PackageCheck,
      className: "border-primary/15 bg-primary/5",
      iconClassName: "text-primary",
      filtro: null,
    },
    {
      label: "Saldo total",
      value: resumoTabela.saldo,
      description: "quantidade em estoque",
      icon: ClipboardList,
      className: "border-sky-200 bg-sky-50/60",
      iconClassName: "text-sky-700",
      filtro: null,
    },
    {
      label: "Registros físicos",
      value: resumoTabela.registros,
      description: "registros ativos de estoque",
      icon: Box,
      className: "border-border bg-muted/20",
      iconClassName: "text-muted-foreground",
      filtro: null,
    },
    {
      label: "Almoxarifado",
      value: resumoTabela.almoxarifado,
      description: "disponíveis para retirada",
      icon: Warehouse,
      className: "border-emerald-200 bg-emerald-50/60",
      iconClassName: "text-emerald-700",
      filtro: "almoxarifado" as const,
    },
    {
      label: "Em uso",
      value: resumoTabela.emUso,
      description: "apropriados a funcionários",
      icon: UserRound,
      className: "border-blue-200 bg-blue-50/60",
      iconClassName: "text-blue-700",
      filtro: "emUso" as const,
    },
    {
      label: "Manutenção",
      value: resumoTabela.manutencao,
      description: "em manutenção",
      icon: Wrench,
      className: "border-orange-200 bg-orange-50/60",
      iconClassName: "text-orange-700",
      filtro: "manutencao" as const,
    },
  ];

  const limparFiltros = () => {
    setBusca("");
    setFiltroOperacionais([]);
    setFiltroCategorias([]);
    setFiltroProprietarios([]);
    setFiltroEquipes([]);
    setFiltroControles([]);
    setFiltroVinculos([]);
    setFiltroSituacoes([]);
  };

  const exportarCatalogoExcel = async () => {
    const XLSX = await import("xlsx");
    const linhas = filtrados.map((equipamento) => {
      const registros = estoquesFiltradosPorEquipamento.get(equipamento.id) ?? [];
      const resumo = resumoFiltradoPorEquipamento.get(equipamento.id) ?? { saldo: 0, almoxarifado: 0, apropriado: 0, manutencao: 0 };
      const proprietarios = [...new Set(registros.map((item) => empresaPorId.get(item.empresa_id) ?? "Não informado"))].join("; ");
      const equipesOrigem = [...new Set(registros.map((item) => equipePorId.get(item.equipe_id ?? "") ?? "Todo o projeto"))].join("; ");
      return {
        EQUIPAMENTO: equipamento.nome,
        CATEGORIA: categoriaPorId.get(equipamento.categoria_id) ?? "—",
        CONTROLE: equipamento.tipo_controle === "INDIVIDUAL" ? "Individual" : "Quantitativo",
        PROPRIETARIO: proprietarios || "—",
        EQUIPE_PROPRIETARIA: equipesOrigem || "—",
        VINCULOS: [...new Set(registros.map((item) => vinculoLabel(item.vinculo)))].join("; ") || "—",
        SALDO: resumo.saldo,
        ALMOXARIFADO: resumo.almoxarifado,
        EM_USO: resumo.apropriado,
        MANUTENCAO: resumo.manutencao,
        REGISTROS: registros.filter((item) => item.ativo !== false).length,
        SITUACAO: equipamento.ativo === false ? "Inativo" : equipamento.situacao === "PLANEJADO" ? "Planejado" : "Operacional",
      };
    });
    const colunas = Object.keys(linhas[0] ?? {
      EQUIPAMENTO: "", CATEGORIA: "", CONTROLE: "", PROPRIETARIO: "", EQUIPE_PROPRIETARIA: "", VINCULOS: "", SALDO: 0, ALMOXARIFADO: 0, EM_USO: 0, MANUTENCAO: 0, REGISTROS: 0, SITUACAO: "",
    });
    const total = linhas.reduce((acumulado, linha) => ({
      ...acumulado,
      SALDO: acumulado.SALDO + Number(linha.SALDO ?? 0),
      ALMOXARIFADO: acumulado.ALMOXARIFADO + Number(linha.ALMOXARIFADO ?? 0),
      EM_USO: acumulado.EM_USO + Number(linha.EM_USO ?? 0),
      MANUTENCAO: acumulado.MANUTENCAO + Number(linha.MANUTENCAO ?? 0),
      REGISTROS: acumulado.REGISTROS + Number(linha.REGISTROS ?? 0),
    }), { EQUIPAMENTO: "TOTAL", SALDO: 0, ALMOXARIFADO: 0, EM_USO: 0, MANUTENCAO: 0, REGISTROS: 0 });
    const worksheet = XLSX.utils.json_to_sheet([...linhas, total], { header: colunas });
    worksheet["!autofilter"] = { ref: worksheet["!ref"] ?? "A1" };
    worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    worksheet["!cols"] = colunas.map((coluna) => ({ wch: ["EQUIPAMENTO", "PROPRIETARIO", "EQUIPE_PROPRIETARIA"].includes(coluna) ? 30 : 16 }));
    const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
    for (let coluna = range.s.c; coluna <= range.e.c; coluna += 1) {
      const celula = worksheet[XLSX.utils.encode_cell({ r: 0, c: coluna })];
      if (celula) celula.s = { fill: { fgColor: { rgb: "17324D" } }, font: { bold: true, color: { rgb: "FFFFFF" } } };
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Equipamentos");
    XLSX.writeFile(workbook, `equipamentos_filtrados_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`${filtrados.length} equipamento(s) exportado(s) para Excel.`);
  };

  const imprimirCatalogoPdf = () => {
    const janela = window.open("", "_blank", "width=1280,height=900");
    if (!janela) {
      toast.error("Não foi possível abrir o relatório. Verifique o bloqueio de pop-ups.");
      return;
    }
    const linhas = filtrados.map((equipamento) => {
      const registros = estoquesFiltradosPorEquipamento.get(equipamento.id) ?? [];
      const resumo = resumoFiltradoPorEquipamento.get(equipamento.id) ?? { saldo: 0, almoxarifado: 0, apropriado: 0, manutencao: 0 };
      const proprietarios = [...new Set(registros.map((item) => empresaPorId.get(item.empresa_id) ?? "Não informado"))].join("; ");
      const equipesOrigem = [...new Set(registros.map((item) => equipePorId.get(item.equipe_id ?? "") ?? "Todo o projeto"))].join("; ");
      return [
        equipamento.nome,
        categoriaPorId.get(equipamento.categoria_id) ?? "—",
        equipamento.tipo_controle === "INDIVIDUAL" ? "Individual" : "Quantitativo",
        proprietarios || "—",
        equipesOrigem || "—",
        resumo.saldo,
        resumo.almoxarifado,
        resumo.apropriado,
        resumo.manutencao,
      ];
    });
    const totalNumerico = linhas.reduce((acumulado, linha) => ({ saldo: acumulado.saldo + Number(linha[5] ?? 0), almoxarifado: acumulado.almoxarifado + Number(linha[6] ?? 0), emUso: acumulado.emUso + Number(linha[7] ?? 0), manutencao: acumulado.manutencao + Number(linha[8] ?? 0) }), { saldo: 0, almoxarifado: 0, emUso: 0, manutencao: 0 });
    const htmlLinhas = linhas.map((linha, indice) => `<tr class="${indice % 2 ? "alt" : ""}">${linha.map((valor, coluna) => `<td class="${coluna >= 5 ? "num" : ""}">${escaparHtmlEquipamentos(valor)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="9" class="empty">Nenhum equipamento encontrado.</td></tr>`;
    const htmlTotal = linhas.length > 0 ? `<tr class="total"><td colspan="5">TOTAL</td><td class="num">${totalNumerico.saldo}</td><td class="num">${totalNumerico.almoxarifado}</td><td class="num">${totalNumerico.emUso}</td><td class="num">${totalNumerico.manutencao}</td></tr>` : "";
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Equipamentos filtrados</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#243447;font-size:9px;margin:0}.top{border-bottom:3px solid #17324D;padding-bottom:10px}.brand{color:#17324D;font-size:10px;font-weight:700;letter-spacing:1px}.top h1{color:#17324D;margin:5px 0;font-size:22px}.muted{color:#667788}table{width:100%;border-collapse:collapse;margin-top:16px}th{background:#17324D;color:#fff;text-align:left;padding:6px;font-size:8px}td{padding:5px;border-bottom:1px solid #D9E0E7;vertical-align:top;overflow-wrap:anywhere}.alt td{background:#F4F7F9}.num{text-align:right}.total td{background:#DCEAF2;color:#17324D;font-weight:800;border-top:2px solid #17324D}.empty{text-align:center;padding:20px}.actions{display:flex;gap:8px;position:fixed;right:14px;top:14px}.actions button{border:0;border-radius:5px;padding:8px 12px;font-weight:700;cursor:pointer}.primary{background:#17324D;color:#fff}.secondary{background:#F4A01C;color:#1B2633}.light{background:#E7EDF1;color:#17324D}.hint{margin-top:10px;color:#667788;font-size:11px}@media print{.actions,.hint{display:none}}</style></head><body><div class="actions"><button id="imprimir-relatorio" class="primary" type="button">Imprimir</button><button id="salvar-pdf" class="secondary" type="button">Salvar como PDF</button><button id="fechar-relatorio" class="light" type="button">Fechar</button></div><div class="top"><div class="brand">ALMOXARIFADO · GESTÃO LOCAL-FIRST</div><h1>Catálogo de equipamentos</h1><div class="muted">${escaparHtmlEquipamentos(projetoId)} · ${linhas.length} registro(s) · Emitido em ${escaparHtmlEquipamentos(new Date().toLocaleString("pt-BR"))}</div></div><div class="hint">Para salvar em PDF, clique em “Salvar como PDF” e selecione essa opção na janela de impressão.</div><table><thead><tr>${["Equipamento", "Categoria", "Controle", "Proprietário", "Equipe proprietária", "Saldo", "Almoxarifado", "Em uso", "Manutenção"].map((item) => `<th>${item}</th>`).join("")}</tr></thead><tbody>${htmlLinhas}${htmlTotal}</tbody></table></body></html>`);
    janela.document.close();
    const imprimir = () => { janela.focus(); janela.print(); };
    janela.document.getElementById("imprimir-relatorio")?.addEventListener("click", imprimir);
    janela.document.getElementById("salvar-pdf")?.addEventListener("click", imprimir);
    janela.document.getElementById("fechar-relatorio")?.addEventListener("click", () => janela.close());
    janela.focus();
  };

  if (!projetoId) return <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhum projeto ativo selecionado.</CardContent></Card>;

  return <>
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-2xl font-semibold tracking-tight">Equipamentos</h1><p className="text-sm text-muted-foreground">Cadastros de equipamentos e registros físicos de estoque.</p></div>
        <div className="flex gap-2"><Button variant="outline" onClick={() => abrirNovoEstoque()}><ClipboardList className="mr-2 h-4 w-4" />Adicionar ao estoque</Button><Button onClick={abrirNovo}><Plus className="mr-2 h-4 w-4" />Novo equipamento</Button></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cardsResumo.map(({ label, value, description, icon: Icon, className, iconClassName, filtro }) => {
          const selecionado = filtro !== null && filtroOperacionais.includes(filtro);
          const clicavel = filtro !== null;

          return (
            <Card
              key={label}
              role={clicavel ? "button" : undefined}
              tabIndex={clicavel ? 0 : undefined}
              onClick={clicavel ? () => setFiltroOperacionais((atual) => selecionado ? atual.filter((item) => item !== filtro) : [...atual, filtro]) : undefined}
              onKeyDown={clicavel ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setFiltroOperacionais((atual) => selecionado ? atual.filter((item) => item !== filtro) : [...atual, filtro]);
                }
              } : undefined}
              className={`overflow-hidden shadow-sm transition-all ${className} ${
                clicavel ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md" : ""
              } ${
                selecionado ? "ring-2 ring-primary ring-offset-2" : ""
              }`}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-muted-foreground">{label}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{description}</p>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-background/70">
                    <Icon className={`h-5 w-5 ${iconClassName}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <Card className="overflow-hidden border-border/70 shadow-sm">
        <CardHeader className="border-b bg-muted/20 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Box className="h-4 w-4 text-primary" />
                <span>Catálogo de equipamentos</span>
                {filtroOperacionais.length > 0 && <Badge variant="outline" className="bg-background">{filtroOperacionais.length} filtro(s) operacional(is)</Badge>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {(filtroOperacionais.length || filtroCategorias.length || filtroProprietarios.length || filtroEquipes.length || filtroControles.length || filtroVinculos.length || filtroSituacoes.length)
                  ? `Exibindo ${filtrados.length} equipamento(s) conforme os filtros selecionados.`
                  : "Visão consolidada do saldo e da situação operacional."}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              {(filtroOperacionais.length || filtroCategorias.length || filtroProprietarios.length || filtroEquipes.length || filtroControles.length || filtroVinculos.length || filtroSituacoes.length || busca.trim()) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 shrink-0"
                  onClick={() => {
                    limparFiltros();
                  }}
                >
                  <X className="mr-2 h-4 w-4" />
                  Limpar filtros
                </Button>
              )}
              <div className="relative w-full sm:w-80 md:w-96">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar equipamento..." className="h-10 pl-9 bg-background" />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 border-t px-4 py-3">
            <FiltroMultiplo label="Categoria" opcoes={opcoesFiltroDinamicas.categorias} selecionados={filtroCategorias} onChange={setFiltroCategorias} />
            <FiltroMultiplo label="Proprietário" opcoes={opcoesFiltroDinamicas.proprietarios} selecionados={filtroProprietarios} onChange={setFiltroProprietarios} />
            <FiltroMultiplo label="Equipe" opcoes={opcoesFiltroDinamicas.equipes} selecionados={filtroEquipes} onChange={setFiltroEquipes} />
            <FiltroMultiplo label="Controle" opcoes={opcoesFiltroDinamicas.controles} selecionados={filtroControles} onChange={setFiltroControles} />
            <FiltroMultiplo label="Vínculo" opcoes={opcoesFiltroDinamicas.vinculos} selecionados={filtroVinculos} onChange={setFiltroVinculos} />
            <FiltroMultiplo label="Situação" opcoes={opcoesFiltroDinamicas.situacoes} selecionados={filtroSituacoes} onChange={setFiltroSituacoes} />
            <div className="ml-auto flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-10" onClick={exportarCatalogoExcel} disabled={filtrados.length === 0}><FileSpreadsheet className="mr-2 size-4" />Exportar Excel</Button>
              <Button type="button" variant="outline" className="h-10" onClick={imprimirCatalogoPdf} disabled={filtrados.length === 0}><Printer className="mr-2 size-4" />Gerar PDF</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-muted/10 text-left">
                <th className="px-4 py-3 font-medium">Equipamento</th><th className="px-4 py-3 font-medium">Categoria</th><th className="px-4 py-3 font-medium">Controle</th><th className="px-4 py-3 text-center font-medium">Saldo</th><th className="px-4 py-3 text-center font-medium">Almox.</th><th className="px-4 py-3 text-center font-medium">Em uso</th><th className="px-4 py-3 text-center font-medium">Manut.</th><th className="px-4 py-3 text-center font-medium">Registros</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 text-right font-medium">Ações</th>
              </tr></thead>
              <tbody>
                {equipamentosVisiveis.map((e) => {
                  const registros = estoquesFiltradosPorEquipamento.get(e.id) ?? [];
                  const resumoVisivel = resumoFiltradoPorEquipamento.get(e.id) ?? {
                    saldo: 0,
                    almoxarifado: 0,
                    apropriado: 0,
                    manutencao: 0,
                  };
                  const saldo = resumoVisivel.saldo;
                  const almox = resumoVisivel.almoxarifado;
                  const emUso = resumoVisivel.apropriado;
                  const manutencao = resumoVisivel.manutencao;
                  return <tr key={e.id} className="group border-b transition-colors last:border-0 hover:bg-muted/20">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${e.ativo === false ? "border-muted bg-muted/50 text-muted-foreground" : "border-primary/15 bg-primary/5 text-primary"}`}><Box className="h-5 w-5" /></div>
                        <div className="min-w-0"><div className="font-semibold leading-tight">{e.nome}{e.situacao === "PLANEJADO" && <Badge variant="outline" className="ml-2">Planejado</Badge>}</div>{(e.marca || e.modelo) && <div className="mt-1 text-xs text-muted-foreground">{[e.marca, e.modelo].filter(Boolean).join(" • ")}</div>}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5"><span className="text-sm">{categoriaPorId.get(e.categoria_id) ?? "—"}</span></td>
                    <td className="px-4 py-3.5"><Badge variant="outline" className="bg-background">{e.tipo_controle === "INDIVIDUAL" ? "Individual" : "Quantitativo"}</Badge></td>
                    <td className="px-4 py-3.5 text-center"><span className="inline-flex min-w-9 items-center justify-center rounded-lg border bg-background px-2 py-1 font-bold">{saldo}</span></td>
                    <td className="px-4 py-3.5 text-center"><span className="inline-flex items-center gap-1.5 font-medium text-emerald-700"><Warehouse className="h-3.5 w-3.5" />{almox}</span></td>
                    <td className="px-4 py-3.5 text-center"><span className="inline-flex items-center gap-1.5 font-medium text-blue-700"><UserRound className="h-3.5 w-3.5" />{emUso}</span></td>
                    <td className="px-4 py-3.5 text-center"><span className={`inline-flex items-center gap-1.5 font-medium ${manutencao > 0 ? "text-orange-700" : "text-muted-foreground"}`}><Wrench className="h-3.5 w-3.5" />{manutencao}</span></td>
                    <td className="px-4 py-3.5 text-center"><Badge variant="outline" className="min-w-8 justify-center">{registros.length}</Badge></td>
                    <td className="px-4 py-3.5">
                      <label className="inline-flex cursor-pointer items-center gap-2" title={e.ativo === false ? "Ativar equipamento" : "Desativar equipamento"}>
                        <input type="checkbox" checked={e.ativo !== false} onChange={() => void alternarAtivo(e)} className="h-4 w-4 cursor-pointer rounded border-input accent-primary" />
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${e.ativo === false ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>{e.ativo === false ? <CircleAlert className="h-3 w-3" /> : <CircleCheck className="h-3 w-3" />}{e.ativo === false ? "Inativo" : "Ativo"}</span>
                      </label>
                    </td>
                    <td className="px-4 py-3.5"><div className="flex justify-end gap-1 opacity-80 transition-opacity group-hover:opacity-100"><Button variant="ghost" size="icon" className="h-8 w-8" title="Detalhes" onClick={() => void abrirDetalhes(e)}><Eye className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8" title="Adicionar estoque" onClick={() => abrirNovoEstoque(e)}><Plus className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8" title="Editar" onClick={() => abrirEdicao(e)}><Pencil className="h-4 w-4" /></Button><Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-destructive"
                        title={saldo > 0 ? `Exclusão bloqueada: saldo físico ${saldo}. Encerre o equipamento no estoque.` : "Excluir"}
                        disabled={saldo > 0}
                        onClick={() => solicitarExclusao(e)}
                      ><Trash2 className="h-4 w-4" /></Button></div></td>
                  </tr>;
                })}
                {filtrados.length === 0 && <tr><td colSpan={10} className="py-14 text-center text-sm text-muted-foreground"><div className="flex flex-col items-center gap-2"><Box className="h-8 w-8 text-muted-foreground/50" /><span>{busca ? "Nenhum equipamento encontrado." : "Nenhum equipamento cadastrado."}</span></div></td></tr>}
              </tbody>
            </table>
          </div>
          {filtrados.length > 0 && <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{`Mostrando ${paginaCatalogoSegura * itensPorPagina + 1}–${Math.min((paginaCatalogoSegura + 1) * itensPorPagina, filtrados.length)} de ${filtrados.length}`}</span>
              <label className="flex items-center gap-2">
                <span>Por página</span>
                <select
                  aria-label="Equipamentos por página"
                  className="h-8 rounded-md border border-input bg-background px-2 text-foreground"
                  value={itensPorPagina}
                  onChange={(event) => setItensPorPagina(Number(event.target.value))}
                >
                  {[10, 25, 50, 100].map((quantidade) => <option key={quantidade} value={quantidade}>{quantidade}</option>)}
                </select>
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <span>{`Página ${paginaCatalogoSegura + 1} de ${totalPaginasCatalogo}`}</span>
              <Button type="button" variant="outline" size="sm" className="h-8" disabled={paginaCatalogoSegura === 0} onClick={() => setPaginaCatalogo((pagina) => Math.max(0, pagina - 1))}>
                <ChevronLeft className="mr-1 size-4" />Anterior
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8" disabled={paginaCatalogoSegura >= totalPaginasCatalogo - 1} onClick={() => setPaginaCatalogo((pagina) => Math.min(totalPaginasCatalogo - 1, pagina + 1))}>
                Próxima<ChevronRight className="ml-1 size-4" />
              </Button>
            </div>
          </div>}
        </CardContent>
      </Card>
    </div>

    <Dialog
      open={Boolean(equipamentoExclusaoPendente)}
      onOpenChange={(open) => {
        if (!open && !salvando) setEquipamentoExclusaoPendente(null);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir equipamento?</DialogTitle>
        </DialogHeader>
        {equipamentoExclusaoPendente && (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="font-semibold text-amber-950">{equipamentoExclusaoPendente.nome}</p>
              <p className="mt-1 text-sm text-amber-900/80">
                O equipamento está encerrado no estoque e não possui saldo físico.
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              Esta ação excluirá o cadastro do catálogo. Confirme somente se o encerramento do equipamento no estoque já foi concluído.
            </p>
            <p className="text-sm font-medium">Deseja realmente excluir este equipamento?</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setEquipamentoExclusaoPendente(null)} disabled={salvando}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={() => void confirmarExclusao()} disabled={salvando}>
            {salvando ? "Excluindo..." : "Excluir equipamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={Boolean(equipamentoDetalhe)} onOpenChange={(open) => !open && setEquipamentoDetalhe(null)}><DialogContent className="w-[calc(100vw-1rem)] max-w-none max-h-[95vh] overflow-y-auto p-3 sm:w-[calc(100vw-2rem)] sm:max-w-[1400px] sm:p-5 lg:max-w-[1500px]"><DialogHeader><DialogTitle className="flex items-center gap-2"><Box className="h-5 w-5 text-primary" />Detalhes do equipamento</DialogTitle></DialogHeader>{equipamentoDetalhe && <div className="space-y-6">
      <div className="rounded-lg border bg-muted/30 p-4"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><h2 className="text-xl font-semibold">{equipamentoDetalhe.nome}</h2><div className="mt-2 flex flex-wrap items-center gap-2"><Badge variant="secondary">{categoriaPorId.get(equipamentoDetalhe.categoria_id) ?? "Sem categoria"}</Badge><Badge variant="outline">{equipamentoDetalhe.tipo_controle === "INDIVIDUAL" ? "Controle individual" : "Controle quantitativo"}</Badge><Badge variant={equipamentoDetalhe.situacao === "PLANEJADO" ? "outline" : "secondary"}>{equipamentoDetalhe.situacao === "PLANEJADO" ? "Planejado" : "Operacional"}</Badge><Badge variant={equipamentoDetalhe.ativo === false ? "outline" : "secondary"}>{equipamentoDetalhe.ativo === false ? "Inativo" : "Ativo"}</Badge></div><p className="mt-3 text-sm text-muted-foreground">{[equipamentoDetalhe.marca, equipamentoDetalhe.modelo].filter(Boolean).join(" • ") || "Marca/modelo não informados"}</p>{equipamentoDetalhe.descricao && <p className="mt-2 max-w-3xl text-sm">{equipamentoDetalhe.descricao}</p>}</div><Button onClick={() => abrirNovoEstoque(equipamentoDetalhe)} disabled={equipamentoDetalhe.ativo === false || equipamentoDetalhe.situacao === "PLANEJADO"}><Plus className="mr-2 h-4 w-4" />Adicionar estoque</Button></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><div className="rounded-xl border border-primary/15 bg-primary/5 p-4"><div className="flex items-center gap-2 text-xs font-medium text-primary"><Box className="h-4 w-4" />Saldo</div><p className="mt-2 text-2xl font-bold">{resumoFiltradoPorEquipamento.get(equipamentoDetalhe.id)?.saldo ?? 0}</p></div><div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4"><div className="flex items-center gap-2 text-xs font-medium text-emerald-700"><Warehouse className="h-4 w-4" />Almoxarifado</div><p className="mt-2 text-2xl font-bold text-emerald-800">{resumoFiltradoPorEquipamento.get(equipamentoDetalhe.id)?.almoxarifado ?? 0}</p></div><div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4"><div className="flex items-center gap-2 text-xs font-medium text-blue-700"><UserRound className="h-4 w-4" />Em uso</div><p className="mt-2 text-2xl font-bold text-blue-800">{resumoFiltradoPorEquipamento.get(equipamentoDetalhe.id)?.apropriado ?? 0}</p></div><div className="rounded-xl border border-orange-200 bg-orange-50/60 p-4"><div className="flex items-center gap-2 text-xs font-medium text-orange-700"><Wrench className="h-4 w-4" />Manutenção</div><p className="mt-2 text-2xl font-bold text-orange-800">{resumoFiltradoPorEquipamento.get(equipamentoDetalhe.id)?.manutencao ?? 0}</p></div><div className="rounded-xl border bg-muted/20 p-4"><div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><ClipboardList className="h-4 w-4" />Registros físicos</div><p className="mt-2 text-2xl font-bold">{estoqueSelecionado.length}</p></div></div>
      <div className="space-y-3"><div><h3 className="font-semibold">Estoque físico</h3><p className="text-sm text-muted-foreground">Cada linha representa um registro físico independente. A equipe proprietária identifica a origem do lote, mesmo quando o equipamento é quantitativo e não possui serial.</p></div><div className="overflow-x-auto rounded-lg border"><table className="min-w-[1120px] w-full text-sm"><thead><tr className="border-b bg-muted/30 text-left"><th className="px-3 py-3">Proprietário</th><th className="px-3 py-3">Equipe proprietária</th><th className="px-3 py-3">Vínculo</th><th className="px-3 py-3">Localização atual</th><th className="px-3 py-3">Identificação</th><th className="px-3 py-3">Serial</th><th className="px-3 py-3">Patrimônio</th><th className="px-3 py-3">Saldo</th>{financeiroEquipamentosAtivo && <><th className="px-3 py-3">Valor efetivo</th><th className="px-3 py-3">Recorrente</th></>}<th className="px-3 py-3">Ativo</th>{financeiroEquipamentosAtivo && <th className="px-3 py-3 text-right">Financeiro</th>}</tr></thead><tbody>{estoqueSelecionado.map((e) => { const equipamento = equipamentoDetalhe; const valorUnitario = resolverValorUnitario(equipamento, e); const custoRecorrente = resolverCustoRecorrenteUnitario(equipamento, e); const valorTotal = valorUnitario == null ? null : valorUnitario * Math.max(0, e.quantidade); const recorrenteTotal = custoRecorrente == null ? null : custoRecorrente * Math.max(0, e.quantidade); const valorEspecifico = e.valor_unitario != null; const recorrenteEspecifico = e.custo_recorrente_unitario != null; return <tr key={e.id} className="border-b last:border-0 align-top"><td className="px-3 py-3">{empresaPorId.get(e.empresa_id) ?? "—"}</td><td className="px-3 py-3">{equipePorId.get(e.equipe_id ?? "") ?? "Projeto inteiro"}</td><td className="px-3 py-3">{vinculoLabel(e.vinculo)}</td><td className="px-3 py-3"><div className="space-y-1">{(alocacoesAtuais.get(e.id) ?? []).map((local) => <div key={`${local.tipo}:${local.id}`}><span>{rotuloLocal(local)}</span><span className="ml-2 text-xs text-muted-foreground">({local.quantidade})</span></div>)}{(alocacoesAtuais.get(e.id) ?? []).length === 0 && <span className={resumoPorEstoque.get(e.id)?.saldo === 0 ? "font-medium text-muted-foreground" : "text-muted-foreground"}>{situacaoSemLocalizacao(e.id)}</span>}</div></td><td className="px-3 py-3">{e.identificacao ?? "—"}</td><td className="px-3 py-3">{e.serial ?? "—"}</td><td className="px-3 py-3">{e.patrimonio ?? "—"}</td><td className="px-3 py-3 font-medium">{resumoPorEstoque.get(e.id)?.saldo ?? Math.max(0, e.quantidade - e.devolvido)}</td>{financeiroEquipamentosAtivo && <><td className="px-3 py-3"><div className="font-semibold">{valorTotal == null ? "—" : valorTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div><div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><span>{valorUnitario == null ? "Sem valor" : `${valorUnitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} / un.`}</span><Badge variant="outline" className="h-5 px-1.5 text-[10px]">{valorEspecifico ? "Específico" : "Padrão"}</Badge></div></td><td className="px-3 py-3"><div className="font-medium">{recorrenteTotal == null ? "—" : recorrenteTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div><div className="mt-1 text-xs text-muted-foreground">{(e.periodicidade_custo ?? equipamento.periodicidade_custo) === "HORA" ? "por hora" : (e.periodicidade_custo ?? equipamento.periodicidade_custo) === "DIA" ? "por dia" : (e.periodicidade_custo ?? equipamento.periodicidade_custo) === "SEMANA" ? "por semana" : (e.periodicidade_custo ?? equipamento.periodicidade_custo) === "MES" ? "por mês" : (e.periodicidade_custo ?? equipamento.periodicidade_custo) === "ANO" ? "por ano" : "sem periodicidade"}{recorrenteEspecifico ? " · específico" : " · padrão"}</div></td></>}<td className="px-3 py-3"><label className="inline-flex cursor-pointer items-center gap-2" title={e.ativo === false ? "Ativar registro" : "Desativar registro"}><input type="checkbox" checked={e.ativo !== false} onChange={() => void alternarEstoqueAtivo(e)} className="h-4 w-4 cursor-pointer rounded border-input accent-primary" /><span className="text-xs text-muted-foreground">{e.ativo === false ? "Inativo" : "Ativo"}</span></label></td>{financeiroEquipamentosAtivo && <td className="px-3 py-3 text-right"><Button variant="outline" size="sm" className="h-8" onClick={() => abrirEdicaoFinanceiro(e)}><DollarSign className="mr-1.5 h-3.5 w-3.5" />Editar custos</Button></td>}</tr>; })}{estoqueSelecionado.length === 0 && <tr><td colSpan={financeiroEquipamentosAtivo ? 12 : 9} className="py-8 text-center text-muted-foreground">Nenhum registro de estoque.</td></tr>}</tbody></table></div></div>
      {estoqueSelecionado.length > 0 && <section className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
        <div><h3 className="font-semibold">Correção cadastral do registro físico</h3><p className="mt-1 text-sm text-muted-foreground">Corrija erros de digitação sem alterar quantidade, saldo, movimentações, apropriações ou histórico operacional.</p></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{estoqueSelecionado.map((estoque) => <div key={estoque.id} className="flex items-center justify-between gap-3 rounded-lg border bg-background p-3"><div className="min-w-0"><p className="truncate font-medium">{estoque.identificacao || estoque.patrimonio || estoque.serial || `Registro ${estoque.id.slice(0, 8)}`}</p><p className="truncate text-xs text-muted-foreground">{[estoque.identificacao && `ID: ${estoque.identificacao}`, estoque.patrimonio && `Patrimônio: ${estoque.patrimonio}`, estoque.serial && `Serial: ${estoque.serial}`].filter(Boolean).join(" · ") || "Sem identificadores"}</p></div><Button type="button" size="sm" variant="outline" onClick={() => abrirEdicaoEstoque(estoque)}><Pencil className="mr-1.5 size-3.5" />Editar</Button></div>)}</div>
      </section>}
      {(manutencaoEquipamentosAtivo || manutencoesSelecionadas.length > 0) && <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">Ciclo de manutenção</h3>
              {manutencoesSelecionadas.some((item) => item.status_operacional === "AGUARDANDO_ENVIO" || item.status_operacional === "EM_MANUTENCAO") && (
                <Badge variant="outline" className="border-orange-200 bg-orange-50 text-orange-700">
                  {manutencoesSelecionadas.filter((item) => item.status_operacional === "AGUARDANDO_ENVIO" || item.status_operacional === "EM_MANUTENCAO").length} em aberto
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Sinalização abre o ciclo, envio inicia a manutenção e retorno encerra automaticamente a ocorrência.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!manutencaoEquipamentosAtivo && <Badge variant="outline" className="h-9 items-center border-muted-foreground/20 px-3 text-muted-foreground">Detalhamento desativado</Badge>}
            {manutencaoEquipamentosAtivo && <Button size="sm" variant="outline" onClick={abrirNovaManutencaoRetroativa}><Wrench className="mr-2 h-4 w-4" />Registrar retroativa</Button>}
          </div>
        </div>

        {!manutencaoEquipamentosAtivo && <div className="rounded-xl border border-dashed bg-muted/20 p-4 text-sm text-muted-foreground">
          O detalhamento de manutenção está desativado. Os ciclos continuam sendo criados, atualizados e encerrados pelas movimentações para preservar o histórico operacional.
        </div>}

        <div className="grid gap-3 lg:grid-cols-2">
          {manutencoesSelecionadas.map((manutencao) => {
            const stock = estoquePorId.get(manutencao.estoque_equipamento_id);
            const sinalizacao = manutencao.movimento_sinalizacao_id ? movimentacaoPorId.get(manutencao.movimento_sinalizacao_id) : undefined;
            const envio = manutencao.movimento_envio_id ? movimentacaoPorId.get(manutencao.movimento_envio_id) : undefined;
            const retorno = manutencao.movimento_retorno_id ? movimentacaoPorId.get(manutencao.movimento_retorno_id) : undefined;
            const statusClass =
              manutencao.status_operacional === "CONCLUIDA"
                ? "border-emerald-200 bg-emerald-50/50"
                : manutencao.status_operacional === "CANCELADA"
                  ? "border-red-200 bg-red-50/40"
                  : "border-orange-200 bg-orange-50/40";
            const detalhamentoPendente = manutencao.status_detalhamento !== "DETALHADA";
            return <div key={manutencao.id} className={`rounded-xl border p-4 ${statusClass}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{manutencaoEquipamentoTipoLabel(manutencao.tipo)}</Badge>
                    <Badge variant="outline">{manutencaoEquipamentoStatusLabel(manutencao.status_operacional)}</Badge>
                    <Badge variant="outline" className={detalhamentoPendente ? "border-amber-200 bg-amber-50 text-amber-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}>{manutencaoEquipamentoDetalhamentoLabel(manutencao.status_detalhamento)}</Badge>
                  </div>
                  <p className="mt-2 font-semibold">{manutencao.motivo}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {stock ? (stock.identificacao || stock.patrimonio || stock.serial || `Registro ${stock.id.slice(0, 8)}`) : "Registro físico não localizado"}
                    {` · quantidade ${manutencao.quantidade}`}
                  </p>
                </div>
                {manutencaoEquipamentosAtivo && detalhamentoPendente && (
                  <Button variant="outline" size="sm" onClick={() => abrirEdicaoManutencao(manutencao)}><Pencil className="mr-2 h-3.5 w-3.5" />Detalhar</Button>
                )}
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2 text-sm">
                <div><span className="text-muted-foreground">Sinalização:</span> {sinalizacao?.data ? new Date(sinalizacao.data + "T00:00:00").toLocaleDateString("pt-BR") : new Date(manutencao.data_abertura + "T00:00:00").toLocaleDateString("pt-BR")}</div>
                <div><span className="text-muted-foreground">Envio:</span> {envio?.data ? new Date(envio.data + "T00:00:00").toLocaleDateString("pt-BR") : "Aguardando envio"}</div>
                <div><span className="text-muted-foreground">Previsão:</span> {manutencao.data_previsao_retorno ? new Date(manutencao.data_previsao_retorno + "T00:00:00").toLocaleDateString("pt-BR") : "—"}</div>
                <div><span className="text-muted-foreground">Retorno:</span> {retorno?.data ? new Date(retorno.data + "T00:00:00").toLocaleDateString("pt-BR") : "Em aberto"}</div>
                <div><span className="text-muted-foreground">Origem:</span> {manutencao.origem === "AUTOMATICA" ? "Movimentação" : manutencao.origem === "RETROATIVA" ? "Retroativa" : "Manual"}</div>
                <div><span className="text-muted-foreground">Empresa:</span> {manutencao.empresa_id ? (empresaPorId.get(manutencao.empresa_id) ?? "Não localizada") : "Não informada"}</div>
              </div>

              {sinalizacao?.observacoes && <div className="mt-3 rounded-lg border bg-background/70 p-3 text-sm"><span className="font-medium">Relato na sinalização:</span> {sinalizacao.observacoes}</div>}
              {envio?.observacoes && <div className="mt-2 rounded-lg border bg-background/70 p-3 text-sm"><span className="font-medium">Observação do envio:</span> {envio.observacoes}</div>}
              {retorno?.observacoes && <div className="mt-2 rounded-lg border bg-background/70 p-3 text-sm"><span className="font-medium">Relato no retorno:</span> {retorno.observacoes}</div>}
              {manutencao.descricao_servico && <p className="mt-3 text-sm"><span className="font-medium">Serviço:</span> {manutencao.descricao_servico}</p>}
              {manutencao.resultado && <p className="mt-2 text-sm"><span className="font-medium">Resultado:</span> {manutencao.resultado}</p>}
              {manutencao.observacoes && <p className="mt-2 text-sm"><span className="font-medium">Detalhamento:</span> {manutencao.observacoes}</p>}
              {documentosEquipamentosAtivo && (() => {
                const vinculos = manutencaoDocumentos.get(manutencao.id) ?? [];
                const apropriado = apropriadoPorManutencao.get(manutencao.id) ?? 0;
                return <div className="mt-4 rounded-xl border bg-background/70 p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      <div>
                        <p className="text-sm font-semibold">Documentos e custos</p>
                        <p className="text-xs text-muted-foreground">{vinculos.length} documento(s) vinculado(s){financeiroEquipamentosAtivo ? ` · ${apropriado.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} apropriado` : ""}</p>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => abrirDocumentosManutencao(manutencao)}>
                      <Link2 className="mr-2 h-3.5 w-3.5" />Gerenciar
                    </Button>
                  </div>
                  {vinculos.length > 0 && <div className="mt-3 space-y-2">
                    {vinculos.map((vinculo) => {
                      const documento = documentos.find((item) => item.id === vinculo.documento_id);
                      return <div key={vinculo.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{documento ? `${documento.tipo === "NOTA_FISCAL" ? "NF" : documento.tipo} ${documento.numero}` : `Documento ${vinculo.documento_id.slice(0, 8)}`}</p>
                          {documento?.valor_total != null && <p className="text-xs text-muted-foreground">{documento.valor_total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>}
                        </div>
                      </div>;
                    })}
                  </div>}
                </div>;
              })()}
            </div>;
          })}
        </div>
        {manutencoesSelecionadas.length === 0 && <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma ocorrência de manutenção registrada para este equipamento. As próximas sinalizações criarão o ciclo automaticamente.</div>}
      </div>}
      <div className="space-y-3"><div><h3 className="font-semibold">Histórico de movimentações</h3><p className="text-sm text-muted-foreground">Histórico do equipamento, separado por registro físico.</p></div><div className="space-y-3">{estoqueSelecionado.map((e) => { const historico = movimentosPorEstoque.get(e.id) ?? []; const aberto = historicosAbertos.has(e.id); return <div key={e.id} className="rounded-lg border"><button type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted/50" onClick={() => setHistoricosAbertos((atual) => { const proximo = new Set(atual); if (proximo.has(e.id)) proximo.delete(e.id); else proximo.add(e.id); return proximo; })}><div className="min-w-0"><div className="font-medium">{e.identificacao || e.patrimonio || e.serial || `Registro ${e.id.slice(0, 8)}`}</div><div className="mt-1 text-xs text-muted-foreground">{historico.length} {historico.length === 1 ? "movimentação registrada" : "movimentações registradas"}</div></div><div className="flex shrink-0 items-center gap-3"><Badge variant="outline">Saldo: {resumoPorEstoque.get(e.id)?.saldo ?? Math.max(0, e.quantidade - e.devolvido)}</Badge><ChevronDown className={`h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} /></div></button>{aberto && <div className="border-t px-4"><div className="divide-y">{historico.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nenhuma movimentação registrada.</p> : historico.map((movimento) => { const visual = movimentacaoVisual(movimento.tipo); const Icon = visual.icon; return <div key={movimento.id} className="group grid gap-3 py-4 sm:grid-cols-[110px_1fr_auto] sm:items-start"><div className="pt-1 text-xs text-muted-foreground">{dataMovimentacao(movimento)}</div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${visual.badgeClass}`}><Icon className={`h-3.5 w-3.5 ${visual.iconClass}`} />{visual.label}</span><span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">Qtd. {movimento.quantidade}</span></div><div className="mt-2 flex flex-wrap items-center gap-2 text-sm"><span className="inline-flex items-center rounded-md border bg-background px-2 py-1">{rotuloParticipante(movimento.tipo_origem, movimento.origem_id)}</span><span className="text-muted-foreground">→</span><span className="inline-flex items-center rounded-md border bg-background px-2 py-1">{rotuloParticipante(movimento.tipo_destino, movimento.destino_id)}</span></div>{movimento.referencia_documento && <div className="mt-2 text-xs text-muted-foreground">Documento: {movimento.referencia_documento}</div>}{movimento.observacoes && <div className="mt-1 text-xs text-muted-foreground">{movimento.observacoes}</div>}</div></div>; })}</div></div>}</div>; })}</div></div>
    </div>}</DialogContent></Dialog>


    <Dialog open={Boolean(estoqueFinanceiroEditando)} onOpenChange={(open) => !open && setEstoqueFinanceiroEditando(null)}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle className="flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary" />Financeiro do registro físico</DialogTitle></DialogHeader>{estoqueFinanceiroEditando && <div className="space-y-5 py-2"><div className="rounded-xl border bg-muted/30 p-4"><div className="font-semibold">{equipamentoDetalhe?.nome ?? "Equipamento"}</div><div className="mt-1 text-sm text-muted-foreground">{estoqueFinanceiroEditando.identificacao || estoqueFinanceiroEditando.patrimonio || estoqueFinanceiroEditando.serial || `Registro ${estoqueFinanceiroEditando.id.slice(0, 8)}`} · {vinculoLabel(estoqueFinanceiroEditando.vinculo)} · quantidade {estoqueFinanceiroEditando.quantidade}</div></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Valor unitário efetivo</Label><Input type="number" min="0" step="0.01" value={estoqueFinanceiroFormulario.valor_unitario} onChange={(e) => setEstoqueFinanceiroFormulario((atual) => ({ ...atual, valor_unitario: e.target.value }))} placeholder="Usar valor padrão do cadastro" /><p className="text-xs text-muted-foreground">Deixe vazio para usar o valor padrão do cadastro.</p></div><div className="space-y-2"><Label>Custo recorrente unitário</Label><Input type="number" min="0" step="0.01" value={estoqueFinanceiroFormulario.custo_recorrente_unitario} onChange={(e) => setEstoqueFinanceiroFormulario((atual) => ({ ...atual, custo_recorrente_unitario: e.target.value }))} placeholder="Usar custo padrão" /><p className="text-xs text-muted-foreground">Deixe vazio para usar o custo padrão do cadastro.</p></div></div><div className="space-y-2"><Label>Periodicidade do custo recorrente</Label><Select value={estoqueFinanceiroFormulario.periodicidade_custo || "__padrao__"} onValueChange={(v) => setEstoqueFinanceiroFormulario((atual) => ({ ...atual, periodicidade_custo: v === "__padrao__" ? "" : v as EstoqueFormulario["periodicidade_custo"] }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__padrao__">Usar padrão do cadastro</SelectItem><SelectItem value="HORA">Por hora</SelectItem><SelectItem value="DIA">Por dia</SelectItem><SelectItem value="SEMANA">Por semana</SelectItem><SelectItem value="MES">Por mês</SelectItem><SelectItem value="ANO">Por ano</SelectItem></SelectContent></Select></div><div className="rounded-xl border bg-muted/20 p-4 text-sm"><div className="font-medium">Como será calculado</div><div className="mt-2 grid gap-2 sm:grid-cols-2"><div><span className="text-muted-foreground">Valor do registro:</span> <strong>{(() => { const unit = resolverValorUnitario(equipamentoDetalhe!, estoqueFinanceiroEditando); return unit == null ? "—" : (unit * Math.max(0, estoqueFinanceiroEditando.quantidade)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); })()}</strong></div><div><span className="text-muted-foreground">Recorrente:</span> <strong>{(() => { const unit = resolverCustoRecorrenteUnitario(equipamentoDetalhe!, estoqueFinanceiroEditando); return unit == null ? "—" : (unit * Math.max(0, estoqueFinanceiroEditando.quantidade)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); })()}</strong></div></div></div></div>}<DialogFooter><Button variant="outline" onClick={() => setEstoqueFinanceiroEditando(null)} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvarFinanceiroEstoque()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar custos"}</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={dialogManutencao} onOpenChange={(open) => { if (!open) { setDialogManutencao(false); setManutencaoEditando(null); } }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-none max-h-[92vh] overflow-y-auto sm:w-[calc(100vw-2rem)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Wrench className="h-5 w-5 text-orange-600" />Detalhar manutenção</DialogTitle>
        </DialogHeader>
        {manutencaoEditando && <div className="grid gap-4 py-2">
          <div className="rounded-xl border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{manutencaoEquipamentoStatusLabel(manutencaoEditando.status_operacional)}</Badge>
              <Badge variant="outline">{manutencaoEquipamentoDetalhamentoLabel(manutencaoEditando.status_detalhamento)}</Badge>
              <Badge variant="outline">Qtd. {manutencaoEditando.quantidade}</Badge>
            </div>
            <p className="mt-2 font-semibold">{manutencaoEditando.motivo}</p>
            <p className="mt-1 text-xs text-muted-foreground">O estado operacional é controlado pelas movimentações. Aqui entram somente as informações complementares da ocorrência.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Tipo</Label><Select value={manutencaoFormulario.tipo} onValueChange={(v) => atualizarManutencao("tipo", v as ManutencaoEquipamentoTipo)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CORRETIVA">Corretiva</SelectItem><SelectItem value="PREVENTIVA">Preventiva</SelectItem><SelectItem value="INSPECAO">Inspeção</SelectItem><SelectItem value="OUTRA">Outra</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Empresa / oficina</Label><Combobox opcoes={[{ value: "__nenhuma__", label: "Não informada" }, ...empresas.map((empresa) => ({ value: empresa.id, label: empresa.nome }))]} value={manutencaoFormulario.empresa_id || "__nenhuma__"} onChange={(v) => atualizarManutencao("empresa_id", !v || v === "__nenhuma__" ? "" : v)} placeholder="Não informada" vazio="Nenhuma empresa encontrada." allowClear={false} /></div>
          </div>
          <div className="space-y-2"><Label>Motivo / diagnóstico</Label><Input value={manutencaoFormulario.motivo} onChange={(e) => atualizarManutencao("motivo", e.target.value)} /></div>
          <div className="space-y-2"><Label>Serviço / descrição técnica</Label><textarea value={manutencaoFormulario.descricao_servico} onChange={(e) => atualizarManutencao("descricao_servico", e.target.value)} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Serviço executado, peças, diagnóstico ou outras informações técnicas..." /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Previsão de retorno</Label><Input type="date" value={manutencaoFormulario.data_previsao_retorno} onChange={(e) => atualizarManutencao("data_previsao_retorno", e.target.value)} /></div>
            <div className="rounded-xl border bg-muted/20 p-3 text-sm"><span className="font-medium">Ciclo:</span> {manutencaoEditando.data_abertura} → {manutencaoEditando.data_envio ?? "aguardando envio"} → {manutencaoEditando.data_retorno ?? "em aberto"}</div>
          </div>
          <div className="space-y-2"><Label>Resultado</Label><textarea value={manutencaoFormulario.resultado} onChange={(e) => atualizarManutencao("resultado", e.target.value)} rows={2} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Conclusão técnica, causa identificada, condição de retorno..." /></div>
          <div className="space-y-2"><Label>Observações complementares</Label><textarea value={manutencaoFormulario.observacoes} onChange={(e) => atualizarManutencao("observacoes", e.target.value)} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Complemento ao que foi registrado nas movimentações..." /></div>
          <div className="rounded-xl border bg-muted/20 p-4 text-xs text-muted-foreground">Os relatos do operador nas movimentações de sinalização, envio e retorno continuam preservados como fonte operacional da ocorrência.</div>
        </div>}
        <DialogFooter><Button variant="outline" onClick={() => { setDialogManutencao(false); setManutencaoEditando(null); }} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvarManutencaoDetalhamento()} disabled={salvando || !manutencaoEditando}>{salvando ? "Salvando..." : "Salvar detalhamento"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={dialogDocumentosManutencao} onOpenChange={(open) => { if (!open) { setDialogDocumentosManutencao(false); setDocumentosManutencaoEditando(null); } }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-none max-h-[92vh] overflow-y-auto sm:w-[calc(100vw-2rem)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />Documentos e custos da manutenção</DialogTitle>
        </DialogHeader>
        {documentosManutencaoEditando && <div className="space-y-5 py-2">
          <div className="rounded-xl border bg-muted/30 p-4">
            <p className="font-semibold">{documentosManutencaoEditando.motivo}</p>
            <p className="mt-1 text-xs text-muted-foreground">O vínculo documental preserva a evidência da manutenção. A apropriação financeira é um rateio separado do histórico físico.</p>
          </div>

          <section className="space-y-3">
            <div>
              <h3 className="font-semibold">Vincular documento</h3>
              <p className="text-xs text-muted-foreground">Um mesmo documento pode ser relacionado a mais de um equipamento.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="sm:flex-1"><Combobox opcoes={[{ value: "__nenhum__", label: "Selecione..." }, ...documentos.filter((documento) => !(manutencaoDocumentos.get(documentosManutencaoEditando.id) ?? []).some((vinculo) => vinculo.documento_id === documento.id)).map((documento) => ({ value: documento.id, label: `${documento.tipo === "NOTA_FISCAL" ? "NF" : documento.tipo} ${documento.numero}${documento.serie ? ` · Série ${documento.serie}` : ""}`, hint: documento.empresa_id ? (empresaPorId.get(documento.empresa_id) ?? "Empresa não localizada") : "Sem empresa informada" }))]} value={documentoSelecionadoId || "__nenhum__"} onChange={(v) => setDocumentoSelecionadoId(!v || v === "__nenhum__" ? "" : v)} placeholder="Selecione um documento" vazio="Nenhum documento disponível." allowClear={false} /></div>
              <Button onClick={() => void vincularDocumentoManutencao()} disabled={salvando || !documentoSelecionadoId}><Link2 className="mr-2 h-4 w-4" />Vincular</Button>
            </div>
            <div className="space-y-2">
              {(manutencaoDocumentos.get(documentosManutencaoEditando.id) ?? []).map((vinculo) => {
                const documento = documentos.find((item) => item.id === vinculo.documento_id);
                return <div key={vinculo.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0"><p className="truncate text-sm font-medium">{documento ? `${documento.tipo === "NOTA_FISCAL" ? "NF" : documento.tipo} ${documento.numero}` : vinculo.documento_id}</p><p className="text-xs text-muted-foreground">{documento?.empresa_id ? (empresaPorId.get(documento.empresa_id) ?? "Empresa não localizada") : "Sem empresa informada"}{documento?.valor_total != null ? ` · ${documento.valor_total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}</p></div>
                  <Button variant="ghost" size="icon" title="Desvincular" disabled={salvando} onClick={() => void desvincularDocumentoManutencao(vinculo.id)}><Unlink2 className="h-4 w-4" /></Button>
                </div>;
              })}
              {(manutencaoDocumentos.get(documentosManutencaoEditando.id) ?? []).length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nenhum documento vinculado.</p>}
            </div>
          </section>

          {financeiroEquipamentosAtivo && <section className="space-y-3 rounded-xl border bg-muted/10 p-4">
            <div>
              <h3 className="font-semibold">Apropriar custo</h3>
              <p className="text-xs text-muted-foreground">O valor apropriado fica vinculado ao documento e à ocorrência, mantendo o rateio auditável.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label>Documento</Label><Combobox opcoes={[{ value: "__nenhum__", label: "Selecione..." }, ...(manutencaoDocumentos.get(documentosManutencaoEditando.id) ?? []).map((vinculo) => { const documento = documentos.find((item) => item.id === vinculo.documento_id); return documento ? { value: documento.id, label: `${documento.tipo === "NOTA_FISCAL" ? "NF" : documento.tipo} ${documento.numero}` } : null; }).filter((item): item is { value: string; label: string } => item !== null)]} value={apropriacaoDocumentoId || "__nenhum__"} onChange={(v) => void selecionarDocumentoParaApropriacao(!v || v === "__nenhum__" ? "" : v)} placeholder="Selecione..." vazio="Nenhum documento vinculado." allowClear={false} /></div>
              <div className="space-y-2"><Label>Item do documento</Label><Combobox opcoes={[{ value: "__documento__", label: "Documento inteiro" }, ...apropriacaoDocumentosItens.map((item) => ({ value: item.id, label: item.descricao }))]} value={apropriacaoDocumentoItemId || "__documento__"} onChange={(v) => setApropriacaoDocumentoItemId(!v || v === "__documento__" ? "" : v)} placeholder="Documento inteiro" vazio="Nenhum item encontrado." allowClear={false} disabled={!apropriacaoDocumentoId} /></div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1 space-y-2"><Label>Valor apropriado *</Label><Input type="number" min="0.01" step="0.01" value={valorApropriacao} onChange={(e) => setValorApropriacao(e.target.value)} placeholder="0,00" /></div><Button onClick={() => void criarApropriacaoFinanceira()} disabled={salvando || !apropriacaoDocumentoId}><DollarSign className="mr-2 h-4 w-4" />Apropriar</Button></div>
            <div className="space-y-2">
              {apropriacoesFinanceiras.filter((item) => item.manutencao_id === documentosManutencaoEditando.id).map((item) => {
                const documento = documentos.find((doc) => doc.id === item.documento_id);
                return <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border bg-background p-3"><div><p className="text-sm font-medium">{item.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p><p className="text-xs text-muted-foreground">{documento ? `${documento.tipo === "NOTA_FISCAL" ? "NF" : documento.tipo} ${documento.numero}` : item.documento_id}</p></div><Button variant="ghost" size="icon" title="Remover apropriação" disabled={salvando} onClick={() => void removerApropriacaoFinanceira(item.id)}><Trash2 className="h-4 w-4" /></Button></div>;
              })}
              {apropriacoesFinanceiras.filter((item) => item.manutencao_id === documentosManutencaoEditando.id).length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nenhum custo apropriado nesta ocorrência.</p>}
            </div>
          </section>}
        </div>}
        <DialogFooter><Button variant="outline" onClick={() => { setDialogDocumentosManutencao(false); setDocumentosManutencaoEditando(null); }} disabled={salvando}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={dialogManutencaoRetroativa} onOpenChange={(open) => { if (!open) setDialogManutencaoRetroativa(false); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-none max-h-[92vh] overflow-y-auto sm:w-[calc(100vw-2rem)] sm:max-w-3xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Wrench className="h-5 w-5 text-orange-600" />Registrar ocorrência retroativa</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">Use esta opção para registrar ciclos antigos que ocorreram antes da adoção do detalhamento. O vínculo com movimentações continua opcional.</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Registro físico *</Label><Combobox opcoes={estoqueSelecionado.filter((stock) => stock.ativo !== false).map((stock) => ({ value: stock.id, label: stock.identificacao || stock.patrimonio || stock.serial || stock.id.slice(0, 8), hint: [stock.patrimonio && `Patrimônio: ${stock.patrimonio}`, stock.serial && `Serial: ${stock.serial}`].filter(Boolean).join(" · ") || "Sem identificação" }))} value={manutencaoRetroativaFormulario.estoque_equipamento_id} onChange={(v) => atualizarManutencaoRetroativa("estoque_equipamento_id", v ?? "")} placeholder="Selecione..." vazio="Nenhum registro físico disponível." allowClear={false} /></div>
            <div className="space-y-2"><Label>Quantidade *</Label><Input type="number" min={1} step={1} value={manutencaoRetroativaFormulario.quantidade} onChange={(e) => atualizarManutencaoRetroativa("quantidade", e.target.value)} /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Tipo</Label><Select value={manutencaoRetroativaFormulario.tipo} onValueChange={(v) => atualizarManutencaoRetroativa("tipo", v as ManutencaoEquipamentoTipo)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CORRETIVA">Corretiva</SelectItem><SelectItem value="PREVENTIVA">Preventiva</SelectItem><SelectItem value="INSPECAO">Inspeção</SelectItem><SelectItem value="OUTRA">Outra</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Empresa / oficina</Label><Combobox opcoes={[{ value: "__nenhuma__", label: "Não informada" }, ...empresas.map((empresa) => ({ value: empresa.id, label: empresa.nome }))]} value={manutencaoRetroativaFormulario.empresa_id || "__nenhuma__"} onChange={(v) => atualizarManutencaoRetroativa("empresa_id", !v || v === "__nenhuma__" ? "" : v)} placeholder="Não informada" vazio="Nenhuma empresa encontrada." allowClear={false} /></div>
          </div>
          <div className="space-y-2"><Label>Motivo *</Label><Input value={manutencaoRetroativaFormulario.motivo} onChange={(e) => atualizarManutencaoRetroativa("motivo", e.target.value)} placeholder="Ex.: revisão, defeito, reparo..." /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label>Abertura *</Label><Input type="date" value={manutencaoRetroativaFormulario.data_abertura} onChange={(e) => atualizarManutencaoRetroativa("data_abertura", e.target.value)} /></div>
            <div className="space-y-2"><Label>Envio</Label><Input type="date" value={manutencaoRetroativaFormulario.data_envio} onChange={(e) => atualizarManutencaoRetroativa("data_envio", e.target.value)} /></div>
            <div className="space-y-2"><Label>Retorno</Label><Input type="date" value={manutencaoRetroativaFormulario.data_retorno} onChange={(e) => atualizarManutencaoRetroativa("data_retorno", e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Previsão de retorno</Label><Input type="date" value={manutencaoRetroativaFormulario.data_previsao_retorno} onChange={(e) => atualizarManutencaoRetroativa("data_previsao_retorno", e.target.value)} /></div>
          <div className="space-y-2"><Label>Serviço / descrição técnica</Label><textarea value={manutencaoRetroativaFormulario.descricao_servico} onChange={(e) => atualizarManutencaoRetroativa("descricao_servico", e.target.value)} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-2"><Label>Resultado</Label><textarea value={manutencaoRetroativaFormulario.resultado} onChange={(e) => atualizarManutencaoRetroativa("resultado", e.target.value)} rows={2} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-2"><Label>Observações</Label><textarea value={manutencaoRetroativaFormulario.observacoes} onChange={(e) => atualizarManutencaoRetroativa("observacoes", e.target.value)} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setDialogManutencaoRetroativa(false)} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvarManutencaoRetroativa()} disabled={salvando}>{salvando ? "Registrando..." : "Registrar ocorrência"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={dialogNovaCategoria} onOpenChange={setDialogNovaCategoria}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Nova categoria de equipamento</DialogTitle></DialogHeader><div className="space-y-2 py-2"><Label>Nome da categoria</Label><Input value={novaCategoria} onChange={(e) => setNovaCategoria(e.target.value)} autoFocus onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void criarCategoria(); } }} /></div><DialogFooter><Button variant="outline" onClick={() => setDialogNovaCategoria(false)}>Cancelar</Button><Button onClick={() => void criarCategoria()} disabled={salvando}>{salvando ? "Criando..." : "Criar categoria"}</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={dialogAberto} onOpenChange={setDialogAberto}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editando ? "Editar equipamento" : "Novo equipamento"}</DialogTitle></DialogHeader><div className="grid gap-4 py-2"><div className="space-y-2"><Label>Nome *</Label><Input value={formulario.nome} onChange={(e) => atualizarCampo("nome", e.target.value)} /></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Categoria *</Label><Combobox opcoes={[...categorias.map((c) => ({ value: c.id, label: c.nome })), { value: "__nova__", label: "+ Nova categoria" }]} value={formulario.categoria_id} onChange={(v) => { if (v === "__nova__") { setNovaCategoria(""); setDialogNovaCategoria(true); } else if (v) atualizarCampo("categoria_id", v); }} placeholder="Selecione a categoria" vazio="Nenhuma categoria cadastrada" allowClear={false} /></div><div className="space-y-2"><Label>Tipo de controle *</Label><Select value={formulario.tipo_controle} onValueChange={(v) => atualizarCampo("tipo_controle", v as EquipamentoTipoControle)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="INDIVIDUAL">Individual</SelectItem><SelectItem value="QUANTITATIVO">Quantitativo</SelectItem></SelectContent></Select></div></div><div className="space-y-2"><Label>Situação do cadastro</Label><Select value={formulario.situacao} onValueChange={(v) => atualizarCampo("situacao", v as Formulario["situacao"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ATIVO">Operacional</SelectItem><SelectItem value="PLANEJADO">Planejado (somente simulação)</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Para registrar entrada física, altere para Operacional.</p></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Marca</Label><Input list="marcas-equipamentos" value={formulario.marca} onChange={(e) => atualizarCampo("marca", e.target.value)} placeholder="Digite ou selecione uma marca" /><datalist id="marcas-equipamentos">{marcasCadastradas.map((marca) => <option key={marca} value={marca} />)}</datalist><p className="text-xs text-muted-foreground">Sugestões baseadas nas marcas já cadastradas.</p></div><div className="space-y-2"><Label>Modelo</Label><Input value={formulario.modelo} onChange={(e) => atualizarCampo("modelo", e.target.value)} /></div></div><div className="space-y-2"><Label>Descrição</Label><textarea value={formulario.descricao} onChange={(e) => atualizarCampo("descricao", e.target.value)} rows={4} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring" /></div>{financeiroEquipamentosAtivo && <div className="rounded-xl border bg-muted/20 p-4"><div className="mb-3"><p className="text-sm font-semibold">Parâmetros financeiros padrão</p><p className="mt-1 text-xs text-muted-foreground">Servem como referência para as unidades deste cadastro. Podem ser sobrescritos no estoque físico.</p></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div className="space-y-2"><Label>Valor de referência</Label><Input type="number" min="0" step="0.01" value={formulario.valor_referencia} onChange={(e) => atualizarCampo("valor_referencia", e.target.value)} placeholder="0,00" /><p className="text-xs text-muted-foreground">Base para investimento e depreciação projetada.</p></div><div className="space-y-2"><Label>Vida útil (meses)</Label><Input type="number" min="1" step="1" value={formulario.vida_util_meses} onChange={(e) => atualizarCampo("vida_util_meses", e.target.value)} placeholder="Ex.: 60" /><p className="text-xs text-muted-foreground">Usada na depreciação linear.</p></div><div className="space-y-2"><Label>Custo recorrente</Label><Input type="number" min="0" step="0.01" value={formulario.custo_recorrente} onChange={(e) => atualizarCampo("custo_recorrente", e.target.value)} placeholder="0,00" /></div><div className="space-y-2"><Label>Periodicidade</Label><Select value={formulario.periodicidade_custo || "__nenhuma__"} onValueChange={(v) => atualizarCampo("periodicidade_custo", v === "__nenhuma__" ? "" : v as Formulario["periodicidade_custo"])}><SelectTrigger><SelectValue placeholder="Sem periodicidade" /></SelectTrigger><SelectContent><SelectItem value="__nenhuma__">Sem periodicidade</SelectItem><SelectItem value="HORA">Por hora</SelectItem><SelectItem value="DIA">Por dia</SelectItem><SelectItem value="SEMANA">Por semana</SelectItem><SelectItem value="MES">Por mês</SelectItem><SelectItem value="ANO">Por ano</SelectItem></SelectContent></Select></div></div></div>}</div><DialogFooter><Button variant="outline" onClick={() => setDialogAberto(false)}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar equipamento"}</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={dialogEstoque} onOpenChange={setDialogEstoque}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Adicionar equipamento ao estoque</DialogTitle></DialogHeader><div className="grid gap-4 py-2"><div className="space-y-2"><Label>Equipamento *</Label><Combobox opcoes={equipamentos.filter((e) => e.ativo !== false && e.situacao !== "PLANEJADO").map((e) => ({ value: e.id, label: e.nome, hint: e.modelo || undefined })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }))} value={estoqueFormulario.equipamento_id} onChange={(v) => v && atualizarEstoque("equipamento_id", v)} placeholder="Selecione o equipamento" vazio="Nenhum equipamento disponível" allowClear={false} /></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Empresa proprietária *</Label><Combobox opcoes={empresas.map((e) => ({ value: e.id, label: e.nome, hint: e.tipo || undefined })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }))} value={estoqueFormulario.empresa_id} onChange={(v) => atualizarEstoque("empresa_id", v ?? "")} placeholder="Selecione a empresa" vazio="Nenhuma empresa disponível" allowClear={false} /></div><div className="space-y-2"><Label>Vínculo *</Label><Select value={estoqueFormulario.vinculo} onValueChange={(v) => atualizarEstoque("vinculo", v as EquipamentoVinculo)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PROPRIO">Próprio</SelectItem><SelectItem value="ALUGADO">Alugado</SelectItem><SelectItem value="EMPRESTIMO">Empréstimo</SelectItem></SelectContent></Select></div></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Quantidade *</Label><Input type="number" min={1} step={1} disabled={equipamentos.find((e) => e.id === estoqueFormulario.equipamento_id)?.tipo_controle === "INDIVIDUAL"} value={estoqueFormulario.quantidade} onChange={(e) => atualizarEstoque("quantidade", e.target.value)} /></div><div className="space-y-2"><Label>Equipe proprietária</Label><Combobox opcoes={[{ value: "__projeto__", label: "Projeto inteiro" }, ...equipes.map((e) => ({ value: e.id, label: e.nome }))].sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }))} value={estoqueFormulario.equipe_id || "__projeto__"} onChange={(v) => atualizarEstoque("equipe_id", !v || v === "__projeto__" ? "" : v)} placeholder="Projeto inteiro" vazio="Nenhuma equipe disponível" /></div></div><div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2"><Label>Patrimônio</Label><Input value={estoqueFormulario.patrimonio} onChange={(e) => atualizarEstoque("patrimonio", e.target.value)} /></div><div className="space-y-2"><Label>Identificação</Label><Input value={estoqueFormulario.identificacao} onChange={(e) => atualizarEstoque("identificacao", e.target.value)} /></div><div className="space-y-2"><Label>Serial</Label><Input value={estoqueFormulario.serial} onChange={(e) => atualizarEstoque("serial", e.target.value)} /></div></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Data de entrada *</Label><Input type="date" value={estoqueFormulario.data_entrada} onChange={(e) => atualizarEstoque("data_entrada", e.target.value)} /></div><div className="space-y-2"><Label>Documento de referência</Label><Input value={estoqueFormulario.referencia_documento} onChange={(e) => atualizarEstoque("referencia_documento", e.target.value)} /></div></div>{financeiroEquipamentosAtivo && <div className="rounded-xl border bg-muted/20 p-4"><div className="mb-3"><p className="text-sm font-semibold">Parâmetros financeiros da unidade/lote</p><p className="mt-1 text-xs text-muted-foreground">Preencha apenas quando o valor ou custo desta unidade for diferente do padrão do cadastro.</p></div><div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2"><Label>Valor unitário</Label><Input type="number" min="0" step="0.01" value={estoqueFormulario.valor_unitario} onChange={(e) => atualizarEstoque("valor_unitario", e.target.value)} placeholder="Usar padrão" /></div><div className="space-y-2"><Label>Custo recorrente unitário</Label><Input type="number" min="0" step="0.01" value={estoqueFormulario.custo_recorrente_unitario} onChange={(e) => atualizarEstoque("custo_recorrente_unitario", e.target.value)} placeholder="Usar padrão" /></div><div className="space-y-2"><Label>Periodicidade</Label><Select value={estoqueFormulario.periodicidade_custo || "__nenhuma__"} onValueChange={(v) => atualizarEstoque("periodicidade_custo", v === "__nenhuma__" ? "" : v as EstoqueFormulario["periodicidade_custo"])}><SelectTrigger><SelectValue placeholder="Usar padrão" /></SelectTrigger><SelectContent><SelectItem value="__nenhuma__">Usar padrão</SelectItem><SelectItem value="HORA">Por hora</SelectItem><SelectItem value="DIA">Por dia</SelectItem><SelectItem value="SEMANA">Por semana</SelectItem><SelectItem value="MES">Por mês</SelectItem><SelectItem value="ANO">Por ano</SelectItem></SelectContent></Select></div></div></div>}<div className="space-y-2"><Label>Observações</Label><textarea value={estoqueFormulario.observacoes} onChange={(e) => atualizarEstoque("observacoes", e.target.value)} rows={4} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring" /></div></div><DialogFooter><Button variant="outline" onClick={() => setDialogEstoque(false)}>Cancelar</Button><Button onClick={() => void salvarEstoque()} disabled={salvando}>{salvando ? "Registrando entrada..." : "Registrar entrada"}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={Boolean(estoqueEditando)} onOpenChange={(open) => !open && setEstoqueEditando(null)}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Corrigir registro físico</DialogTitle></DialogHeader>{estoqueEditando && <div className="space-y-4 py-2"><div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-sm"><p className="font-semibold">{equipamentoDetalhe?.nome ?? "Equipamento"}</p><p className="mt-1 text-muted-foreground">Apenas informações cadastrais serão alteradas. O saldo e o histórico operacional permanecerão intactos.</p></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Identificação</Label><Input value={estoqueEdicaoFormulario.identificacao ?? ""} onChange={(e) => setEstoqueEdicaoFormulario((atual) => ({ ...atual, identificacao: e.target.value }))} /></div><div className="space-y-2"><Label>Patrimônio</Label><Input value={estoqueEdicaoFormulario.patrimonio ?? ""} onChange={(e) => setEstoqueEdicaoFormulario((atual) => ({ ...atual, patrimonio: e.target.value }))} /></div><div className="space-y-2"><Label>Serial</Label><Input value={estoqueEdicaoFormulario.serial ?? ""} onChange={(e) => setEstoqueEdicaoFormulario((atual) => ({ ...atual, serial: e.target.value }))} /></div><div className="space-y-2"><Label>Documento de referência</Label><Input value={estoqueEdicaoFormulario.referencia_documento ?? ""} onChange={(e) => setEstoqueEdicaoFormulario((atual) => ({ ...atual, referencia_documento: e.target.value }))} /></div></div><div className="space-y-2"><Label>Observações</Label><textarea value={estoqueEdicaoFormulario.observacoes ?? ""} onChange={(e) => setEstoqueEdicaoFormulario((atual) => ({ ...atual, observacoes: e.target.value }))} rows={4} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring" /></div></div>}<DialogFooter><Button variant="outline" onClick={() => setEstoqueEditando(null)} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvarEdicaoEstoque()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar correção"}</Button></DialogFooter></DialogContent></Dialog>
  </>;
}

