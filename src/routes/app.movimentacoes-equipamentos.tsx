import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowRightLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ArrowUpFromLine,
  Building2,
  Eye,
  Download,
  FileSpreadsheet,
  Printer,
  PackageCheck,
  PackageOpen,
  PackageX,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  UserRound,
  Warehouse,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/common/Combobox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useProjetoAtivoId } from "@/hooks/useAppData";
import { getDB } from "@/db/db";
import { estoqueEquipamentosRepo } from "@/services/equipamentos/estoque-repo";
import { movimentacoesEquipamentosRepo } from "@/services/equipamentos/movimentacoes-repo";
import { substituicoesEquipamentosRepo } from "@/services/equipamentos/substituicoes-repo";
import {
  obterRequisitosValidacaoTransacao,
  type RascunhoMovimentacaoValidavel,
  type RequisitoValidacaoTransacao,
} from "@/services/equipamentos/validacao-transacoes";
import { ValidarTransacaoDialog } from "@/components/equipamentos/ValidarTransacaoDialog";
import type {
  Empresa,
  Equipe,
  Equipamento,
  EstoqueEquipamento,
  Funcionario,
  MovimentacaoEquipamento,
  MovimentacaoEquipamentoParte,
  MovimentacaoEquipamentoTipo,
  SubstituicaoEquipamento,
  ValidacaoTransacaoEntrada,
} from "@/types";

export const Route = createFileRoute("/app/movimentacoes-equipamentos")({
  ssr: false,
  component: MovimentacoesEquipamentosPage,
});

type EstoqueEquipamentoUI = EstoqueEquipamento & { ativo?: boolean };

type EstadoUI = {
  almoxarifado: number;
  manutencao: number;
  empresa: number;
  funcionarios: Map<string, number>;
  emUso: number;
  devolvido: number;
  baixado: number;
  saldo: number;
};

type Formulario = {
  tipo: MovimentacaoEquipamentoTipo;
  equipamentoId: string;
  estoqueEquipamentoId: string;
  origemId: string;
  destinoId: string;
  origemParte: MovimentacaoEquipamentoParte | "";
  quantidade: string;
  empresaId: string;
  vinculo: "PROPRIO" | "ALUGADO" | "EMPRESTIMO";
  equipeId: string;
  patrimonio: string;
  identificacao: string;
  serial: string;
  motivoBaixa: string;
  data: string;
  referenciaDocumento: string;
  observacoes: string;
};

type FormularioSubstituicao = {
  estoqueOrigemId: string;
  equipamentoSubstitutoId: string;
  quantidade: string;
  patrimonio: string;
  identificacao: string;
  serial: string;
  data: string;
  referenciaDocumento: string;
  motivo: string;
  observacoes: string;
};

type DadosMovimentacaoRota = Omit<
  MovimentacaoEquipamento,
  "id" | "criado_em" | "atualizado_em" | "validacoes"
> & { validacao?: ValidacaoTransacaoEntrada[] };

const hoje = () => new Date().toISOString().slice(0, 10);
const ITENS_POR_PAGINA_MOVIMENTACOES = 50;

const formularioInicial: Formulario = {
  tipo: "ENTRADA",
  equipamentoId: "",
  estoqueEquipamentoId: "",
  origemId: "",
  destinoId: "",
  origemParte: "",
  quantidade: "1",
  empresaId: "",
  vinculo: "PROPRIO",
  equipeId: "",
  patrimonio: "",
  identificacao: "",
  serial: "",
  motivoBaixa: "",
  data: hoje(),
  referenciaDocumento: "",
  observacoes: "",
};

const tipoLabels: Record<MovimentacaoEquipamentoTipo, string> = {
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
  RETIRADA_MANUTENCAO: "Enviar para manutenção (histórico)",
};

const tiposMovimentacaoVisiveis: MovimentacaoEquipamentoTipo[] = [
  "ENTRADA",
  "SAIDA",
  "DEVOLUCAO",
  "TRANSFERENCIA",
  "SINALIZAR_MANUTENCAO",
  "ENVIO",
  "RETORNO_MANUTENCAO",
  "DEVOLUCAO_FORNECEDOR",
  "BAIXA",
  "REENTRADA",
];

const parteLabels: Record<MovimentacaoEquipamentoParte, string> = {
  EMPRESA: "Empresa",
  EQUIPE: "Equipe",
  FUNCIONARIO: "Funcionário",
};

type MovimentoVisual = {
  icon: LucideIcon;
  badgeClass: string;
  iconClass: string;
  rowClass: string;
};

const movimentoVisual: Record<MovimentacaoEquipamentoTipo, MovimentoVisual> = {
  ENTRADA: {
    icon: PackageCheck,
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    iconClass: "bg-emerald-100 text-emerald-700",
    rowClass: "hover:bg-emerald-50/40",
  },
  SAIDA: {
    icon: ArrowUpFromLine,
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
    iconClass: "bg-blue-100 text-blue-700",
    rowClass: "hover:bg-blue-50/40",
  },
  DEVOLUCAO: {
    icon: ArrowDownToLine,
    badgeClass: "border-cyan-200 bg-cyan-50 text-cyan-700",
    iconClass: "bg-cyan-100 text-cyan-700",
    rowClass: "hover:bg-cyan-50/40",
  },
  TRANSFERENCIA: {
    icon: ArrowRightLeft,
    badgeClass: "border-violet-200 bg-violet-50 text-violet-700",
    iconClass: "bg-violet-100 text-violet-700",
    rowClass: "hover:bg-violet-50/40",
  },
  SINALIZAR_MANUTENCAO: {
    icon: Wrench,
    badgeClass: "border-amber-200 bg-amber-50 text-amber-700",
    iconClass: "bg-amber-100 text-amber-700",
    rowClass: "hover:bg-amber-50/40",
  },
  ENVIO: {
    icon: Truck,
    badgeClass: "border-orange-200 bg-orange-50 text-orange-700",
    iconClass: "bg-orange-100 text-orange-700",
    rowClass: "hover:bg-orange-50/40",
  },
  RETORNO_MANUTENCAO: {
    icon: RotateCcw,
    badgeClass: "border-teal-200 bg-teal-50 text-teal-700",
    iconClass: "bg-teal-100 text-teal-700",
    rowClass: "hover:bg-teal-50/40",
  },
  DEVOLUCAO_FORNECEDOR: {
    icon: PackageX,
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    iconClass: "bg-rose-100 text-rose-700",
    rowClass: "hover:bg-rose-50/40",
  },
  BAIXA: {
    icon: Trash2,
    badgeClass: "border-red-200 bg-red-50 text-red-700",
    iconClass: "bg-red-100 text-red-700",
    rowClass: "hover:bg-red-50/40",
  },
  REENTRADA: {
    icon: PackageOpen,
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
    iconClass: "bg-indigo-100 text-indigo-700",
    rowClass: "hover:bg-indigo-50/40",
  },
  MANUTENCAO: {
    icon: Wrench,
    badgeClass: "border-amber-200 bg-amber-50 text-amber-700",
    iconClass: "bg-amber-100 text-amber-700",
    rowClass: "hover:bg-amber-50/40",
  },
  RETIRADA_MANUTENCAO: {
    icon: Truck,
    badgeClass: "border-orange-200 bg-orange-50 text-orange-700",
    iconClass: "bg-orange-100 text-orange-700",
    rowClass: "hover:bg-orange-50/40",
  },
};

function iconeParte(tipo: MovimentacaoEquipamentoParte): LucideIcon {
  if (tipo === "EMPRESA") return Building2;
  if (tipo === "FUNCIONARIO") return UserRound;
  return Warehouse;
}

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function nomePessoa(funcionario?: Funcionario) {
  if (!funcionario) return "Funcionário não encontrado";
  return funcionario.matricula
    ? `${funcionario.nome} — ${funcionario.matricula}`
    : funcionario.nome;
}

function nomeParte(
  tipo: MovimentacaoEquipamentoParte,
  id: string,
  empresas: Map<string, Empresa>,
  equipes: Map<string, Equipe>,
  funcionarios: Map<string, Funcionario>,
) {
  if (tipo === "EMPRESA") return empresas.get(id)?.nome ?? "Empresa não encontrada";
  if (tipo === "EQUIPE") return equipes.get(id)?.nome ?? "Equipe não encontrada";
  return nomePessoa(funcionarios.get(id));
}

function detalhesRegistroFisico(
  stock: EstoqueEquipamento,
  equipamento: Equipamento | undefined,
  empresaPorId: Map<string, Empresa>,
  equipePorId: Map<string, Equipe>,
): string {
  const vinculo =
    stock.vinculo === "PROPRIO"
      ? "Próprio"
      : stock.vinculo === "ALUGADO"
        ? "Alugado"
        : "Empréstimo";
  const equipe = equipePorId.get(stock.equipe_id ?? "")?.nome ?? "Projeto inteiro";
  const proprietario = empresaPorId.get(stock.empresa_id)?.nome ?? "Não informado";
  const identificadores =
    equipamento?.tipo_controle === "INDIVIDUAL"
      ? [
          `Patrimônio: ${stock.patrimonio || "—"}`,
          `Identificação: ${stock.identificacao || "—"}`,
          `Serial: ${stock.serial || "—"}`,
        ].join(" · ")
      : stock.identificacao || stock.patrimonio || stock.serial
        ? `Identificação: ${stock.identificacao || stock.patrimonio || stock.serial}`
        : "Sem identificação individual";
  const caracteristicas = [
    `Marca: ${equipamento?.marca || "não informada"}`,
    `Modelo: ${equipamento?.modelo || "não informado"}`,
    `Descrição: ${equipamento?.descricao || "não informada"}`,
  ].join(" · ");

  return `${caracteristicas} · Equipe proprietária: ${equipe} · Proprietário: ${proprietario} · Vínculo: ${vinculo} · ${identificadores}`;
}

type FiltroOpcao = {
  value: string;
  label: string;
};

function MultiSelectFiltro({
  label,
  placeholder,
  options,
  selected,
  onChange,
}: {
  label: string;
  placeholder: string;
  options: FiltroOpcao[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const todosSelecionados = options.length > 0 && selected.length === options.length;

  const alternar = (value: string) => {
    onChange(
      selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value],
    );
  };

  const selecionarTodos = () => {
    onChange(options.map((option) => option.value));
  };

  const limpar = () => onChange([]);

  const resumo =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? (options.find((option) => option.value === selected[0])?.label ?? "1 selecionado")
        : `${selected.length} selecionados`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 min-w-[150px] justify-between gap-2"
        >
          <span className="truncate">
            {label}: {resumo}
          </span>
          {selected.length > 0 ? (
            <Badge variant="secondary" className="shrink-0 px-1.5">
              {selected.length}
            </Badge>
          ) : (
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[280px] p-2">
        <div className="flex items-center justify-between border-b px-2 pb-2">
          <div>
            <p className="text-sm font-semibold">{label}</p>
            <p className="text-xs text-muted-foreground">Selecione uma ou mais opções.</p>
          </div>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={selecionarTodos}
              disabled={todosSelecionados}
            >
              Todos
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={limpar}
              disabled={selected.length === 0}
            >
              Limpar
            </Button>
          </div>
        </div>

        <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              Nenhuma opção disponível.
            </p>
          ) : (
            options.map((option) => {
              const checked = selected.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => alternar(option.value)}
                >
                  <span
                    className={`flex size-4 shrink-0 items-center justify-center rounded-sm border ${
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input bg-background"
                    }`}
                  >
                    {checked && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MovimentacoesEquipamentosPage() {
  const [projetoId] = useProjetoAtivoId();
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoEquipamento[]>([]);
  const [substituicoes, setSubstituicoes] = useState<SubstituicaoEquipamento[]>([]);
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([]);
  const [estoques, setEstoques] = useState<EstoqueEquipamentoUI[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroTipos, setFiltroTipos] = useState<MovimentacaoEquipamentoTipo[]>([]);
  const [filtroOrigens, setFiltroOrigens] = useState<string[]>([]);
  const [filtroDestinos, setFiltroDestinos] = useState<string[]>([]);
  const [paginaMovimentacoes, setPaginaMovimentacoes] = useState(0);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [substituicaoAberta, setSubstituicaoAberta] = useState(false);
  const salvandoSubstituicaoRef = useRef(false);
  const [detalhe, setDetalhe] = useState<MovimentacaoEquipamento | null>(null);
  const [detalheSubstituicao, setDetalheSubstituicao] = useState<SubstituicaoEquipamento | null>(
    null,
  );
  const [formulario, setFormulario] = useState<Formulario>(formularioInicial);
  const salvandoRef = useRef(false);
  const [salvando, setSalvando] = useState(false);
  const [dialogValidacao, setDialogValidacao] = useState(false);
  const [movimentoPendente, setMovimentoPendente] = useState<DadosMovimentacaoRota | null>(null);
  const [requisitosValidacao, setRequisitosValidacao] = useState<RequisitoValidacaoTransacao[]>([]);
  const [salvandoSubstituicao, setSalvandoSubstituicao] = useState(false);
  const [formularioSubstituicao, setFormularioSubstituicao] = useState<FormularioSubstituicao>({
    estoqueOrigemId: "",
    equipamentoSubstitutoId: "",
    quantidade: "1",
    patrimonio: "",
    identificacao: "",
    serial: "",
    data: hoje(),
    referenciaDocumento: "",
    motivo: "",
    observacoes: "",
  });
  const observacoesRef = useRef<HTMLTextAreaElement>(null);
  const motivoBaixaRef = useRef<HTMLTextAreaElement>(null);
  const historicoSubstituicoesRef = useRef<HTMLDivElement>(null);

  async function carregar() {
    if (!projetoId) return;
    const db = getDB();
    const [movs, eqs, stocks, emps, teams, funcs] = await Promise.all([
      movimentacoesEquipamentosRepo.listar(projetoId),
      db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.empresas
        .where("projeto_id")
        .equals(projetoId)
        .and((x) => x.ativo)
        .toArray(),
      db.equipes
        .where("projeto_id")
        .equals(projetoId)
        .and((x) => x.ativo)
        .toArray(),
      db.funcionarios
        .where("projeto_id")
        .equals(projetoId)
        .and((x) => x.status === "ATIVO")
        .toArray(),
    ]);

    setMovimentacoes(
      [...movs].sort((a, b) => `${b.criado_em}|${b.id}`.localeCompare(`${a.criado_em}|${a.id}`)),
    );
    setEquipamentos(eqs);
    setEstoques(
      stocks.map((stock) => (stock.ativo === undefined ? { ...stock, ativo: true } : stock)),
    );
    setEmpresas(emps);
    setEquipes(teams);
    setFuncionarios(funcs);
  }

  async function carregarSubstituicoes() {
    if (!projetoId) return;
    setSubstituicoes(await substituicoesEquipamentosRepo.listar(projetoId));
  }

  useEffect(() => {
    void carregar();
    void carregarSubstituicoes();
    // `carregar` is recreated on render, while its only relevant input here
    // is the active project. The callback is also used by the save flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetoId]);

  const equipamentoPorId = useMemo(
    () => new Map(equipamentos.map((item) => [item.id, item])),
    [equipamentos],
  );
  const equipamentosAtivos = useMemo(
    () => equipamentos.filter((item) => item.ativo !== false),
    [equipamentos],
  );
  const estoquePorId = useMemo(() => new Map(estoques.map((item) => [item.id, item])), [estoques]);
  const empresaPorId = useMemo(() => new Map(empresas.map((item) => [item.id, item])), [empresas]);
  const equipePorId = useMemo(() => new Map(equipes.map((item) => [item.id, item])), [equipes]);
  const funcionarioPorId = useMemo(
    () => new Map(funcionarios.map((item) => [item.id, item])),
    [funcionarios],
  );
  const movimentacoesOrdenadasPorEstoque = useMemo(() => {
    const porEstoque = new Map<string, MovimentacaoEquipamento[]>();
    for (const mov of movimentacoes) {
      const lista = porEstoque.get(mov.estoque_equipamento_id) ?? [];
      lista.push(mov);
      porEstoque.set(mov.estoque_equipamento_id, lista);
    }
    for (const lista of porEstoque.values()) {
      lista.sort((a, b) =>
        `${a.criado_em}|${a.id}`.localeCompare(`${b.criado_em}|${b.id}`),
      );
    }
    return porEstoque;
  }, [movimentacoes]);

  const equipesOperacionais = useMemo(() => {
    const almoxarifado = equipes.find((item) => normalizar(item.nome) === "almoxarifado");
    const manutencao = equipes.find((item) => normalizar(item.nome) === "manutencao");
    return { almoxarifado, manutencao };
  }, [equipes]);

  // Estado operacional é reconstruído a partir do histórico. Esta projeção
  // precisa seguir as mesmas regras do repositório para que os seletores
  // nunca ofereçam uma quantidade diferente daquela que será validada ao salvar.
  const estados = useMemo(() => {
    const resultado = new Map<string, EstadoUI>();

    for (const stock of estoques) {
      resultado.set(stock.id, {
        almoxarifado: stock.quantidade,
        manutencao: 0,
        empresa: 0,
        funcionarios: new Map(),
        emUso: 0,
        devolvido: 0,
        baixado: 0,
        saldo: stock.quantidade,
      });
    }

    const pendenciasPorEstoque = new Map<
      string,
      Array<{ tipo: "DEVOLUCAO_FORNECEDOR" | "BAIXA"; restante: number }>
    >();
    const ordenadas = [...movimentacoesOrdenadasPorEstoque.values()].flat();

    for (const mov of ordenadas) {
      const estado = resultado.get(mov.estoque_equipamento_id);
      if (!estado) continue;

      const adicionarFuncionario = (id: string, quantidade: number) => {
        estado.funcionarios.set(id, (estado.funcionarios.get(id) ?? 0) + quantidade);
      };

      const removerFuncionario = (id: string, quantidade: number) => {
        const atual = estado.funcionarios.get(id) ?? 0;
        const novo = atual - quantidade;
        if (novo <= 0) estado.funcionarios.delete(id);
        else estado.funcionarios.set(id, novo);
      };

      const pendencias = pendenciasPorEstoque.get(mov.estoque_equipamento_id) ?? [];
      pendenciasPorEstoque.set(mov.estoque_equipamento_id, pendencias);

      switch (mov.tipo) {
        case "ENTRADA":
          break;

        case "SAIDA":
          estado.almoxarifado -= mov.quantidade;
          adicionarFuncionario(mov.destino_id, mov.quantidade);
          break;

        case "DEVOLUCAO":
          removerFuncionario(mov.origem_id, mov.quantidade);
          estado.almoxarifado += mov.quantidade;
          break;

        case "TRANSFERENCIA":
          removerFuncionario(mov.origem_id, mov.quantidade);
          adicionarFuncionario(mov.destino_id, mov.quantidade);
          break;

        case "SINALIZAR_MANUTENCAO":
          if (mov.tipo_origem === "EQUIPE") {
            estado.almoxarifado -= mov.quantidade;
          } else if (mov.tipo_origem === "FUNCIONARIO") {
            removerFuncionario(mov.origem_id, mov.quantidade);
          }
          estado.manutencao += mov.quantidade;
          break;

        case "MANUTENCAO":
          if (mov.tipo_origem === "EQUIPE") {
            estado.almoxarifado -= mov.quantidade;
            estado.manutencao += mov.quantidade;
          } else if (mov.tipo_origem === "FUNCIONARIO") {
            removerFuncionario(mov.origem_id, mov.quantidade);
            estado.manutencao += mov.quantidade;
          }
          break;

        case "ENVIO":
          if (mov.tipo_origem === "EQUIPE") {
            if (mov.origem_id === equipesOperacionais.almoxarifado?.id) {
              estado.almoxarifado -= mov.quantidade;
              estado.manutencao += mov.quantidade;
            }
            // Se já estava em Manutenção, o envio externo não reduz a
            // quantidade contabilizada no domínio Manutenção.
          } else if (mov.tipo_origem === "FUNCIONARIO") {
            // Compatibilidade com históricos antigos.
            removerFuncionario(mov.origem_id, mov.quantidade);
            estado.manutencao += mov.quantidade;
          }
          if (mov.tipo_destino === "EMPRESA") {
            estado.empresa += mov.quantidade;
          }
          break;

        case "RETIRADA_MANUTENCAO":
          if (mov.origem_id === equipesOperacionais.manutencao?.id) {
            estado.empresa += mov.quantidade;
          } else if (mov.origem_id === equipesOperacionais.almoxarifado?.id) {
            estado.almoxarifado -= mov.quantidade;
            estado.manutencao += mov.quantidade;
            estado.empresa += mov.quantidade;
          }
          break;

        case "RETORNO_MANUTENCAO":
          if (mov.tipo_origem === "EQUIPE") {
            estado.manutencao -= mov.quantidade;
          } else {
            estado.empresa -= mov.quantidade;
            estado.manutencao -= mov.quantidade;
          }
          estado.almoxarifado += mov.quantidade;
          break;

        case "BAIXA":
          if (
            mov.tipo_origem === "EQUIPE" &&
            mov.origem_id === equipesOperacionais.manutencao?.id
          ) {
            estado.manutencao -= mov.quantidade;
          } else {
            estado.almoxarifado -= mov.quantidade;
          }
          estado.baixado += mov.quantidade;
          pendencias.push({
            tipo: "BAIXA",
            restante: mov.quantidade,
          });
          break;

        case "DEVOLUCAO_FORNECEDOR":
          if (mov.origem_id === equipesOperacionais.manutencao?.id) {
            estado.manutencao -= mov.quantidade;
          } else {
            estado.almoxarifado -= mov.quantidade;
          }
          estado.devolvido += mov.quantidade;
          pendencias.push({
            tipo: "DEVOLUCAO_FORNECEDOR",
            restante: mov.quantidade,
          });
          break;

        case "REENTRADA": {
          let restante = mov.quantidade;

          while (restante > 0 && pendencias.length > 0) {
            const pendencia = pendencias.at(-1);
            if (!pendencia) break;

            const aplicada = Math.min(restante, pendencia.restante);
            pendencia.restante -= aplicada;
            restante -= aplicada;

            if (pendencia.tipo === "BAIXA") {
              estado.baixado -= aplicada;
            } else {
              estado.devolvido -= aplicada;
            }

            if (mov.destino_id === equipesOperacionais.almoxarifado?.id) {
              estado.almoxarifado += aplicada;
            } else if (mov.destino_id === equipesOperacionais.manutencao?.id) {
              estado.manutencao += aplicada;
            }

            if (pendencia.restante <= 0) {
              pendencias.pop();
            }
          }

          break;
        }
      }

      estado.almoxarifado = Math.max(0, estado.almoxarifado);
      estado.manutencao = Math.max(0, estado.manutencao);
      estado.empresa = Math.max(0, estado.empresa);
      estado.baixado = Math.max(0, estado.baixado);
      estado.devolvido = Math.max(0, estado.devolvido);
    }

    for (const [stockId, estado] of resultado) {
      const stock = estoquePorId.get(stockId);
      if (stock) {
        estado.saldo = Math.max(0, stock.quantidade - estado.devolvido - estado.baixado);
      }
      estado.emUso = [...estado.funcionarios.values()].reduce((total, quantidade) => total + quantidade, 0);
    }

    return resultado;
  }, [estoques, estoquePorId, movimentacoesOrdenadasPorEstoque, equipesOperacionais]);

  // Funcionários que possuem alguma apropriação atual em qualquer registro de estoque.
  // Esta estrutura é independente do equipamento selecionado e pode ser reutilizada
  // por qualquer operação que precise começar pelo funcionário.
  const funcionariosComApropriacoes = useMemo(() => {
    const quantidades = new Map<string, number>();

    for (const estado of estados.values()) {
      for (const [funcionarioId, quantidade] of estado.funcionarios) {
        quantidades.set(funcionarioId, (quantidades.get(funcionarioId) ?? 0) + quantidade);
      }
    }

    return funcionarios.filter((funcionario) => (quantidades.get(funcionario.id) ?? 0) > 0);
  }, [funcionarios, estados]);

  // Depois que o funcionário é escolhido, restringimos os registros físicos
  // aos equipamentos que estão efetivamente apropriados para ele.
  const estoquesDoFuncionario = useMemo(() => {
    if (!formulario.origemId) return [];

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;

      const estado = estados.get(stock.id);
      return (estado?.funcionarios.get(formulario.origemId) ?? 0) > 0;
    });
  }, [estoques, estados, equipamentoPorId, formulario.origemId]);

  // Sinalizações pendentes representam equipamentos já bloqueados no domínio Manutenção.
  // O envio externo consome a pendência correspondente; o retorno encerra o ciclo.
  const { sinalizacoesPendentes, pendenciasReentrada } = useMemo(() => {
    const sinalizacoes = new Map<string, number>();
    const reentradas = new Map<
      string,
      { tipo: "DEVOLUCAO_FORNECEDOR" | "BAIXA"; restante: number; origemId: string }
    >();
    for (const [estoqueId, lista] of movimentacoesOrdenadasPorEstoque) {
      let sinalizacaoPendente = 0;
      const pendentes: Array<{
        tipo: "DEVOLUCAO_FORNECEDOR" | "BAIXA";
        restante: number;
        origemId: string;
      }> = [];
      for (const mov of lista) {
        if (mov.tipo === "SINALIZAR_MANUTENCAO" || mov.tipo === "MANUTENCAO") {
          sinalizacaoPendente += mov.quantidade;
        } else if (mov.tipo === "ENVIO" || mov.tipo === "RETIRADA_MANUTENCAO") {
          sinalizacaoPendente = Math.max(0, sinalizacaoPendente - mov.quantidade);
        } else if (mov.tipo === "RETORNO_MANUTENCAO") {
          sinalizacaoPendente = 0;
        }

        if (mov.tipo === "DEVOLUCAO_FORNECEDOR" || mov.tipo === "BAIXA") {
          pendentes.push({ tipo: mov.tipo, restante: mov.quantidade, origemId: mov.destino_id });
        } else if (mov.tipo === "REENTRADA") {
          let restante = mov.quantidade;
          while (restante > 0 && pendentes.length) {
            const pendencia = pendentes.at(-1);
            if (!pendencia) break;
            const aplicada = Math.min(restante, pendencia.restante);
            pendencia.restante -= aplicada;
            restante -= aplicada;
          }
        }
      }

      if (sinalizacaoPendente > 0) sinalizacoes.set(estoqueId, sinalizacaoPendente);
      const ultimaPendencia = pendentes.at(-1);
      if (ultimaPendencia && ultimaPendencia.restante > 0) {
        reentradas.set(estoqueId, ultimaPendencia);
      }
    }

    return { sinalizacoesPendentes: sinalizacoes, pendenciasReentrada: reentradas };
  }, [movimentacoesOrdenadasPorEstoque]);

  // A sinalização começa no Almoxarifado. O funcionário só participa depois,
  // quando recebe o equipamento novamente por uma saída regular.
  const estoquesDaOrigemManutencao = useMemo(() => {
    if (
      formulario.tipo !== "SINALIZAR_MANUTENCAO" ||
      formulario.origemParte !== "EQUIPE" ||
      !formulario.origemId
    ) {
      return [];
    }

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;

      const estado = estados.get(stock.id);
      if (!estado) return false;

      if ((sinalizacoesPendentes.get(stock.id) ?? 0) > 0) {
        return false;
      }

      return (
        formulario.origemId === equipesOperacionais.almoxarifado?.id && estado.almoxarifado > 0
      );
    });
  }, [
    estoques,
    estados,
    equipamentoPorId,
    formulario.tipo,
    formulario.origemParte,
    formulario.origemId,
    equipesOperacionais.almoxarifado?.id,
    sinalizacoesPendentes,
  ]);

  const origensDisponiveisParaEnvio = useMemo(() => {
    if (formulario.tipo !== "ENVIO") return [];
    const origens: Array<{ id: string; label: string }> = [];
    const almoxarifadoId = equipesOperacionais.almoxarifado?.id;
    const manutencaoId = equipesOperacionais.manutencao?.id;
    if (
      almoxarifadoId &&
      estoques.some((stock) => (estados.get(stock.id)?.almoxarifado ?? 0) > 0)
    ) {
      origens.push({ id: almoxarifadoId, label: "Almoxarifado" });
    }
    if (
      manutencaoId &&
      estoques.some(
        (stock) =>
          (estados.get(stock.id)?.manutencao ?? 0) - (estados.get(stock.id)?.empresa ?? 0) > 0,
      )
    ) {
      origens.push({ id: manutencaoId, label: "Manutenção" });
    }
    return origens;
  }, [formulario.tipo, equipesOperacionais, estoques, estados]);

  // Registros físicos disponíveis para envio à manutenção.
  // A operação parte somente do Almoxarifado ou da Manutenção.
  const estoquesDaOrigemEnvio = useMemo(() => {
    if (formulario.tipo !== "ENVIO" || !formulario.origemParte || !formulario.origemId) {
      return [];
    }

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;

      const estado = estados.get(stock.id);
      if (!estado) return false;

      if (formulario.origemParte !== "EQUIPE") return false;
      if (formulario.origemId === equipesOperacionais.almoxarifado?.id)
        return estado.almoxarifado > 0;
      if (formulario.origemId === equipesOperacionais.manutencao?.id) {
        return estado.manutencao - estado.empresa > 0;
      }
      return false;
    });
  }, [
    formulario.tipo,
    formulario.origemParte,
    formulario.origemId,
    equipesOperacionais.almoxarifado?.id,
    equipesOperacionais.manutencao?.id,
    estoques,
    equipamentoPorId,
    estados,
  ]);

  const estoquesParaRetornoManutencao = useMemo(() => {
    if (formulario.tipo !== "RETORNO_MANUTENCAO") return [];

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;
      const estado = estados.get(stock.id);
      if (!estado) return false;
      return estado.manutencao > 0;
    });
  }, [formulario.tipo, estoques, estados, equipamentoPorId]);

  // Equipamentos de terceiros podem ser devolvidos ao fornecedor
  // diretamente da Manutenção, sem passar novamente pelo Almoxarifado.
  // A origem é determinada automaticamente pelo estado atual.
  const estoquesParaDevolucaoFornecedor = useMemo(() => {
    if (formulario.tipo !== "DEVOLUCAO_FORNECEDOR") return [];

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (stock.vinculo === "PROPRIO") return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;

      const estado = estados.get(stock.id);
      if (!estado) return false;

      return estado.almoxarifado > 0 || estado.manutencao > 0;
    });
  }, [formulario.tipo, estoques, estados, equipamentoPorId]);

  const origensDisponiveisParaBaixa = useMemo(() => {
    if (formulario.tipo !== "BAIXA") return [];

    const almoxarifadoId = equipesOperacionais.almoxarifado?.id;
    const manutencaoId = equipesOperacionais.manutencao?.id;
    const origens: Array<{ id: string; label: string }> = [];

    if (
      almoxarifadoId &&
      estoques.some(
        (stock) => stock.vinculo === "PROPRIO" && (estados.get(stock.id)?.almoxarifado ?? 0) > 0,
      )
    ) {
      origens.push({ id: almoxarifadoId, label: "Almoxarifado" });
    }

    if (
      manutencaoId &&
      estoques.some(
        (stock) => stock.vinculo === "PROPRIO" && (estados.get(stock.id)?.manutencao ?? 0) > 0,
      )
    ) {
      origens.push({ id: manutencaoId, label: "Manutenção" });
    }

    return origens;
  }, [
    formulario.tipo,
    equipesOperacionais.almoxarifado?.id,
    equipesOperacionais.manutencao?.id,
    estoques,
    estados,
  ]);

  const estoquesParaBaixa = useMemo(() => {
    if (formulario.tipo !== "BAIXA" || !formulario.origemId) return [];

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (stock.vinculo !== "PROPRIO") return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;
      const estado = estados.get(stock.id);
      if (!estado) return false;

      if (formulario.origemId === equipesOperacionais.almoxarifado?.id) {
        return estado.saldo > 0 && estado.almoxarifado > 0;
      }

      if (formulario.origemId === equipesOperacionais.manutencao?.id) {
        return estado.saldo > 0 && estado.manutencao > 0;
      }

      return false;
    });
  }, [
    formulario.tipo,
    formulario.origemId,
    estoques,
    estados,
    equipamentoPorId,
    equipesOperacionais.almoxarifado?.id,
    equipesOperacionais.manutencao?.id,
  ]);

  const estoquesParaReentrada = useMemo(() => {
    if (formulario.tipo !== "REENTRADA") return [];
    return estoques.filter((stock) => {
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;
      const pendencia = pendenciasReentrada.get(stock.id);
      return !!pendencia && pendencia.restante > 0;
    });
  }, [formulario.tipo, estoques, equipamentoPorId, pendenciasReentrada]);

  const estoquesDisponiveis = useMemo(() => {
    if (formulario.tipo !== "SAIDA") return [];

    return estoques.filter((stock) => {
      if (stock.ativo === false) return false;
      if (equipamentoPorId.get(stock.equipamento_id)?.ativo === false) return false;

      const estado = estados.get(stock.id);
      // Saída somente pode retirar o que está fisicamente no Almoxarifado.
      return (estado?.almoxarifado ?? 0) > 0;
    });
  }, [estoques, estados, equipamentoPorId, formulario.tipo]);

  // Se o tipo de movimentação mudar ou o estado do registro deixar de permitir
  // a operação, não mantemos um registro inválido selecionado no formulário.
  useEffect(() => {
    if (formulario.tipo === "ENTRADA" || !formulario.estoqueEquipamentoId) return;

    const listaPermitida =
      formulario.tipo === "DEVOLUCAO" || formulario.tipo === "TRANSFERENCIA"
        ? estoquesDoFuncionario
        : formulario.tipo === "SINALIZAR_MANUTENCAO"
          ? estoquesDaOrigemManutencao
          : formulario.tipo === "ENVIO"
            ? estoquesDaOrigemEnvio
            : formulario.tipo === "RETORNO_MANUTENCAO"
              ? estoquesParaRetornoManutencao
              : formulario.tipo === "BAIXA"
                ? estoquesParaBaixa
                : formulario.tipo === "REENTRADA"
                  ? estoquesParaReentrada
                  : formulario.tipo === "DEVOLUCAO_FORNECEDOR"
                    ? estoquesParaDevolucaoFornecedor
                    : estoquesDisponiveis;

    const permitido = listaPermitida.some((stock) => stock.id === formulario.estoqueEquipamentoId);

    if (!permitido) {
      setFormulario((atual) => ({
        ...atual,
        estoqueEquipamentoId: "",
        // Na devolução, a seleção do funcionário é o primeiro passo e
        // não deve ser apagada só porque ainda não há equipamento escolhido.
        origemId:
          atual.tipo === "DEVOLUCAO" || atual.tipo === "TRANSFERENCIA" ? atual.origemId : "",
        destinoId: "",
        quantidade: "1",
      }));
    }
  }, [
    formulario.tipo,
    formulario.estoqueEquipamentoId,
    formulario.origemId,
    estoquesDoFuncionario,
    estoquesDaOrigemManutencao,
    estoquesDaOrigemEnvio,
    estoquesParaRetornoManutencao,
    estoquesParaBaixa,
    estoquesParaReentrada,
    estoquesParaDevolucaoFornecedor,
    estoquesDisponiveis,
  ]);

  const estoqueSelecionado = estoquePorId.get(formulario.estoqueEquipamentoId);
  const equipamentoSelecionado =
    formulario.tipo === "ENTRADA"
      ? equipamentoPorId.get(formulario.equipamentoId)
      : estoqueSelecionado
        ? equipamentoPorId.get(estoqueSelecionado.equipamento_id)
        : undefined;
  const estadoSelecionado = estoqueSelecionado ? estados.get(estoqueSelecionado.id) : undefined;

  const estoquePorEquipamento = useMemo(() => {
    const mapa = new Map<string, EstoqueEquipamento[]>();
    for (const stock of estoques) {
      const lista = mapa.get(stock.equipamento_id) ?? [];
      lista.push(stock);
      mapa.set(stock.equipamento_id, lista);
    }
    return mapa;
  }, [estoques]);

  const empresaManutencaoPorEstoque = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const [estoqueId, lista] of movimentacoesOrdenadasPorEstoque) {
      for (const movimentacao of lista) {
        if (
          (movimentacao.tipo === "ENVIO" || movimentacao.tipo === "RETIRADA_MANUTENCAO") &&
          movimentacao.tipo_destino === "EMPRESA"
        ) {
          mapa.set(estoqueId, movimentacao.destino_id);
        }
        if (movimentacao.tipo === "RETORNO_MANUTENCAO" && movimentacao.tipo_origem === "EMPRESA") {
          mapa.delete(estoqueId);
        }
      }
    }

    return mapa;
  }, [movimentacoesOrdenadasPorEstoque]);

  const fluxo = useMemo(() => {
    const tipo = formulario.tipo;
    const almox = equipesOperacionais.almoxarifado;
    const manut = equipesOperacionais.manutencao;

    if (tipo === "ENTRADA") {
      return {
        origemParte: "EMPRESA" as const,
        origemId: formulario.empresaId,
        destinoParte: "EQUIPE" as const,
        destinoId: almox?.id ?? "",
        origemLabel: "Empresa proprietária",
        destinoLabel: "Almoxarifado",
      };
    }
    if (tipo === "SAIDA") {
      return {
        origemParte: "EQUIPE" as const,
        origemId: almox?.id ?? "",
        destinoParte: "FUNCIONARIO" as const,
        destinoId: formulario.destinoId,
        origemLabel: "Almoxarifado",
        destinoLabel: "Funcionário",
      };
    }
    if (tipo === "DEVOLUCAO") {
      return {
        origemParte: "FUNCIONARIO" as const,
        origemId: formulario.origemId,
        destinoParte: "EQUIPE" as const,
        destinoId: almox?.id ?? "",
        origemLabel: "Funcionário",
        destinoLabel: "Almoxarifado",
      };
    }
    if (tipo === "TRANSFERENCIA") {
      return {
        origemParte: "FUNCIONARIO" as const,
        origemId: formulario.origemId,
        destinoParte: "FUNCIONARIO" as const,
        destinoId: formulario.destinoId,
        origemLabel: "Funcionário",
        destinoLabel: "Funcionário",
      };
    }
    if (tipo === "SINALIZAR_MANUTENCAO") {
      return {
        origemParte: "EQUIPE" as const,
        origemId: formulario.origemId,
        destinoParte: "EQUIPE" as const,
        destinoId: manut?.id ?? "",
        origemLabel: formulario.origemId ? "Almoxarifado" : "Origem",
        destinoLabel: "Sinalização de manutenção",
      };
    }
    if (tipo === "ENVIO") {
      return {
        origemParte: formulario.origemParte as "EQUIPE" | "FUNCIONARIO",
        origemId: formulario.origemId,
        destinoParte: "EMPRESA" as const,
        destinoId: formulario.destinoId,
        origemLabel:
          formulario.origemId === manut?.id
            ? "Manutenção"
            : formulario.origemId
              ? "Almoxarifado"
              : "Origem",
        destinoLabel:
          estoqueSelecionado?.vinculo === "PROPRIO"
            ? "Empresa de manutenção"
            : "Empresa do vínculo",
      };
    }
    if (tipo === "RETORNO_MANUTENCAO") {
      const origemEmpresa = (estadoSelecionado?.empresa ?? 0) > 0;
      const empresaId = estoqueSelecionado
        ? (empresaManutencaoPorEstoque.get(estoqueSelecionado.id) ?? "")
        : "";
      return {
        origemParte: origemEmpresa ? ("EMPRESA" as const) : ("EQUIPE" as const),
        origemId: origemEmpresa ? empresaId : (manut?.id ?? ""),
        destinoParte: "EQUIPE" as const,
        destinoId: almox?.id ?? "",
        origemLabel: origemEmpresa ? "Empresa de manutenção" : "Manutenção",
        destinoLabel: "Almoxarifado",
      };
    }
    if (tipo === "REENTRADA") {
      const pendencia = estoqueSelecionado
        ? pendenciasReentrada.get(estoqueSelecionado.id)
        : undefined;
      const destinoId = formulario.destinoId || almox?.id || "";
      const equipeDestino = equipes.find((equipe) => equipe.id === destinoId);
      return {
        origemParte: "EMPRESA" as const,
        origemId: pendencia?.origemId ?? "",
        destinoParte: "EQUIPE" as const,
        destinoId,
        origemLabel: "Empresa",
        destinoLabel: equipeDestino?.nome ?? "Almoxarifado",
      };
    }
    if (tipo === "BAIXA") {
      const origemId = formulario.origemId || almox?.id || "";
      const origemLabel = origemId === manut?.id ? "Manutenção" : "Almoxarifado";
      return {
        origemParte: "EQUIPE" as const,
        origemId,
        destinoParte: "EMPRESA" as const,
        destinoId: estoqueSelecionado?.empresa_id ?? "",
        origemLabel,
        destinoLabel: "Baixa definitiva",
      };
    }
    return {
      origemParte: "EQUIPE" as const,
      origemId: formulario.origemId,
      destinoParte: "EMPRESA" as const,
      destinoId: estoqueSelecionado?.empresa_id ?? "",
      origemLabel: formulario.origemId === manut?.id ? "Manutenção" : "Almoxarifado",
      destinoLabel: "Empresa proprietária",
    };
  }, [
    formulario,
    equipesOperacionais,
    equipes,
    estoqueSelecionado,
    estadoSelecionado?.empresa,
    empresaManutencaoPorEstoque,
    pendenciasReentrada,
  ]);

  const maxQuantidade = useMemo(() => {
    if (formulario.tipo === "ENTRADA") {
      return equipamentoSelecionado?.tipo_controle === "INDIVIDUAL" ? 1 : Number.POSITIVE_INFINITY;
    }
    if (!estadoSelecionado) return 0;

    switch (formulario.tipo) {
      case "SAIDA":
      case "SINALIZAR_MANUTENCAO":
        return estadoSelecionado.almoxarifado;
      case "DEVOLUCAO":
      case "TRANSFERENCIA":
        return estadoSelecionado.funcionarios.get(formulario.origemId) ?? 0;
      case "ENVIO":
        return formulario.origemId === equipesOperacionais.manutencao?.id
          ? Math.max(0, estadoSelecionado.manutencao - estadoSelecionado.empresa)
          : estadoSelecionado.almoxarifado;
      case "RETORNO_MANUTENCAO":
        return estadoSelecionado.empresa > 0
          ? estadoSelecionado.empresa
          : estadoSelecionado.manutencao;
      case "REENTRADA":
        return pendenciasReentrada.get(formulario.estoqueEquipamentoId)?.restante ?? 0;
      case "BAIXA":
        // A baixa nunca pode ultrapassar simultaneamente a quantidade na
        // origem e o saldo físico ainda existente no registro.
        return Math.min(
          formulario.origemId === equipesOperacionais.manutencao?.id
            ? estadoSelecionado.manutencao
            : estadoSelecionado.almoxarifado,
          estadoSelecionado.saldo,
        );
      case "DEVOLUCAO_FORNECEDOR":
        return estadoSelecionado.manutencao > 0
          ? estadoSelecionado.manutencao
          : estadoSelecionado.almoxarifado;
      default:
        return 0;
    }
  }, [
    formulario,
    equipamentoSelecionado,
    estadoSelecionado,
    equipesOperacionais,
    pendenciasReentrada,
  ]);

  const opcoesFiltros = useMemo(() => {
    const tiposPresentes = new Set(movimentacoes.map((mov) => mov.tipo));
    const tipos = tiposMovimentacaoVisiveis
      .filter((tipo) => tiposPresentes.has(tipo))
      .map((tipo) => ({ value: tipo, label: tipoLabels[tipo] }));

    const participantes = (tipo: MovimentacaoEquipamentoParte, id: string) => `${tipo}:${id}`;

    const origens = new Map<string, string>();
    const destinos = new Map<string, string>();

    for (const mov of movimentacoes) {
      origens.set(
        participantes(mov.tipo_origem, mov.origem_id),
        nomeParte(mov.tipo_origem, mov.origem_id, empresaPorId, equipePorId, funcionarioPorId),
      );
      destinos.set(
        participantes(mov.tipo_destino, mov.destino_id),
        nomeParte(mov.tipo_destino, mov.destino_id, empresaPorId, equipePorId, funcionarioPorId),
      );
    }

    const ordenar = (a: FiltroOpcao, b: FiltroOpcao) => a.label.localeCompare(b.label, "pt-BR");

    return {
      tipos,
      origens: [...origens.entries()].map(([value, label]) => ({ value, label })).sort(ordenar),
      destinos: [...destinos.entries()].map(([value, label]) => ({ value, label })).sort(ordenar),
    };
  }, [movimentacoes, empresaPorId, equipePorId, funcionarioPorId]);

  const movimentacoesFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const tiposSelecionados = new Set(filtroTipos);
    const origensSelecionadas = new Set(filtroOrigens);
    const destinosSelecionados = new Set(filtroDestinos);

    return movimentacoes.filter((mov) => {
      if (tiposSelecionados.size > 0 && !tiposSelecionados.has(mov.tipo)) {
        return false;
      }

      const origemKey = `${mov.tipo_origem}:${mov.origem_id}`;
      if (origensSelecionadas.size > 0 && !origensSelecionadas.has(origemKey)) {
        return false;
      }

      const destinoKey = `${mov.tipo_destino}:${mov.destino_id}`;
      if (destinosSelecionados.size > 0 && !destinosSelecionados.has(destinoKey)) {
        return false;
      }

      if (!termo) return true;

      const stock = estoquePorId.get(mov.estoque_equipamento_id);
      const equipamento = stock ? equipamentoPorId.get(stock.equipamento_id) : undefined;
      const origem = nomeParte(
        mov.tipo_origem,
        mov.origem_id,
        empresaPorId,
        equipePorId,
        funcionarioPorId,
      );
      const destino = nomeParte(
        mov.tipo_destino,
        mov.destino_id,
        empresaPorId,
        equipePorId,
        funcionarioPorId,
      );

      return [
        tipoLabels[mov.tipo],
        equipamento?.nome,
        stock?.identificacao,
        stock?.patrimonio,
        stock?.serial,
        origem,
        destino,
        mov.referencia_documento,
        mov.observacoes,
      ].some((valor) =>
        String(valor ?? "")
          .toLowerCase()
          .includes(termo),
      );
    });
  }, [
    busca,
    movimentacoes,
    filtroTipos,
    filtroOrigens,
    filtroDestinos,
    estoquePorId,
    equipamentoPorId,
    empresaPorId,
    equipePorId,
    funcionarioPorId,
  ]);

  useEffect(() => {
    setPaginaMovimentacoes(0);
  }, [projetoId, busca, filtroTipos, filtroOrigens, filtroDestinos]);

  const paginasMovimentacoes = Math.max(
    1,
    Math.ceil(movimentacoesFiltradas.length / ITENS_POR_PAGINA_MOVIMENTACOES),
  );
  const paginaMovimentacoesSegura = Math.min(
    paginaMovimentacoes,
    paginasMovimentacoes - 1,
  );
  const movimentacoesVisiveis = movimentacoesFiltradas.slice(
    paginaMovimentacoesSegura * ITENS_POR_PAGINA_MOVIMENTACOES,
    (paginaMovimentacoesSegura + 1) * ITENS_POR_PAGINA_MOVIMENTACOES,
  );

  const filtrosAtivos = filtroTipos.length + filtroOrigens.length + filtroDestinos.length;

  const linhasExportacao = useMemo(() => {
    return movimentacoesFiltradas.map((mov) => {
      const stock = estoquePorId.get(mov.estoque_equipamento_id);
      const equipamento = stock ? equipamentoPorId.get(stock.equipamento_id) : undefined;

      return {
        "Data / hora": new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(mov.criado_em)),
        Movimentação: tipoLabels[mov.tipo],
        Equipamento: equipamento?.nome ?? "Equipamento removido",
        Identificação: stock
          ? detalhesRegistroFisico(stock, equipamento, empresaPorId, equipePorId)
          : "—",
        Origem: nomeParte(
          mov.tipo_origem,
          mov.origem_id,
          empresaPorId,
          equipePorId,
          funcionarioPorId,
        ),
        Destino: nomeParte(
          mov.tipo_destino,
          mov.destino_id,
          empresaPorId,
          equipePorId,
          funcionarioPorId,
        ),
        Quantidade: mov.quantidade,
        Documento: mov.referencia_documento ?? "",
        Observações: mov.observacoes ?? "",
      };
    });
  }, [
    movimentacoesFiltradas,
    estoquePorId,
    equipamentoPorId,
    empresaPorId,
    equipePorId,
    funcionarioPorId,
  ]);

  const exportarMovimentacoes = async () => {
    const XLSX = await import("xlsx");
    if (linhasExportacao.length === 0) {
      toast.info("Não há movimentações para exportar com os filtros atuais.");
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(linhasExportacao);
    worksheet["!cols"] = [
      { wch: 19 },
      { wch: 28 },
      { wch: 28 },
      { wch: 48 },
      { wch: 28 },
      { wch: 28 },
      { wch: 12 },
      { wch: 24 },
      { wch: 50 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Movimentações");
    XLSX.writeFile(
      workbook,
      `movimentacoes-equipamentos-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const imprimirMovimentacoes = () => {
    if (linhasExportacao.length === 0) {
      toast.info("Não há movimentações para imprimir com os filtros atuais.");
      return;
    }

    const escapeHtml = (valor: unknown) =>
      String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");

    const linhas = linhasExportacao
      .map(
        (linha) => `
          <tr>
            <td>${escapeHtml(linha["Data / hora"])}</td>
            <td>${escapeHtml(linha["Movimentação"])}</td>
            <td>${escapeHtml(linha["Equipamento"])}</td>
            <td>${escapeHtml(linha["Identificação"])}</td>
            <td>${escapeHtml(linha["Origem"])}</td>
            <td>${escapeHtml(linha["Destino"])}</td>
            <td class="num">${escapeHtml(linha["Quantidade"])}</td>
            <td>${escapeHtml(linha["Documento"])}</td>
          </tr>`,
      )
      .join("");

    const janela = window.open("", "_blank", "width=1200,height=800");
    if (!janela) {
      toast.error(
        "Não foi possível abrir a janela de impressão. Verifique o bloqueador de pop-ups.",
      );
      return;
    }

    janela.document.write(`
      <!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Movimentações de equipamentos</title>
          <style>
            @page { size: landscape; margin: 12mm; }
            body { font-family: Arial, sans-serif; color: #111; margin: 0; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            p { font-size: 12px; color: #555; margin: 0 0 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 10px; }
            th, td { border: 1px solid #ccc; padding: 6px; text-align: left; vertical-align: top; }
            th { background: #f3f4f6; font-weight: 700; }
            .num { text-align: right; }
            @media print { button { display: none; } }
          </style>
        </head>
        <body>
          <h1>Movimentações de equipamentos</h1>
          <p>Registros exibidos: ${linhasExportacao.length} · Gerado em ${escapeHtml(new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date()))}</p>
          <table>
            <thead>
              <tr>
                <th>Data / hora</th>
                <th>Movimentação</th>
                <th>Equipamento</th>
                <th>Identificação</th>
                <th>Origem</th>
                <th>Destino</th>
                <th>Qtd.</th>
                <th>Documento</th>
              </tr>
            </thead>
            <tbody>${linhas}</tbody>
          </table>
          <script>window.onload = function () { window.focus(); window.print(); };</script>
        </body>
      </html>
    `);
    janela.document.close();
  };

  const limparFiltros = () => {
    setBusca("");
    setFiltroTipos([]);
    setFiltroOrigens([]);
    setFiltroDestinos([]);
  };

  function atualizar<K extends keyof Formulario>(campo: K, valor: Formulario[K]) {
    setFormulario((atual) => ({ ...atual, [campo]: valor }));
  }

  function observacoesDigitadas(): string {
    return observacoesRef.current?.value ?? formulario.observacoes;
  }

  function motivoBaixaDigitado(): string {
    return motivoBaixaRef.current?.value ?? formulario.motivoBaixa;
  }
  async function registrarDadosMovimentacao(
    dados: DadosMovimentacaoRota,
    validacao: ValidacaoTransacaoEntrada[] = [],
  ) {
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    try {
      await movimentacoesEquipamentosRepo.salvar({ ...dados, validacao });
      await carregar();
      setDialogAberto(false);
      setFormulario({ ...formularioInicial, data: hoje() });
      if (observacoesRef.current) observacoesRef.current.value = "";
      if (motivoBaixaRef.current) motivoBaixaRef.current.value = "";
      toast.success("Movimentação registrada.");
    } finally {
      salvandoRef.current = false;
    }
  }

  async function confirmarValidacao(validacao: ValidacaoTransacaoEntrada[]) {
    if (!movimentoPendente) return;
    setSalvando(true);
    try {
      await registrarDadosMovimentacao(movimentoPendente, validacao);
      setDialogValidacao(false);
      setMovimentoPendente(null);
      setRequisitosValidacao([]);
    } finally {
      setSalvando(false);
    }
  }

  function abrirNovo() {
    setFormulario({ ...formularioInicial, data: hoje() });
    if (observacoesRef.current) observacoesRef.current.value = "";
    if (motivoBaixaRef.current) motivoBaixaRef.current.value = "";
    setDialogAberto(true);
  }

  function abrirSubstituicao() {
    setFormularioSubstituicao({
      estoqueOrigemId: "",
      equipamentoSubstitutoId: "",
      quantidade: "1",
      patrimonio: "",
      identificacao: "",
      serial: "",
      data: hoje(),
      referenciaDocumento: "",
      motivo: "",
      observacoes: "",
    });
    setSubstituicaoAberta(true);
  }

  function acessarHistoricoSubstituicoes() {
    historicoSubstituicoesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    historicoSubstituicoesRef.current?.focus({ preventScroll: true });
  }

  async function salvarSubstituicao() {
    if (!projetoId || salvandoSubstituicaoRef.current) return;
    const origem = estoquePorId.get(formularioSubstituicao.estoqueOrigemId);
    const equipamentoOrigem = origem ? equipamentoPorId.get(origem.equipamento_id) : undefined;
    const equipamentoSubstituto = equipamentoPorId.get(
      formularioSubstituicao.equipamentoSubstitutoId,
    );
    if (!origem || !equipamentoOrigem || !equipamentoSubstituto) {
      toast.error("Selecione o equipamento devolvido e o cadastro do substituto.");
      return;
    }
    const quantidade =
      equipamentoOrigem.tipo_controle === "INDIVIDUAL"
        ? 1
        : Number(formularioSubstituicao.quantidade);
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      toast.error("Informe uma quantidade inteira maior que zero.");
      return;
    }
    if (!formularioSubstituicao.data) {
      toast.error("Informe a data da substituição.");
      return;
    }

    salvandoSubstituicaoRef.current = true;
    try {
      setSalvandoSubstituicao(true);
      await substituicoesEquipamentosRepo.criar({
        projetoId,
        estoqueOrigemId: origem.id,
        equipamentoSubstitutoId: equipamentoSubstituto.id,
        quantidade,
        data: formularioSubstituicao.data,
        patrimonio: formularioSubstituicao.patrimonio,
        identificacao: formularioSubstituicao.identificacao,
        serial: formularioSubstituicao.serial,
        referenciaDocumento: formularioSubstituicao.referenciaDocumento,
        motivo: formularioSubstituicao.motivo,
        observacoes: formularioSubstituicao.observacoes,
      });
      await Promise.all([carregar(), carregarSubstituicoes()]);
      setSubstituicaoAberta(false);
      toast.success("Substituição concluída: devolução, entrada e herança de consumo registradas.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível registrar a substituição.",
      );
    } finally {
      salvandoSubstituicaoRef.current = false;
      setSalvandoSubstituicao(false);
    }
  }

  function alterarTipo(tipo: MovimentacaoEquipamentoTipo) {
    setFormulario((atual) => ({
      ...atual,
      tipo,
      equipamentoId: "",
      estoqueEquipamentoId: "",
      origemId: tipo === "SINALIZAR_MANUTENCAO" ? (equipesOperacionais.almoxarifado?.id ?? "") : "",
      destinoId: "",
      origemParte: tipo === "SINALIZAR_MANUTENCAO" ? "EQUIPE" : "",
      quantidade: "1",
      empresaId: "",
      equipeId: "",
      patrimonio: "",
      identificacao: "",
      serial: "",
      motivoBaixa: "",
    }));
    if (motivoBaixaRef.current) motivoBaixaRef.current.value = "";
  }

  function selecionarEstoque(id: string) {
    const stock = estoquePorId.get(id);
    const estado = stock ? estados.get(stock.id) : undefined;

    const origemAutomatica =
      formulario.tipo === "RETORNO_MANUTENCAO"
        ? (estado?.empresa ?? 0) > 0
          ? "__EMPRESA_MANUTENCAO__"
          : (equipesOperacionais.manutencao?.id ?? "")
        : formulario.tipo === "DEVOLUCAO_FORNECEDOR"
          ? (estado?.manutencao ?? 0) > 0
            ? (equipesOperacionais.manutencao?.id ?? "")
            : (equipesOperacionais.almoxarifado?.id ?? "")
          : undefined;

    setFormulario((atual) => ({
      ...atual,
      estoqueEquipamentoId: id,
      // Para retorno da manutenção e devolução ao fornecedor a origem é
      // determinada pelo estado atual do registro físico.
      origemId:
        origemAutomatica ??
        (atual.tipo === "DEVOLUCAO" ||
        atual.tipo === "TRANSFERENCIA" ||
        atual.tipo === "SINALIZAR_MANUTENCAO" ||
        atual.tipo === "ENVIO" ||
        atual.tipo === "BAIXA"
          ? atual.origemId
          : ""),
      origemParte: origemAutomatica ? "EQUIPE" : atual.origemParte,
      destinoId:
        atual.tipo === "REENTRADA"
          ? atual.destinoId || equipesOperacionais.almoxarifado?.id || ""
          : "",
      quantidade: "1",
      empresaId: stock?.empresa_id ?? "",
    }));
  }

  function selecionarEquipamentoEntrada(id: string) {
    const equipamento = equipamentoPorId.get(id);
    setFormulario((atual) => ({
      ...atual,
      equipamentoId: id,
      quantidade: equipamento?.tipo_controle === "INDIVIDUAL" ? "1" : "1",
    }));
  }

  async function salvar() {
    if (!projetoId) return;
    if (!formulario.data) {
      toast.error("Informe a data da movimentação.");
      return;
    }
    if (!equipesOperacionais.almoxarifado) {
      toast.error("A equipe Almoxarifado não foi encontrada neste projeto.");
      return;
    }

    const tipo = formulario.tipo;

    try {
      setSalvando(true);

      // ENTRADA é diferente das demais movimentações:
      // seleciona-se o cadastro/modelo e a operação cria um NOVO registro físico no estoque.
      if (tipo === "ENTRADA") {
        const equipamento = equipamentoPorId.get(formulario.equipamentoId);
        if (!equipamento) {
          toast.error("Selecione o equipamento que será recebido.");
          return;
        }
        if (equipamento.ativo === false) {
          toast.error("Este equipamento está inativo e não pode receber uma entrada.");
          return;
        }
        if (!formulario.empresaId) {
          toast.error("Selecione a empresa proprietária.");
          return;
        }
        if (!formulario.vinculo) {
          toast.error("Selecione o vínculo do equipamento.");
          return;
        }

        const quantidade =
          equipamento.tipo_controle === "INDIVIDUAL" ? 1 : Number(formulario.quantidade);
        if (!Number.isFinite(quantidade) || quantidade <= 0) {
          toast.error("Informe uma quantidade válida.");
          return;
        }
        if (equipamento.tipo_controle === "QUANTITATIVO" && !Number.isInteger(quantidade)) {
          toast.error("A quantidade deve ser inteira.");
          return;
        }

        const stock = await estoqueEquipamentosRepo.salvar(projetoId, {
          equipamento_id: equipamento.id,
          empresa_id: formulario.empresaId,
          vinculo: formulario.vinculo,
          equipe_id: formulario.equipeId || null,
          patrimonio: formulario.patrimonio.trim() || null,
          identificacao: formulario.identificacao.trim() || null,
          serial: formulario.serial.trim() || null,
          quantidade,
          devolvido: 0,
          // status: "ATIVO",
          data_entrada: formulario.data,
          referencia_documento: formulario.referenciaDocumento.trim() || null,
          observacoes: observacoesDigitadas().trim() || null,
        });

        try {
          await movimentacoesEquipamentosRepo.salvar({
            projeto_id: projetoId,
            estoque_equipamento_id: stock.id,
            tipo: "ENTRADA",
            quantidade,
            tipo_origem: "EMPRESA",
            origem_id: formulario.empresaId,
            tipo_destino: "EQUIPE",
            destino_id: equipesOperacionais.almoxarifado.id,
            data: formulario.data,
            referencia_documento: formulario.referenciaDocumento.trim() || null,
            observacoes: observacoesDigitadas().trim() || null,
          });
        } catch (error) {
          // Não deixa um registro físico órfão se a movimentação de entrada falhar.
          await getDB().estoque_equipamentos.delete(stock.id);
          throw error;
        }

        await carregar();
        setDialogAberto(false);
        setFormulario({ ...formularioInicial, data: hoje() });
        if (observacoesRef.current) observacoesRef.current.value = "";
        toast.success("Equipamento adicionado ao estoque por movimentação de entrada.");
        return;
      }

      if (!formulario.estoqueEquipamentoId) {
        toast.error("Selecione o equipamento em estoque.");
        return;
      }
      const stock = estoquePorId.get(formulario.estoqueEquipamentoId);
      const equipamento = stock ? equipamentoPorId.get(stock.equipamento_id) : undefined;
      const estado = stock ? estados.get(stock.id) : undefined;
      if (!stock || !equipamento || !estado) {
        toast.error("Não foi possível determinar o equipamento e seu estado atual.");
        return;
      }
      if (tipo !== "REENTRADA" && stock.ativo === false) {
        toast.error("Este registro de estoque está inativo e não pode receber movimentações.");
        return;
      }
      if (tipo === "REENTRADA" && !pendenciasReentrada.has(stock.id)) {
        toast.error("Este equipamento não possui quantidade disponível para reentrada.");
        return;
      }
      if (equipamento.ativo === false) {
        toast.error("Este equipamento está inativo e não pode receber movimentações.");
        return;
      }
      if (tipo === "DEVOLUCAO_FORNECEDOR" && stock.vinculo === "PROPRIO") {
        toast.error("Equipamentos próprios não podem ser devolvidos ao fornecedor.");
        return;
      }
      if (tipo === "BAIXA" && stock.vinculo !== "PROPRIO") {
        toast.error(
          "Equipamentos alugados ou emprestados devem ser devolvidos ao fornecedor, não baixados.",
        );
        return;
      }
      if (tipo === "REENTRADA" && !pendenciasReentrada.has(stock.id)) {
        toast.error("Este equipamento não possui uma devolução ou baixa pendente para reentrada.");
        return;
      }
      if (tipo === "SINALIZAR_MANUTENCAO" && (sinalizacoesPendentes.get(stock.id) ?? 0) > 0) {
        toast.error("Este equipamento já está sinalizado para manutenção.");
        return;
      }

      const motivoBaixa = motivoBaixaDigitado().trim();
      if (tipo === "BAIXA" && !motivoBaixa) {
        toast.error("Informe o motivo da baixa.");
        return;
      }
      const quantidade =
        equipamento.tipo_controle === "INDIVIDUAL" ? 1 : Number(formulario.quantidade);
      if (!Number.isFinite(quantidade) || quantidade <= 0) {
        toast.error("Informe uma quantidade válida.");
        return;
      }
      if (equipamento.tipo_controle === "QUANTITATIVO" && !Number.isInteger(quantidade)) {
        toast.error("A quantidade deve ser inteira.");
        return;
      }

      if (tipo === "BAIXA") {
        const origemIdBaixa = formulario.origemId || equipesOperacionais.almoxarifado?.id || "";
        const quantidadeNaOrigem =
          origemIdBaixa === equipesOperacionais.manutencao?.id
            ? estado.manutencao
            : origemIdBaixa === equipesOperacionais.almoxarifado?.id
              ? estado.almoxarifado
              : 0;
        if (estado.saldo <= 0 || quantidadeNaOrigem <= 0 || quantidade > quantidadeNaOrigem) {
          toast.error("Não há quantidade suficiente na origem selecionada para baixa.");
          return;
        }
      }

      if (tipo === "SAIDA" && estado.almoxarifado <= 0) {
        toast.error("Este registro não possui quantidade disponível no Almoxarifado.");
        return;
      }
      if (tipo !== "REENTRADA" && estado.saldo <= 0) {
        toast.error("Este equipamento não possui saldo disponível.");
        return;
      }

      if (maxQuantidade !== undefined && quantidade > maxQuantidade) {
        toast.error(`A quantidade máxima desta operação é ${maxQuantidade}.`);
        return;
      }

      if (tipo === "DEVOLUCAO") {
        const apropriadoAoFuncionario = estado.funcionarios.get(formulario.origemId) ?? 0;
        if (!formulario.origemId) {
          toast.error("Selecione o funcionário de origem.");
          return;
        }
        if (apropriadoAoFuncionario <= 0) {
          toast.error("Este funcionário não possui este equipamento apropriado.");
          return;
        }
        if (quantidade > apropriadoAoFuncionario) {
          toast.error(
            `O funcionário possui apenas ${apropriadoAoFuncionario} unidade(s) deste equipamento.`,
          );
          return;
        }
      }

      if (tipo === "SINALIZAR_MANUTENCAO") {
        if (
          formulario.origemParte !== "EQUIPE" ||
          formulario.origemId !== equipesOperacionais.almoxarifado?.id
        ) {
          toast.error("A origem por equipe deve ser o Almoxarifado.");
          return;
        }
      }

      let origemParte: MovimentacaoEquipamentoParte = fluxo.origemParte;
      let origemId = fluxo.origemId;
      let destinoParte: MovimentacaoEquipamentoParte = fluxo.destinoParte;
      let destinoId = fluxo.destinoId;

      if (tipo === "RETORNO_MANUTENCAO") {
        if ((estado.empresa ?? 0) > 0) {
          origemParte = "EMPRESA";
          origemId = empresaManutencaoPorEstoque.get(stock.id) ?? "";
        } else {
          origemParte = "EQUIPE";
          origemId = equipesOperacionais.manutencao?.id ?? "";
        }
        destinoParte = "EQUIPE";
        destinoId = equipesOperacionais.almoxarifado.id;
      }

      if (tipo === "DEVOLUCAO_FORNECEDOR") {
        origemParte = "EQUIPE";
        origemId =
          estado.manutencao > 0
            ? (equipesOperacionais.manutencao?.id ?? "")
            : equipesOperacionais.almoxarifado.id;
        destinoParte = "EMPRESA";
        destinoId = stock.empresa_id;
      }

      if (tipo === "ENVIO") {
        if (!destinoId) {
          if (stock.vinculo === "PROPRIO") {
            toast.error("Selecione a empresa que fará a manutenção.");
            return;
          }
          destinoId = stock.empresa_id;
        }

        if (stock.vinculo !== "PROPRIO" && destinoId !== stock.empresa_id) {
          toast.error(
            "Equipamentos alugados ou emprestados devem ser enviados para a empresa do vínculo.",
          );
          return;
        }

        if (formulario.origemParte !== "EQUIPE") {
          toast.error("O envio para manutenção deve partir do Almoxarifado ou da Manutenção.");
          return;
        }
        if (
          formulario.origemId !== equipesOperacionais.almoxarifado?.id &&
          formulario.origemId !== equipesOperacionais.manutencao?.id
        ) {
          toast.error("O envio deve partir do Almoxarifado ou da Manutenção.");
          return;
        }
      }

      if (
        tipo === "SINALIZAR_MANUTENCAO" &&
        (formulario.origemParte !== "EQUIPE" ||
          formulario.origemId !== equipesOperacionais.almoxarifado?.id)
      ) {
        toast.error("A sinalização deve partir do Almoxarifado.");
        return;
      }
      if (tipo === "ENVIO" && formulario.origemParte !== "EQUIPE") {
        toast.error("Selecione o Almoxarifado ou a Manutenção como origem.");
        return;
      }
      if (
        tipo === "BAIXA" &&
        formulario.origemId !== equipesOperacionais.almoxarifado?.id &&
        formulario.origemId !== equipesOperacionais.manutencao?.id
      ) {
        toast.error("Selecione o Almoxarifado ou a Manutenção como origem da baixa.");
        return;
      }
      if (!origemId || !destinoId) {
        toast.error("Não foi possível determinar origem e destino.");
        return;
      }
      if (tipo === "REENTRADA" && destinoParte !== "EQUIPE") {
        toast.error("Não foi possível determinar a equipe de destino da reentrada.");
        return;
      }
      if (tipo === "TRANSFERENCIA" && origemId === destinoId) {
        toast.error("O funcionário de origem e destino devem ser diferentes.");
        return;
      }

      const dadosMovimentacao = {
        projeto_id: projetoId,
        estoque_equipamento_id: stock.id,
        tipo,
        quantidade,
        tipo_origem: origemParte,
        origem_id: origemId,
        tipo_destino: destinoParte,
        destino_id: destinoId,
        data: formulario.data,
        referencia_documento: formulario.referenciaDocumento.trim() || null,
        observacoes:
          tipo === "BAIXA" ? motivoBaixa : observacoesDigitadas().trim() || null,
      };

      const requisitos = await obterRequisitosValidacaoTransacao(dadosMovimentacao);
      if (requisitos.length > 0) {
        setMovimentoPendente(dadosMovimentacao);
        setRequisitosValidacao(requisitos);
        setDialogValidacao(true);
        return;
      }

      await registrarDadosMovimentacao(dadosMovimentacao);
      return;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível registrar a movimentação.",
      );
    } finally {
      setSalvando(false);
    }
  }

  if (!projetoId) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Nenhum projeto ativo selecionado.
        </CardContent>
      </Card>
    );
  }

  const renderEstoqueSelect = () => {
    const porFuncionario = formulario.tipo === "DEVOLUCAO" || formulario.tipo === "TRANSFERENCIA";
    const listaBase = porFuncionario ? estoquesDoFuncionario : estoquesDisponiveis;
    const lista =
      formulario.tipo === "DEVOLUCAO_FORNECEDOR" ? estoquesParaDevolucaoFornecedor : listaBase;

    const opcoes = [...lista]
      .map((stock) => {
        const equipamento = equipamentoPorId.get(stock.equipamento_id);
        const estado = estados.get(stock.id);
        const quantidadeDisponivel =
          formulario.tipo === "DEVOLUCAO_FORNECEDOR"
            ? (estado?.manutencao ?? 0) > 0
              ? (estado?.manutencao ?? 0)
              : (estado?.almoxarifado ?? 0)
            : porFuncionario
              ? (estado?.funcionarios.get(formulario.origemId) ?? 0)
              : (estado?.almoxarifado ?? 0);

        return {
          value: stock.id,
          label: `${equipamento?.nome ?? "Equipamento"} · disponível: ${quantidadeDisponivel}`,
          hint: detalhesRegistroFisico(stock, equipamento, empresaPorId, equipePorId),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }));

    return (
      <div className="space-y-2">
        <Label>Equipamento em estoque</Label>
        <Combobox
          opcoes={opcoes}
          value={formulario.estoqueEquipamentoId}
          onChange={(value) => value && selecionarEstoque(value)}
          placeholder={
            porFuncionario && !formulario.origemId
              ? "Selecione primeiro o funcionário de origem"
              : "Selecione o equipamento em estoque"
          }
          vazio={
            porFuncionario && !formulario.origemId
              ? "Selecione primeiro o funcionário de origem"
              : porFuncionario
                ? "Nenhum equipamento apropriado para este funcionário"
                : "Nenhum equipamento disponível"
          }
          disabled={porFuncionario && !formulario.origemId}
        />
      </div>
    );
  };

  const estoquesParaSubstituicao = estoques.filter((stock) => {
    const estado = estados.get(stock.id);
    return stock.ativo !== false && (estado?.almoxarifado ?? 0) > 0;
  });
  const equipamentoOrigemSubstituicao = formularioSubstituicao.estoqueOrigemId
    ? equipamentoPorId.get(
        estoquePorId.get(formularioSubstituicao.estoqueOrigemId)?.equipamento_id ?? "",
      )
    : undefined;
  const equipamentosSubstitutos = equipamentosAtivos.filter(
    (equipamento) =>
      !equipamentoOrigemSubstituicao ||
      equipamento.tipo_controle === equipamentoOrigemSubstituicao.tipo_controle,
  );

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-xl border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                Movimentações de equipamentos
              </h1>
              <p className="text-sm text-muted-foreground">
                Controle a entrada, saída, devolução, transferência e manutenção.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              onClick={acessarHistoricoSubstituicoes}
              variant="secondary"
              className="shadow-sm"
              title="Ir para o histórico de substituições"
            >
              <ArrowRightLeft className="mr-2 h-4 w-4" />
              Histórico de substituições{" "}
              <Badge variant="outline" className="ml-1">
                {substituicoes.length}
              </Badge>
            </Button>
            <Button onClick={abrirSubstituicao} variant="outline" className="shadow-sm">
              <ArrowRightLeft className="mr-2 h-4 w-4" />
              Substituir equipamento
            </Button>
            <Button onClick={abrirNovo} className="shadow-sm">
              <Plus className="mr-2 h-4 w-4" />
              Nova movimentação
            </Button>
          </div>
        </div>

        <Card className="overflow-hidden">
          <CardHeader className="border-b bg-muted/20">
            <div className="flex flex-col gap-3">
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={busca}
                  onChange={(event) => setBusca(event.target.value)}
                  placeholder="Pesquisar movimentação..."
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <MultiSelectFiltro
                  label="Movimentação"
                  placeholder="Todas"
                  options={opcoesFiltros.tipos}
                  selected={filtroTipos}
                  onChange={(values) => setFiltroTipos(values as MovimentacaoEquipamentoTipo[])}
                />
                <MultiSelectFiltro
                  label="Origem"
                  placeholder="Todas"
                  options={opcoesFiltros.origens}
                  selected={filtroOrigens}
                  onChange={setFiltroOrigens}
                />
                <MultiSelectFiltro
                  label="Destino"
                  placeholder="Todos"
                  options={opcoesFiltros.destinos}
                  selected={filtroDestinos}
                  onChange={setFiltroDestinos}
                />

                {filtrosAtivos > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={limparFiltros}
                    className="h-9 gap-2"
                  >
                    <RotateCcw className="size-3.5" />
                    Limpar ({filtrosAtivos})
                  </Button>
                )}

                <div className="ml-auto flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {movimentacoesFiltradas.length} correspondem aos filtros
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-2"
                    onClick={exportarMovimentacoes}
                    title="Exportar movimentações exibidas para Excel"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <span className="hidden sm:inline">Excel</span>
                    <Download className="hidden h-3.5 w-3.5 sm:inline" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-2"
                    onClick={imprimirMovimentacoes}
                    title="Imprimir movimentações exibidas"
                  >
                    <Printer className="h-4 w-4" />
                    <span className="hidden sm:inline">Imprimir</span>
                  </Button>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/10 text-left">
                    <th className="px-3 py-3">Data / hora</th>
                    <th className="px-3 py-3">Movimentação</th>
                    <th className="px-3 py-3">Equipamento</th>
                    <th className="px-3 py-3">Fluxo</th>
                    <th className="px-3 py-3">Qtd.</th>
                    <th className="px-3 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentacoesVisiveis.map((mov) => {
                    const stock = estoquePorId.get(mov.estoque_equipamento_id);
                    const equipamento = stock
                      ? equipamentoPorId.get(stock.equipamento_id)
                      : undefined;
                    const origem = nomeParte(
                      mov.tipo_origem,
                      mov.origem_id,
                      empresaPorId,
                      equipePorId,
                      funcionarioPorId,
                    );
                    const destino = nomeParte(
                      mov.tipo_destino,
                      mov.destino_id,
                      empresaPorId,
                      equipePorId,
                      funcionarioPorId,
                    );
                    const visual = movimentoVisual[mov.tipo];
                    const MovimentoIcon = visual.icon;
                    const OrigemIcon = iconeParte(mov.tipo_origem);
                    const DestinoIcon = iconeParte(mov.tipo_destino);
                    return (
                      <tr
                        key={mov.id}
                        className={`border-b last:border-0 transition-colors ${visual.rowClass}`}
                      >
                        <td className="whitespace-nowrap px-3 py-3 align-middle">
                          <div className="flex items-center gap-2 text-sm">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${visual.iconClass}`}
                            >
                              <MovimentoIcon className="h-4 w-4" />
                            </span>
                            <span>
                              {new Intl.DateTimeFormat("pt-BR", {
                                dateStyle: "short",
                                timeStyle: "short",
                              }).format(new Date(mov.criado_em))}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <Badge
                            variant="outline"
                            className={`gap-1.5 font-medium ${visual.badgeClass}`}
                          >
                            <MovimentoIcon className="h-3.5 w-3.5" />
                            {tipoLabels[mov.tipo]}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="font-medium">
                            {equipamento?.nome ?? "Equipamento removido"}
                          </div>
                          {stock && (
                            <div className="mt-0.5 max-w-[22rem] break-words text-xs leading-5 text-slate-600 dark:text-slate-300">
                              {detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="flex min-w-[15rem] items-center gap-2">
                            <div className="flex min-w-0 items-center gap-1.5 rounded-md border bg-background px-2 py-1.5">
                              <OrigemIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate" title={origem}>
                                {origem}
                              </span>
                            </div>
                            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <div className="flex min-w-0 items-center gap-1.5 rounded-md border bg-background px-2 py-1.5">
                              <DestinoIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate" title={destino}>
                                {destino}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <span
                            className={`inline-flex min-w-10 justify-center rounded-md border px-2 py-1 text-xs font-semibold ${visual.badgeClass}`}
                          >
                            {mov.quantidade}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right align-middle">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-lg"
                            onClick={() => setDetalhe(mov)}
                            aria-label="Ver detalhes"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {movimentacoesFiltradas.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                        Nenhuma movimentação encontrada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground">
                Página {paginaMovimentacoesSegura + 1} de {paginasMovimentacoes} · {movimentacoesFiltradas.length} registro(s)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={paginaMovimentacoesSegura === 0}
                  onClick={() => setPaginaMovimentacoes(paginaMovimentacoesSegura - 1)}
                >
                  <ChevronLeft className="mr-1 size-4" /> Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={paginaMovimentacoesSegura >= paginasMovimentacoes - 1}
                  onClick={() => setPaginaMovimentacoes(paginaMovimentacoesSegura + 1)}
                >
                  Próxima <ChevronRight className="ml-1 size-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card
          ref={historicoSubstituicoesRef}
          id="historico-substituicoes"
          tabIndex={-1}
          className="scroll-mt-4 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CardHeader className="border-b bg-muted/20">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold">Histórico de substituições</h2>
                <p className="text-sm text-muted-foreground">
                  Relação entre o equipamento devolvido, o substituto e as regras herdadas.
                </p>
              </div>
              <Badge variant="outline" className="w-fit">
                {substituicoes.length} registro(s)
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/10 text-left">
                    <th className="px-3 py-3">Data</th>
                    <th className="px-3 py-3">Devolvido</th>
                    <th className="px-3 py-3">Substituto</th>
                    <th className="px-3 py-3">Qtd.</th>
                    <th className="px-3 py-3">Regras herdadas</th>
                    <th className="px-3 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {substituicoes.map((substituicao) => {
                    const estoqueOrigem = estoquePorId.get(substituicao.estoque_origem_id);
                    const estoqueSubstituto = estoquePorId.get(substituicao.estoque_substituto_id);
                    const equipamentoOrigem = equipamentoPorId.get(
                      substituicao.equipamento_origem_id,
                    );
                    const equipamentoSubstituto = equipamentoPorId.get(
                      substituicao.equipamento_substituto_id,
                    );
                    return (
                      <tr
                        key={substituicao.id}
                        className="border-b last:border-0 hover:bg-muted/30"
                      >
                        <td className="whitespace-nowrap px-3 py-3">
                          {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                            new Date(`${substituicao.data}T00:00:00`),
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium">
                            {equipamentoOrigem?.nome ?? "Equipamento removido"}
                          </div>
                          <div className="max-w-[16rem] truncate text-xs text-muted-foreground">
                            {estoqueOrigem
                              ? detalhesRegistroFisico(
                                  estoqueOrigem,
                                  equipamentoOrigem,
                                  empresaPorId,
                                  equipePorId,
                                )
                              : "Registro físico não encontrado"}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2 font-medium">
                            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                            {equipamentoSubstituto?.nome ?? "Equipamento removido"}
                          </div>
                          <div className="max-w-[16rem] truncate text-xs text-muted-foreground">
                            {estoqueSubstituto
                              ? detalhesRegistroFisico(
                                  estoqueSubstituto,
                                  equipamentoSubstituto,
                                  empresaPorId,
                                  equipePorId,
                                )
                              : "Registro físico não encontrado"}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant="outline">{substituicao.quantidade}</Badge>
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant="secondary">
                            {substituicao.regras_substituto_ids.length}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-lg"
                            onClick={() => setDetalheSubstituicao(substituicao)}
                            aria-label="Ver detalhes da substituição"
                          >
                            <Eye className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {substituicoes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                        Nenhuma substituição registrada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogAberto} onOpenChange={(open) => !salvando && setDialogAberto(open)}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain p-4 sm:w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-2rem)] sm:p-6">
          <DialogHeader>
            <DialogTitle>Nova movimentação de equipamento</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Tipo de movimentação</Label>
              <Combobox
                opcoes={tiposMovimentacaoVisiveis.map((value) => ({
                  value,
                  label: tipoLabels[value],
                }))}
                value={formulario.tipo}
                onChange={(value) => value && alterarTipo(value as MovimentacaoEquipamentoTipo)}
                placeholder="Selecione o tipo de movimentação"
                vazio="Nenhum tipo disponível"
                allowClear={false}
              />
            </div>

            {formulario.tipo === "ENTRADA" ? (
              <>
                <div className="space-y-2">
                  <Label>Equipamento do cadastro</Label>
                  <Combobox
                    opcoes={equipamentosAtivos
                      .map((equipamento) => {
                        const registros = estoquePorEquipamento.get(equipamento.id) ?? [];
                        const total = registros.reduce((soma, item) => soma + item.quantidade, 0);
                        return {
                          value: equipamento.id,
                          label: `${equipamento.nome}${total > 0 ? ` · já no estoque: ${total}` : ""}`,
                          hint:
                            equipamento.modelo ||
                            (equipamento.tipo_controle === "INDIVIDUAL"
                              ? "Individual"
                              : "Quantitativo"),
                        };
                      })
                      .sort((a, b) =>
                        a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                      )}
                    value={formulario.equipamentoId}
                    onChange={(value) => value && selecionarEquipamentoEntrada(value)}
                    placeholder="Selecione o equipamento que será recebido"
                    vazio="Nenhum equipamento ativo cadastrado"
                  />
                  <p className="text-xs text-muted-foreground">
                    A entrada cria um novo registro físico no estoque. Os registros que já estão no
                    estoque não são reutilizados.
                  </p>
                </div>

                {equipamentoSelecionado && (
                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-4">
                    <div>
                      <div className="text-muted-foreground">Controle</div>
                      <strong>
                        {equipamentoSelecionado.tipo_controle === "INDIVIDUAL"
                          ? "Individual"
                          : "Quantitativo"}
                      </strong>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Em estoque</div>
                      <strong>
                        {estoquePorEquipamento
                          .get(equipamentoSelecionado.id)
                          ?.reduce((soma, item) => soma + item.quantidade, 0) ?? 0}
                      </strong>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Marca</div>
                      <strong>{equipamentoSelecionado.marca || "—"}</strong>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Modelo</div>
                      <strong>{equipamentoSelecionado.modelo || "—"}</strong>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Empresa proprietária</Label>
                    <Combobox
                      opcoes={empresas
                        .map((empresa) => ({
                          value: empresa.id,
                          label: empresa.nome,
                          hint: empresa.tipo || undefined,
                        }))
                        .sort((a, b) =>
                          a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                        )}
                      value={formulario.empresaId}
                      onChange={(value) => atualizar("empresaId", value ?? "")}
                      placeholder="Selecione a empresa"
                      vazio="Nenhuma empresa disponível"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Vínculo</Label>
                    <Combobox
                      opcoes={[
                        { value: "PROPRIO", label: "Próprio" },
                        { value: "ALUGADO", label: "Alugado" },
                        { value: "EMPRESTIMO", label: "Empréstimo" },
                      ]}
                      value={formulario.vinculo}
                      onChange={(value) =>
                        value && atualizar("vinculo", value as Formulario["vinculo"])
                      }
                      placeholder="Selecione o vínculo"
                      vazio="Nenhum vínculo disponível"
                      allowClear={false}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Equipe proprietária (opcional)</Label>
                  <Combobox
                    opcoes={[
                      {
                        value: "__nenhuma__",
                        label: "Todo o projeto",
                        hint: "Sem equipe proprietária específica",
                      },
                      ...equipes.map((equipe) => ({
                        value: equipe.id,
                        label: equipe.nome,
                        hint: "Origem proprietária deste lote",
                      })),
                    ].sort((a, b) =>
                      a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                    )}
                    value={formulario.equipeId || "__nenhuma__"}
                    onChange={(value) =>
                      atualizar("equipeId", !value || value === "__nenhuma__" ? "" : value)
                    }
                    placeholder="Todo o projeto"
                    vazio="Nenhuma equipe disponível"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Quantidade</Label>
                    <Input
                      type="number"
                      min={1}
                      step={equipamentoSelecionado?.tipo_controle === "INDIVIDUAL" ? 1 : 1}
                      disabled={equipamentoSelecionado?.tipo_controle === "INDIVIDUAL"}
                      value={formulario.quantidade}
                      onChange={(event) => atualizar("quantidade", event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Data</Label>
                    <Input
                      type="date"
                      value={formulario.data}
                      onChange={(event) => atualizar("data", event.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label>Patrimônio</Label>
                    <Input
                      value={formulario.patrimonio}
                      onChange={(event) => atualizar("patrimonio", event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Identificação</Label>
                    <Input
                      value={formulario.identificacao}
                      onChange={(event) => atualizar("identificacao", event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Serial</Label>
                    <Input
                      value={formulario.serial}
                      onChange={(event) => atualizar("serial", event.target.value)}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                {formulario.tipo === "TRANSFERENCIA" && (
                  <div className="space-y-2">
                    <Label>Funcionário origem</Label>
                    <Combobox
                      opcoes={funcionariosComApropriacoes
                        .map((f) => ({ value: f.id, label: nomePessoa(f) }))
                        .sort((a, b) =>
                          a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                        )}
                      value={formulario.origemId}
                      onChange={(value) => {
                        if (!value) return;
                        atualizar("origemId", value);
                        atualizar("estoqueEquipamentoId", "");
                        atualizar("destinoId", "");
                        atualizar("quantidade", "1");
                      }}
                      placeholder="Selecione primeiro o funcionário"
                      vazio="Nenhum funcionário possui equipamentos apropriados"
                    />
                  </div>
                )}

                {formulario.tipo === "DEVOLUCAO" && (
                  <div className="space-y-2">
                    <Label>Funcionário origem</Label>
                    <Combobox
                      opcoes={funcionariosComApropriacoes
                        .map((f) => ({ value: f.id, label: nomePessoa(f) }))
                        .sort((a, b) =>
                          a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                        )}
                      value={formulario.origemId}
                      onChange={(value) => {
                        if (!value) return;
                        atualizar("origemId", value);
                        atualizar("estoqueEquipamentoId", "");
                        atualizar("quantidade", "1");
                      }}
                      placeholder="Selecione primeiro o funcionário"
                      vazio="Nenhum funcionário possui equipamentos apropriados"
                    />
                  </div>
                )}

                {![
                  "SINALIZAR_MANUTENCAO",
                  "ENVIO",
                  "RETORNO_MANUTENCAO",
                  "BAIXA",
                  "REENTRADA",
                ].includes(formulario.tipo) && renderEstoqueSelect()}

                {formulario.tipo === "ENVIO" && (
                  <>
                    <div className="space-y-2">
                      <Label>Origem do equipamento</Label>
                      <Combobox
                        opcoes={origensDisponiveisParaEnvio.map((origem) => ({
                          value: origem.id,
                          label: origem.label,
                        }))}
                        value={formulario.origemId}
                        onChange={(value) => {
                          if (!value) return;
                          atualizar("origemParte", "EQUIPE");
                          atualizar("origemId", value);
                          atualizar("estoqueEquipamentoId", "");
                          atualizar("quantidade", "1");
                        }}
                        placeholder="Selecione a origem"
                        vazio="Nenhum equipamento disponível para envio à manutenção"
                      />
                      <p className="text-xs text-muted-foreground">
                        Selecione onde o equipamento está: Almoxarifado ou Manutenção.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label>Equipamento em estoque</Label>
                      <Combobox
                        opcoes={estoquesDaOrigemEnvio
                          .map((stock) => {
                            const equipamento = equipamentoPorId.get(stock.equipamento_id);
                            const estado = estados.get(stock.id);
                            const quantidadeDisponivel =
                              formulario.origemId === equipesOperacionais.manutencao?.id
                                ? Math.max(0, (estado?.manutencao ?? 0) - (estado?.empresa ?? 0))
                                : (estado?.almoxarifado ?? 0);
                            return {
                              value: stock.id,
                              label: `${equipamento?.nome ?? "Equipamento"} · disponível: ${quantidadeDisponivel}`,
                              hint: detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              ),
                            };
                          })
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.estoqueEquipamentoId}
                        onChange={(value) => value && selecionarEstoque(value)}
                        placeholder={
                          !formulario.origemId
                            ? "Selecione primeiro a origem"
                            : "Selecione o equipamento"
                        }
                        vazio={
                          formulario.origemId
                            ? "Nenhum equipamento disponível nesta origem"
                            : "Selecione primeiro a origem"
                        }
                        disabled={!formulario.origemId}
                      />
                    </div>

                    {estoqueSelecionado?.vinculo === "PROPRIO" ? (
                      <div className="space-y-2">
                        <Label>Empresa de manutenção</Label>
                        <Combobox
                          opcoes={empresas
                            .map((empresa) => ({
                              value: empresa.id,
                              label: empresa.nome,
                              hint: empresa.tipo || undefined,
                            }))
                            .sort((a, b) =>
                              a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                            )}
                          value={formulario.destinoId}
                          onChange={(value) => atualizar("destinoId", value ?? "")}
                          placeholder="Selecione a empresa que fará a manutenção"
                          vazio="Nenhuma empresa disponível"
                          disabled={!formulario.estoqueEquipamentoId}
                        />
                      </div>
                    ) : (
                      <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                        <span className="font-medium">Destino:</span>{" "}
                        {empresaPorId.get(estoqueSelecionado?.empresa_id ?? "")?.nome ??
                          "Empresa do vínculo"}
                        <p className="mt-1 text-xs text-muted-foreground">
                          Equipamentos alugados ou emprestados usam automaticamente a empresa do
                          vínculo.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {formulario.tipo === "RETORNO_MANUTENCAO" && (
                  <div className="space-y-3">
                    <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                      <strong>
                        {(estadoSelecionado?.empresa ?? 0) > 0
                          ? "Empresa de manutenção"
                          : "Manutenção"}
                      </strong>
                      <ArrowRight className="mx-2 inline h-4 w-4" />
                      <strong>Almoxarifado</strong>
                      <p className="mt-1 text-xs text-muted-foreground">
                        A origem e o destino são determinados automaticamente pelo histórico do
                        equipamento.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Equipamento em manutenção</Label>
                      <Combobox
                        opcoes={estoquesParaRetornoManutencao
                          .map((stock) => {
                            const equipamento = equipamentoPorId.get(stock.equipamento_id);
                            const estado = estados.get(stock.id);
                            const externo = (estado?.empresa ?? 0) > 0;
                            const quantidadeDisponivel = externo
                              ? (estado?.empresa ?? 0)
                              : (estado?.manutencao ?? 0);
                            return {
                              value: stock.id,
                              label: `${equipamento?.nome ?? "Equipamento"} · ${externo ? "Empresa de manutenção" : "Manutenção"} · disponível: ${quantidadeDisponivel}`,
                              hint: detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              ),
                            };
                          })
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.estoqueEquipamentoId}
                        onChange={(value) => value && selecionarEstoque(value)}
                        placeholder="Selecione o equipamento"
                        vazio="Nenhum equipamento disponível para retorno"
                      />
                    </div>
                  </div>
                )}
                {formulario.tipo === "REENTRADA" && (
                  <div className="space-y-3">
                    <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                      <strong>Empresa</strong> <ArrowRight className="mx-2 inline h-4 w-4" />{" "}
                      <strong>Almoxarifado</strong>
                      <p className="mt-1 text-xs text-muted-foreground">
                        A empresa de origem e o destino são determinados automaticamente. A
                        reentrada retorna por padrão ao Almoxarifado.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Equipamento para reentrada</Label>
                      <Combobox
                        opcoes={estoquesParaReentrada
                          .map((stock) => {
                            const equipamento = equipamentoPorId.get(stock.equipamento_id);
                            const pendencia = pendenciasReentrada.get(stock.id);
                            const origem =
                              pendencia?.tipo === "BAIXA" ? "Baixa" : "Devolução ao fornecedor";
                            return {
                              value: stock.id,
                              label: `${equipamento?.nome ?? "Equipamento"} · ${origem} · disponível: ${pendencia?.restante ?? 0}`,
                              hint: detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              ),
                            };
                          })
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.estoqueEquipamentoId}
                        onChange={(value) => value && selecionarEstoque(value)}
                        placeholder="Selecione o equipamento que retornou ao projeto"
                        vazio="Nenhum equipamento disponível para reentrada"
                      />
                    </div>
                    <div className="rounded-lg border bg-background p-3 text-sm">
                      <span className="font-medium">Destino padrão:</span> Almoxarifado
                      <p className="mt-1 text-xs text-muted-foreground">
                        Não é necessário selecionar uma equipe. O sistema utiliza o Almoxarifado
                        como destino padrão.
                      </p>
                    </div>
                  </div>
                )}

                {formulario.tipo === "BAIXA" && (
                  <>
                    <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                      <strong>Almoxarifado / Manutenção</strong>{" "}
                      <ArrowRight className="mx-2 inline h-4 w-4" />{" "}
                      <strong>Baixa definitiva</strong>
                      <p className="mt-1 text-xs text-muted-foreground">
                        A baixa pode ser registrada para equipamentos que estejam no Almoxarifado ou
                        na Manutenção.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Origem da baixa</Label>
                      <Combobox
                        opcoes={origensDisponiveisParaBaixa.map((origem) => ({
                          value: origem.id,
                          label: origem.label,
                        }))}
                        value={formulario.origemId}
                        onChange={(value) => {
                          if (!value) return;
                          atualizar("origemId", value);
                          atualizar("estoqueEquipamentoId", "");
                          atualizar("quantidade", "1");
                        }}
                        placeholder="Selecione a origem"
                        vazio="Nenhum equipamento disponível para baixa"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Equipamento em estoque</Label>
                      <Combobox
                        opcoes={estoquesParaBaixa
                          .map((stock) => {
                            const equipamento = equipamentoPorId.get(stock.equipamento_id);
                            const estado = estados.get(stock.id);
                            const marcaModelo = [equipamento?.marca, equipamento?.modelo]
                              .filter(Boolean)
                              .join(" · ");
                            return {
                              value: stock.id,
                              label: `${equipamento?.nome ?? "Equipamento"}${marcaModelo ? ` · ${marcaModelo}` : ""} · disponível: ${Math.min(
                                formulario.origemId === equipesOperacionais.manutencao?.id
                                  ? (estado?.manutencao ?? 0)
                                  : (estado?.almoxarifado ?? 0),
                                estado?.saldo ?? 0,
                              )}`,
                              hint: detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              ),
                            };
                          })
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.estoqueEquipamentoId}
                        onChange={(value) => value && selecionarEstoque(value)}
                        placeholder="Selecione o equipamento para baixa"
                        vazio="Nenhum equipamento disponível para baixa"
                      />
                    </div>
                    {equipamentoSelecionado && estoqueSelecionado && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-sm dark:border-slate-700 dark:bg-slate-900/40">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              Características do equipamento selecionado
                            </p>
                            <p className="mt-1 font-semibold text-foreground">
                              {equipamentoSelecionado.nome}
                            </p>
                          </div>
                          <span className="rounded-md border bg-background px-2 py-1 text-xs font-medium">
                            {equipamentoSelecionado.tipo_controle === "INDIVIDUAL"
                              ? "Controle individual"
                              : "Controle quantitativo"}
                          </span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <p className="text-xs text-muted-foreground">Marca</p>
                            <p className="font-medium">{equipamentoSelecionado.marca || "Não informada"}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Modelo</p>
                            <p className="font-medium">{equipamentoSelecionado.modelo || "Não informado"}</p>
                          </div>
                          <div className="sm:col-span-2 lg:col-span-1">
                            <p className="text-xs text-muted-foreground">Descrição</p>
                            <p className="break-words font-medium">
                              {equipamentoSelecionado.descricao || "Não informada"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label>Motivo da baixa *</Label>
                      <textarea
                        ref={motivoBaixaRef}
                        className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                        defaultValue={formulario.motivoBaixa}
                        placeholder="Informe o motivo da baixa definitiva..."
                      />
                    </div>
                  </>
                )}

                {formulario.tipo === "SINALIZAR_MANUTENCAO" && (
                  <>
                    <div className="space-y-2">
                      <Label>Origem da manutenção</Label>
                      <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                        Almoxarifado
                      </div>
                      <p className="text-xs text-muted-foreground">
                        A sinalização para manutenção parte sempre do Almoxarifado.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label>Equipamento em estoque</Label>
                      <Combobox
                        opcoes={estoquesDaOrigemManutencao
                          .map((stock) => {
                            const equipamento = equipamentoPorId.get(stock.equipamento_id);
                            const estado = estados.get(stock.id);
                            const quantidadeDisponivel = estado?.almoxarifado ?? 0;
                            return {
                              value: stock.id,
                              label: `${equipamento?.nome ?? "Equipamento"} · disponível: ${quantidadeDisponivel}`,
                              hint: detalhesRegistroFisico(
                                stock,
                                equipamento,
                                empresaPorId,
                                equipePorId,
                              ),
                            };
                          })
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.estoqueEquipamentoId}
                        onChange={(value) => value && selecionarEstoque(value)}
                        placeholder={
                          !formulario.origemId
                            ? "Selecione primeiro a origem"
                            : "Selecione o equipamento que será sinalizado para manutenção"
                        }
                        vazio={
                          formulario.origemId
                            ? "Nenhum equipamento disponível nesta origem"
                            : "Selecione primeiro a origem"
                        }
                        disabled={!equipesOperacionais.almoxarifado || !formulario.origemId}
                      />
                    </div>
                  </>
                )}

                {formulario.tipo === "SAIDA" && (
                  <>
                    <div className="space-y-2">
                      <Label>Funcionário destino</Label>
                      <Combobox
                        opcoes={funcionarios
                          .map((f) => ({ value: f.id, label: nomePessoa(f) }))
                          .sort((a, b) =>
                            a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                          )}
                        value={formulario.destinoId}
                        onChange={(value) => atualizar("destinoId", value ?? "")}
                        placeholder="Selecione o funcionário"
                        vazio="Nenhum funcionário disponível"
                      />
                    </div>
                  </>
                )}

                {formulario.tipo === "TRANSFERENCIA" && (
                  <div className="space-y-2">
                    <Label>Funcionário destino</Label>
                    <Combobox
                      opcoes={funcionarios
                        .filter((f) => f.id !== formulario.origemId)
                        .map((f) => ({ value: f.id, label: nomePessoa(f) }))
                        .sort((a, b) =>
                          a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
                        )}
                      value={formulario.destinoId}
                      onChange={(value) => atualizar("destinoId", value ?? "")}
                      placeholder={
                        formulario.estoqueEquipamentoId
                          ? "Selecione o funcionário destino"
                          : "Selecione primeiro o equipamento"
                      }
                      vazio="Nenhum funcionário disponível"
                      disabled={!formulario.estoqueEquipamentoId}
                    />
                  </div>
                )}

                {estadoSelecionado && (
                  <div className="space-y-3 rounded-lg border bg-slate-50/70 p-4 text-sm dark:bg-slate-900/20">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Equipe proprietária
                        </div>
                        <strong>
                          {equipePorId.get(estoqueSelecionado?.equipe_id ?? "")?.nome ??
                            "Projeto inteiro"}
                        </strong>
                      </div>
                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Proprietário
                        </div>
                        <strong>
                          {empresaPorId.get(estoqueSelecionado?.empresa_id ?? "")?.nome ??
                            "Não informado"}
                        </strong>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <div className="text-muted-foreground">Almoxarifado</div>
                        <strong>{estadoSelecionado.almoxarifado}</strong>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Manutenção</div>
                        <strong>{estadoSelecionado.manutencao}</strong>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Em uso</div>
                        <strong>
                          {estadoSelecionado.emUso}
                        </strong>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Saldo</div>
                        <strong>{estadoSelecionado.saldo}</strong>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {detalhesRegistroFisico(
                        estoqueSelecionado!,
                        equipamentoSelecionado,
                        empresaPorId,
                        equipePorId,
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                  <span className="font-medium">Fluxo:</span> {fluxo.origemLabel}{" "}
                  <ArrowRight className="mx-2 inline h-4 w-4" /> {fluxo.destinoLabel}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Quantidade</Label>
                    <Input
                      type="number"
                      min={1}
                      max={Number.isFinite(maxQuantidade) ? maxQuantidade : undefined}
                      step={1}
                      disabled={equipamentoSelecionado?.tipo_controle === "INDIVIDUAL"}
                      value={formulario.quantidade}
                      onChange={(event) => atualizar("quantidade", event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Máximo nesta operação:{" "}
                      {Number.isFinite(maxQuantidade) ? maxQuantidade : "sem limite"}.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>Data</Label>
                    <Input
                      type="date"
                      value={formulario.data}
                      onChange={(event) => atualizar("data", event.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label>Documento de referência</Label>
              <Input
                value={formulario.referenciaDocumento}
                onChange={(event) => atualizar("referenciaDocumento", event.target.value)}
                placeholder="NF, OS, termo, romaneio..."
              />
            </div>
            {formulario.tipo !== "BAIXA" && (
              <div className="space-y-2">
                <Label>Observações</Label>
                <textarea
                  ref={observacoesRef}
                  defaultValue={formulario.observacoes}
                  className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                  placeholder="Defeito, sintoma, serviço, advertências ou outras informações..."
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogAberto(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar()} disabled={salvando}>
              {salvando ? "Registrando..." : "Registrar movimentação"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={substituicaoAberta}
        onOpenChange={(open) => !salvandoSubstituicao && setSubstituicaoAberta(open)}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain p-4 sm:w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-2rem)] sm:p-6">
          <DialogHeader>
            <DialogTitle>Substituir equipamento</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="rounded-lg border bg-muted/20 p-3 text-sm text-muted-foreground">
              A operação registra, na mesma transação, a devolução do equipamento antigo ao
              fornecedor, a entrada do novo registro físico e a herança das regras de consumo.
            </div>

            <div className="space-y-2">
              <Label>Equipamento devolvido</Label>
              <Combobox
                opcoes={estoquesParaSubstituicao
                  .map((stock) => {
                    const equipamento = equipamentoPorId.get(stock.equipamento_id);
                    const estado = estados.get(stock.id);
                    return {
                      value: stock.id,
                      label: `${equipamento?.nome ?? "Equipamento"} · disponível: ${estado?.almoxarifado ?? 0}`,
                      hint: detalhesRegistroFisico(stock, equipamento, empresaPorId, equipePorId),
                    };
                  })
                  .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }))}
                value={formularioSubstituicao.estoqueOrigemId}
                onChange={(value) =>
                  setFormularioSubstituicao((atual) => ({
                    ...atual,
                    estoqueOrigemId: value ?? "",
                    equipamentoSubstitutoId: "",
                    quantidade: "1",
                  }))
                }
                placeholder="Selecione o equipamento disponível no Almoxarifado"
                vazio="Nenhum equipamento disponível no Almoxarifado"
              />
            </div>

            {equipamentoOrigemSubstituicao && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <div className="font-medium">
                  Equipamento atual: {equipamentoOrigemSubstituicao.nome}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Controle{" "}
                  {equipamentoOrigemSubstituicao.tipo_controle === "INDIVIDUAL"
                    ? "individual"
                    : "quantitativo"}
                  . O substituto deve manter o mesmo tipo de controle.
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Cadastro do equipamento substituto</Label>
              <Combobox
                opcoes={equipamentosSubstitutos
                  .map((equipamento) => ({
                    value: equipamento.id,
                    label: `${equipamento.nome}${equipamento.marca ? ` · ${equipamento.marca}` : ""}`,
                    hint:
                      equipamento.modelo ||
                      (equipamento.tipo_controle === "INDIVIDUAL" ? "Individual" : "Quantitativo"),
                  }))
                  .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }))}
                value={formularioSubstituicao.equipamentoSubstitutoId}
                onChange={(value) =>
                  setFormularioSubstituicao((atual) => ({
                    ...atual,
                    equipamentoSubstitutoId: value ?? "",
                  }))
                }
                placeholder="Selecione o cadastro que entrará no estoque"
                vazio={
                  equipamentoOrigemSubstituicao
                    ? "Nenhum cadastro com o mesmo tipo de controle"
                    : "Nenhum equipamento ativo cadastrado"
                }
                disabled={!equipamentoOrigemSubstituicao}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Quantidade</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  disabled={equipamentoOrigemSubstituicao?.tipo_controle === "INDIVIDUAL"}
                  value={formularioSubstituicao.quantidade}
                  onChange={(event) =>
                    setFormularioSubstituicao((atual) => ({
                      ...atual,
                      quantidade: event.target.value,
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  A quantidade não pode ultrapassar o saldo físico no Almoxarifado.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Data</Label>
                <Input
                  type="date"
                  value={formularioSubstituicao.data}
                  onChange={(event) =>
                    setFormularioSubstituicao((atual) => ({ ...atual, data: event.target.value }))
                  }
                />
              </div>
            </div>

            {equipamentoOrigemSubstituicao?.tipo_controle === "INDIVIDUAL" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>Patrimônio</Label>
                  <Input
                    value={formularioSubstituicao.patrimonio}
                    onChange={(event) =>
                      setFormularioSubstituicao((atual) => ({
                        ...atual,
                        patrimonio: event.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Identificação</Label>
                  <Input
                    value={formularioSubstituicao.identificacao}
                    onChange={(event) =>
                      setFormularioSubstituicao((atual) => ({
                        ...atual,
                        identificacao: event.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Serial</Label>
                  <Input
                    value={formularioSubstituicao.serial}
                    onChange={(event) =>
                      setFormularioSubstituicao((atual) => ({
                        ...atual,
                        serial: event.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Documento de referência</Label>
              <Input
                value={formularioSubstituicao.referenciaDocumento}
                onChange={(event) =>
                  setFormularioSubstituicao((atual) => ({
                    ...atual,
                    referenciaDocumento: event.target.value,
                  }))
                }
                placeholder="NF, termo de troca, OS..."
              />
            </div>
            <div className="space-y-2">
              <Label>Motivo da substituição</Label>
              <Input
                value={formularioSubstituicao.motivo}
                onChange={(event) =>
                  setFormularioSubstituicao((atual) => ({ ...atual, motivo: event.target.value }))
                }
                placeholder="Defeito, garantia, troca contratual..."
              />
            </div>
            <div className="space-y-2">
              <Label>Observações</Label>
              <textarea
                value={formularioSubstituicao.observacoes}
                onChange={(event) =>
                  setFormularioSubstituicao((atual) => ({
                    ...atual,
                    observacoes: event.target.value,
                  }))
                }
                className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSubstituicaoAberta(false)}
              disabled={salvandoSubstituicao}
            >
              Cancelar
            </Button>
            <Button onClick={() => void salvarSubstituicao()} disabled={salvandoSubstituicao}>
              {salvandoSubstituicao ? "Concluindo..." : "Concluir substituição"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ValidarTransacaoDialog
        open={dialogValidacao}
        movimento={movimentoPendente as RascunhoMovimentacaoValidavel | null}
        requisitos={requisitosValidacao}
        salvando={salvando}
        onOpenChange={(open) => {
          setDialogValidacao(open);
          if (!open) {
            setMovimentoPendente(null);
            setRequisitosValidacao([]);
          }
        }}
        onConfirm={confirmarValidacao}
      />

      <Dialog
        open={!!detalheSubstituicao}
        onOpenChange={(open) => !open && setDetalheSubstituicao(null)}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-xl max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain p-4 sm:w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-2rem)] sm:p-6">
          <DialogHeader>
            <DialogTitle>Detalhes da substituição</DialogTitle>
          </DialogHeader>
          {detalheSubstituicao &&
            (() => {
              const origem = estoquePorId.get(detalheSubstituicao.estoque_origem_id);
              const substituto = estoquePorId.get(detalheSubstituicao.estoque_substituto_id);
              const equipamentoOrigem = equipamentoPorId.get(
                detalheSubstituicao.equipamento_origem_id,
              );
              const equipamentoSubstituto = equipamentoPorId.get(
                detalheSubstituicao.equipamento_substituto_id,
              );
              const movimentoDevolucao = movimentacoes.find(
                (movimentacao) => movimentacao.id === detalheSubstituicao.movimentacao_devolucao_id,
              );
              const movimentoEntrada = movimentacoes.find(
                (movimentacao) => movimentacao.id === detalheSubstituicao.movimentacao_entrada_id,
              );
              return (
                <div className="space-y-4 text-sm">
                  <div className="rounded-xl border bg-muted/20 p-4">
                    <div className="flex items-center gap-2 font-semibold">
                      <ArrowRightLeft className="size-4 text-primary" />
                      Substituição concluída
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      {new Intl.DateTimeFormat("pt-BR", { dateStyle: "full" }).format(
                        new Date(`${detalheSubstituicao.data}T00:00:00`),
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border p-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Equipamento devolvido
                      </div>
                      <div className="mt-1 font-semibold">
                        {equipamentoOrigem?.nome ?? "Equipamento removido"}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {origem
                          ? detalhesRegistroFisico(
                              origem,
                              equipamentoOrigem,
                              empresaPorId,
                              equipePorId,
                            )
                          : "Registro físico não encontrado"}
                      </div>
                    </div>
                    <div className="rounded-xl border p-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Equipamento substituto
                      </div>
                      <div className="mt-1 font-semibold">
                        {equipamentoSubstituto?.nome ?? "Equipamento removido"}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {substituto
                          ? detalhesRegistroFisico(
                              substituto,
                              equipamentoSubstituto,
                              empresaPorId,
                              equipePorId,
                            )
                          : "Registro físico não encontrado"}
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border p-3">
                      <div className="text-xs text-muted-foreground">Quantidade</div>
                      <div className="mt-1 text-lg font-bold">{detalheSubstituicao.quantidade}</div>
                    </div>
                    <div className="rounded-xl border p-3">
                      <div className="text-xs text-muted-foreground">Regras herdadas</div>
                      <div className="mt-1 text-lg font-bold">
                        {detalheSubstituicao.regras_substituto_ids.length}
                      </div>
                    </div>
                    <div className="rounded-xl border p-3">
                      <div className="text-xs text-muted-foreground">Relação auditável</div>
                      <div className="mt-1 font-medium">Registrada</div>
                    </div>
                  </div>
                  {(detalheSubstituicao.motivo ||
                    detalheSubstituicao.referencia_documento ||
                    detalheSubstituicao.observacoes) && (
                    <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
                      {detalheSubstituicao.motivo && (
                        <div>
                          <span className="font-medium">Motivo:</span> {detalheSubstituicao.motivo}
                        </div>
                      )}
                      {detalheSubstituicao.referencia_documento && (
                        <div>
                          <span className="font-medium">Documento:</span>{" "}
                          {detalheSubstituicao.referencia_documento}
                        </div>
                      )}
                      {detalheSubstituicao.observacoes && (
                        <div>
                          <span className="font-medium">Observações:</span>{" "}
                          <span className="whitespace-pre-wrap">
                            {detalheSubstituicao.observacoes}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setDetalheSubstituicao(null);
                        if (movimentoDevolucao) setDetalhe(movimentoDevolucao);
                      }}
                      disabled={!movimentoDevolucao}
                    >
                      Ver devolução ao fornecedor
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setDetalheSubstituicao(null);
                        if (movimentoEntrada) setDetalhe(movimentoEntrada);
                      }}
                      disabled={!movimentoEntrada}
                    >
                      Ver entrada do substituto
                    </Button>
                  </div>
                </div>
              );
            })()}
        </DialogContent>
      </Dialog>

      <Dialog open={!!detalhe} onOpenChange={(open) => !open && setDetalhe(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Detalhes da movimentação</DialogTitle>
          </DialogHeader>
          {detalhe &&
            (() => {
              const stock = estoquePorId.get(detalhe.estoque_equipamento_id);
              const equipamento = stock ? equipamentoPorId.get(stock.equipamento_id) : undefined;
              const visual = movimentoVisual[detalhe.tipo];
              const MovimentoIcon = visual.icon;
              const OrigemIcon = iconeParte(detalhe.tipo_origem);
              const DestinoIcon = iconeParte(detalhe.tipo_destino);
              const origem = nomeParte(
                detalhe.tipo_origem,
                detalhe.origem_id,
                empresaPorId,
                equipePorId,
                funcionarioPorId,
              );
              const destino = nomeParte(
                detalhe.tipo_destino,
                detalhe.destino_id,
                empresaPorId,
                equipePorId,
                funcionarioPorId,
              );
              return (
                <div className="space-y-5 text-sm">
                  <div
                    className={`flex items-center gap-3 rounded-xl border p-3 ${visual.badgeClass}`}
                  >
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${visual.iconClass}`}
                    >
                      <MovimentoIcon className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-xs font-medium uppercase tracking-wide opacity-70">
                        Movimentação
                      </div>
                      <div className="font-semibold">{tipoLabels[detalhe.tipo]}</div>
                    </div>
                  </div>

                  <div className="rounded-xl border bg-muted/20 p-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Equipamento
                    </div>
                    <div className="mt-1 font-semibold">
                      {equipamento?.nome ?? "Equipamento removido"}
                    </div>
                    {stock && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {detalhesRegistroFisico(stock, equipamento, empresaPorId, equipePorId)}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Fluxo
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border p-3">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                          <OrigemIcon className="h-4 w-4" />
                        </span>
                        <span className="truncate font-medium" title={origem}>
                          {origem}
                        </span>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                          <DestinoIcon className="h-4 w-4" />
                        </span>
                        <span className="truncate font-medium" title={destino}>
                          {destino}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border p-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Quantidade
                      </div>
                      <div
                        className={`mt-1 inline-flex rounded-md border px-2.5 py-1 text-lg font-bold ${visual.badgeClass}`}
                      >
                        {detalhe.quantidade}
                      </div>
                    </div>
                    <div className="rounded-xl border p-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Data da movimentação
                      </div>
                      <div className="mt-1 font-medium">
                        {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                          new Date(`${detalhe.data}T00:00:00`),
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Registrada em
                      </span>
                      <div className="mt-1">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "medium",
                        }).format(new Date(detalhe.criado_em))}
                      </div>
                    </div>
                    {detalhe.referencia_documento && (
                      <div>
                        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Documento
                        </span>
                        <div className="mt-1">{detalhe.referencia_documento}</div>
                      </div>
                    )}
                  </div>
                  {detalhe.observacoes && (
                    <div className="rounded-xl border bg-muted/20 p-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Observações
                      </div>
                      <div className="mt-1 whitespace-pre-wrap">{detalhe.observacoes}</div>
                    </div>
                  )}
                </div>
              );
            })()}
        </DialogContent>
      </Dialog>
    </>
  );
}
