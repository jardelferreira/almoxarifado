import { createFileRoute } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ClipboardSignature,
  ArrowRightLeft,
  Ban,
  ChevronDown,
  FileDown,
  History,
  PackageCheck,
  PackageX,
  Search,
  UserRound,
  UserRoundMinus,
  UserRoundPlus,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";

import { Combobox } from "@/components/common/Combobox";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { getDB } from "@/db/db";
import { useProjetoAtivoId } from "@/hooks/useAppData";
import {
  criarContextoCalculoEstado,
  estadoEquipamentosRepo,
} from "@/services/equipamentos/estado-repo";
import { movimentacoesEquipamentosRepo } from "@/services/equipamentos/movimentacoes-repo";
import { tituloMovimento } from "@/services/equipamentos/historico";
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
  ValidacaoTransacaoEntrada,
} from "@/types";
import { formatarCpf } from "@/utils/seguranca";
import { num } from "@/utils/format";

export const Route = createFileRoute("/app/painel-apropriacoes")({
  ssr: false,
  head: () => ({ meta: [{ title: "Painel de Apropriações" }] }),
  component: PainelApropriacoesPage,
});

type ItemPainel = {
  estoque: EstoqueEquipamento;
  equipamento: Equipamento;
  quantidade: number;
  identificacao: string;
};

type AcaoPainel =
  | "APROPRIAR"
  | "DEVOLVER"
  | "TRANSFERIR"
  | "SINALIZAR_MANUTENCAO"
  | "DEVOLVER_FORNECEDOR"
  | "BAIXA";
type ModoPainel = "ATENDIMENTO" | "CONSULTA";

type ProprietarioConsulta = {
  id: string;
  nome: string;
  matricula: string | null | undefined;
  equipe: string;
  empresa: string;
  quantidade: number;
  ativo: boolean;
};

type ConsultaPosse = {
  estoque: EstoqueEquipamento;
  equipamento: Equipamento;
  identificacao: string;
  disponivel: number;
  manutencao: number;
  proprietarios: ProprietarioConsulta[];
  ultimasMovimentacoes: Array<{
    id: string;
    tipo: string;
    data: string;
    criadoEm: string;
    quantidade: number;
    origem: string;
    destino: string;
    referenciaDocumento: string | null | undefined;
    observacoes: string | null | undefined;
  }>;
};

function PainelApropriacoesPage() {
  const [projetoId] = useProjetoAtivoId();
  const [funcionarioId, setFuncionarioId] = useState<string | null>(null);
  const [dialogAcao, setDialogAcao] = useState(false);
  const [acao, setAcao] = useState<AcaoPainel>("APROPRIAR");
  const [estoqueId, setEstoqueId] = useState<string | null>(null);
  const [quantidade, setQuantidade] = useState("1");
  const [observacoes, setObservacoes] = useState("");
  const [destinoFuncionarioId, setDestinoFuncionarioId] = useState<string | null>(null);
  const [menuOpcoesAberto, setMenuOpcoesAberto] = useState<string | null>(null);
  const [dialogConfirmacao, setDialogConfirmacao] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const salvamentoEmAndamentoRef = useRef(false);
  const [buscaEquipamento, setBuscaEquipamento] = useState("");
  const [buscaFicha, setBuscaFicha] = useState("");
  const [modo, setModo] = useState<ModoPainel>("ATENDIMENTO");
  const [dialogValidacao, setDialogValidacao] = useState(false);
  const [movimentoPendente, setMovimentoPendente] = useState<RascunhoMovimentacaoValidavel | null>(
    null,
  );
  const [requisitosValidacao, setRequisitosValidacao] = useState<RequisitoValidacaoTransacao[]>([]);
  const [movimentacoesSelecionadas, setMovimentacoesSelecionadas] = useState<ConsultaPosse | null>(null);

  const dados = useLiveQuery(async () => {
    if (!projetoId) return null;
    const db = getDB();
    const [funcionarios, equipamentos, estoques, equipes, empresas, movimentacoes] = await Promise.all([
      db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
      db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
      db.equipes.where("projeto_id").equals(projetoId).toArray(),
      db.empresas.where("projeto_id").equals(projetoId).toArray(),
      db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
    ]);

    const equipamentoPorId = new Map(equipamentos.map((item) => [item.id, item]));
    const funcionarioPorId = new Map(funcionarios.map((item) => [item.id, item]));
    const equipePorId = new Map(equipes.map((item) => [item.id, item]));
    const empresaPorId = new Map(empresas.map((item) => [item.id, item]));
    const contextoEstado = criarContextoCalculoEstado({
      estoques,
      equipamentos,
      equipesProjeto: equipes,
      movimentacoes,
    });
    const itens: ItemPainel[] = [];
    const disponiveis: Array<ItemPainel & { disponivel: number }> = [];
    const consultas: ConsultaPosse[] = [];

    const errosEstado: Array<{ estoqueId: string; equipamentoNome: string; mensagem: string }> = [];

    const estados = (
      await Promise.all(
        estoques
          .filter((item) => item.ativo !== false)
          .map(async (estoque) => {
            const equipamento = equipamentoPorId.get(estoque.equipamento_id);
            if (!equipamento) return null;

            try {
              return {
                estoque,
                estado: await estadoEquipamentosRepo.calcular(projetoId, estoque.id, contextoEstado),
              };
            } catch (error) {
              errosEstado.push({
                estoqueId: estoque.id,
                equipamentoNome: equipamento.nome,
                mensagem:
                  error instanceof Error
                    ? error.message
                    : "Histórico de movimentações inconsistente.",
              });
              return null;
            }
          }),
      )
    ).filter((item): item is NonNullable<typeof item> => item !== null);

    for (const { estoque, estado } of estados) {
      const equipamento = equipamentoPorId.get(estoque.equipamento_id);
      if (!equipamento) continue;
      const identificacao =
        estoque.identificacao || estoque.patrimonio || estoque.serial || "Sem identificação";
      const apropriado = funcionarioId ? (estado.funcionarios.get(funcionarioId) ?? 0) : 0;
      const proprietarios = [...estado.funcionarios.entries()]
        .filter(([, quantidade]) => quantidade > 0)
        .map(([id, quantidade]) => {
          const funcionario = funcionarioPorId.get(id);
          return {
            id,
            nome: funcionario?.nome ?? "Funcionário não localizado",
            matricula: funcionario?.matricula,
            equipe: equipes.find((item) => item.id === funcionario?.equipe_raiz_id)?.nome ?? "Sem equipe definida",
            empresa:
              empresas.find((item) => item.id === funcionario?.empresa_id)?.nome ??
              "Empresa não informada",
            quantidade,
            ativo: funcionario?.status === "ATIVO",
          };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      consultas.push({
        estoque,
        equipamento,
        identificacao,
        disponivel: estado.disponivel,
        manutencao: estado.manutencao,
        proprietarios,
        ultimasMovimentacoes: (contextoEstado.movimentacoesPorEstoque.get(estoque.id) ?? [])
          .slice()
          .sort((a, b) => `${b.data}|${b.criado_em}|${b.id}`.localeCompare(`${a.data}|${a.criado_em}|${a.id}`))
          .slice(0, 5)
          .map((movimento) => ({
            id: movimento.id,
            tipo: tituloMovimento(movimento.tipo),
            data: movimento.data,
            criadoEm: movimento.criado_em,
            quantidade: movimento.quantidade,
            origem:
              movimento.tipo_origem === "FUNCIONARIO"
                ? funcionarioPorId.get(movimento.origem_id)?.nome ?? movimento.origem_id
                : movimento.tipo_origem === "EQUIPE"
                  ? equipePorId.get(movimento.origem_id)?.nome ?? movimento.origem_id
                  : empresaPorId.get(movimento.origem_id)?.nome ?? movimento.origem_id,
            destino:
              movimento.tipo_destino === "FUNCIONARIO"
                ? funcionarioPorId.get(movimento.destino_id)?.nome ?? movimento.destino_id
                : movimento.tipo_destino === "EQUIPE"
                  ? equipePorId.get(movimento.destino_id)?.nome ?? movimento.destino_id
                  : empresaPorId.get(movimento.destino_id)?.nome ?? movimento.destino_id,
            referenciaDocumento: movimento.referencia_documento,
            observacoes: movimento.observacoes,
          })),
      });
      if (apropriado > 0)
        itens.push({ estoque, equipamento, quantidade: apropriado, identificacao });
      if (estado.disponivel > 0)
        disponiveis.push({
          estoque,
          equipamento,
          quantidade: 0,
          identificacao,
          disponivel: estado.disponivel,
        });
    }

    return {
      funcionarios: funcionarios
        .filter((item) => item.status === "ATIVO")
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      equipes,
      empresas,
      itens: itens.sort((a, b) => a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR")),
      disponiveis: disponiveis.sort((a, b) =>
        a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR"),
      ),
      consultas: consultas.sort((a, b) =>
        a.equipamento.nome.localeCompare(b.equipamento.nome, "pt-BR"),
      ),
      errosEstado,
    };
  }, [projetoId, funcionarioId]);

  const funcionario = useMemo(
    () => dados?.funcionarios.find((item) => item.id === funcionarioId),
    [dados, funcionarioId],
  );
  const equipe = useMemo(
    () => dados?.equipes.find((item) => item.id === funcionario?.equipe_raiz_id),
    [dados, funcionario],
  );
  const estoqueSelecionado = dados?.disponiveis.find((item) => item.estoque.id === estoqueId);
  const itemDevolucao = dados?.itens.find((item) => item.estoque.id === estoqueId);
  const consultasFiltradas = useMemo(() => {
    if (!dados || !buscaEquipamento.trim()) return [];
    const termos = normalizarBusca(buscaEquipamento).split(" ").filter(Boolean);
    return dados.consultas.filter((item) => {
      const texto = normalizarBusca(
        [
          item.equipamento.nome,
          item.equipamento.marca,
          item.equipamento.modelo,
          item.identificacao,
          item.estoque.patrimonio,
          item.estoque.serial,
          origemEquipamento(item.estoque, dados.equipes, dados.empresas).equipe,
          origemEquipamento(item.estoque, dados.equipes, dados.empresas).empresa,
          ...item.proprietarios.flatMap((proprietario) => [
            proprietario.nome,
            proprietario.matricula,
          ]),
        ]
          .filter(Boolean)
          .join(" "),
      );
      return termos.every((termo) => texto.includes(termo));
    });
  }, [dados, buscaEquipamento]);

  const itensFiltrados = useMemo(() => {
    if (!dados || !buscaFicha.trim()) return dados?.itens ?? [];
    const termos = normalizarBusca(buscaFicha).split(" ").filter(Boolean);
    return dados.itens.filter((item) => {
      const origem = origemEquipamento(item.estoque, dados.equipes, dados.empresas);
      const texto = normalizarBusca(
        [
          item.equipamento.nome,
          item.equipamento.marca,
          item.equipamento.modelo,
          item.identificacao,
          item.estoque.patrimonio,
          item.estoque.serial,
          origem.equipe,
          origem.empresa,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return termos.every((termo) => texto.includes(termo));
    });
  }, [dados, buscaFicha]);

  const abrirApropriacao = () => {
    setAcao("APROPRIAR");
    setEstoqueId(null);
    setQuantidade("1");
    setObservacoes("");
    setDestinoFuncionarioId(null);
    setDialogAcao(true);
  };

  const abrirDevolucao = (item: ItemPainel) => {
    setAcao("DEVOLVER");
    setEstoqueId(item.estoque.id);
    setQuantidade("1");
    setObservacoes("");
    setDestinoFuncionarioId(null);
    setDialogAcao(true);
  };

  const abrirAcaoAdicional = (
    item: ItemPainel,
    proximaAcao: Exclude<AcaoPainel, "APROPRIAR" | "DEVOLVER">,
  ) => {
    setMenuOpcoesAberto(null);
    setAcao(proximaAcao);
    setEstoqueId(item.estoque.id);
    setQuantidade("1");
    setObservacoes("");
    setDestinoFuncionarioId(null);
    setDialogAcao(true);
  };

  const almoxarifadoId = () =>
    dados?.equipes.find(
      (item) =>
        item.nome
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
          .toLowerCase() === "almoxarifado",
    )?.id;

  const manutencaoId = () =>
    dados?.equipes.find(
      (item) =>
        item.nome
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
          .toLowerCase() === "manutencao",
    )?.id;

  const descricaoAcao = (valor: AcaoPainel) =>
    ({
      APROPRIAR: "Apropriar equipamento",
      DEVOLVER: "Desapropriar equipamento",
      TRANSFERIR: "Transferir equipamento",
      SINALIZAR_MANUTENCAO: "Sinalizar para manutenção",
      DEVOLVER_FORNECEDOR: "Devolver ao fornecedor",
      BAIXA: "Registrar baixa definitiva",
    })[valor];

  const exigeConfirmacao = (valor: AcaoPainel) => valor === "BAIXA";

  const executarAcao = async (
    validacao: ValidacaoTransacaoEntrada[] = [],
    propagarErro = false,
  ) => {
    if (!projetoId || !funcionarioId || !funcionario || !estoqueId) {
      toast.error("Selecione o funcionário e o equipamento.");
      return;
    }

    const item = acao === "APROPRIAR" ? estoqueSelecionado : itemDevolucao;
    if (!item) return;
    const quantidadeNumero =
      item.equipamento.tipo_controle === "INDIVIDUAL" ? 1 : Number(quantidade);
    if (!Number.isInteger(quantidadeNumero) || quantidadeNumero <= 0) {
      toast.error("Informe uma quantidade inteira maior que zero.");
      return;
    }
    const equipeAlmoxarifado = almoxarifadoId();
    if (!equipeAlmoxarifado) {
      toast.error("A equipe Almoxarifado não foi encontrada neste projeto.");
      return;
    }
    if (acao === "SINALIZAR_MANUTENCAO" && !manutencaoId()) {
      toast.error("A equipe Manutenção não foi encontrada neste projeto.");
      return;
    }
    if (
      acao === "TRANSFERIR" &&
      (!destinoFuncionarioId || destinoFuncionarioId === funcionarioId)
    ) {
      toast.error("Selecione um funcionário de destino diferente do atual.");
      return;
    }

    const movimentoValidavel: RascunhoMovimentacaoValidavel =
      acao === "APROPRIAR"
        ? {
            projeto_id: projetoId,
            tipo: "SAIDA",
            tipo_origem: "EQUIPE",
            origem_id: equipeAlmoxarifado,
            tipo_destino: "FUNCIONARIO",
            destino_id: funcionarioId,
          }
        : acao === "TRANSFERIR"
          ? {
              projeto_id: projetoId,
              tipo: "TRANSFERENCIA",
              tipo_origem: "FUNCIONARIO",
              origem_id: funcionarioId,
              tipo_destino: "FUNCIONARIO",
              destino_id: destinoFuncionarioId!,
            }
          : {
              projeto_id: projetoId,
              tipo: "DEVOLUCAO",
              tipo_origem: "FUNCIONARIO",
              origem_id: funcionarioId,
              tipo_destino: "EQUIPE",
              destino_id: equipeAlmoxarifado,
            };

    // A devolução comum já é uma operação de encerramento da posse do funcionário.
    // Ela não deve exigir PIN/facial; as validações continuam obrigatórias para
    // apropriação, transferência, manutenção, baixa e devolução ao fornecedor.
    if (validacao.length === 0 && acao !== "DEVOLVER") {
      const requisitos = await obterRequisitosValidacaoTransacao(movimentoValidavel);
      if (requisitos.length > 0) {
        setMovimentoPendente(movimentoValidavel);
        setRequisitosValidacao(requisitos);
        setDialogValidacao(true);
        return;
      }
    }

    if (salvamentoEmAndamentoRef.current) return;
    salvamentoEmAndamentoRef.current = true;
    setSalvando(true);
    try {
      const estado = await estadoEquipamentosRepo.calcular(projetoId, estoqueId);
      const observacaoInformada = observacoes.trim();
      const data = new Date().toISOString().slice(0, 10);
      const salvarMovimentacao = (
        dadosMovimentacao: Parameters<typeof movimentacoesEquipamentosRepo.salvar>[0],
      ) => movimentacoesEquipamentosRepo.salvar(dadosMovimentacao);

      if (acao === "APROPRIAR") {
        if (estado.disponivel < quantidadeNumero)
          throw new Error(`Quantidade disponível: ${estado.disponivel}.`);
        await salvarMovimentacao({
          projeto_id: projetoId,
          estoque_equipamento_id: estoqueId,
          tipo: "SAIDA",
          quantidade: quantidadeNumero,
          tipo_origem: "EQUIPE",
          origem_id: equipeAlmoxarifado,
          tipo_destino: "FUNCIONARIO",
          destino_id: funcionarioId,
          data,
          referencia_documento: null,
          observacoes: observacaoInformada || "Apropriação realizada pelo Painel de Atendimento.",
          validacao,
        });
        toast.success(`Equipamento apropriado para ${funcionario.nome}.`);
      } else {
        const atual = estado.funcionarios.get(funcionarioId) ?? 0;
        if (atual < quantidadeNumero)
          throw new Error(`Quantidade apropriada atualmente: ${atual}.`);
        if (acao === "SINALIZAR_MANUTENCAO" && estado.manutencao > 0) {
          throw new Error(
            "Este registro já possui quantidade sinalizada para manutenção. Conclua o fluxo de manutenção antes de sinalizar novamente.",
          );
        }

        if (acao === "DEVOLVER") {
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "DEVOLUCAO",
            quantidade: quantidadeNumero,
            tipo_origem: "FUNCIONARIO",
            origem_id: funcionarioId,
            tipo_destino: "EQUIPE",
            destino_id: equipeAlmoxarifado,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada || "Desapropriação realizada pelo Painel de Atendimento.",
            validacao,
          });
          toast.success("Equipamento devolvido ao Almoxarifado.");
        } else if (acao === "TRANSFERIR") {
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "TRANSFERENCIA",
            quantidade: quantidadeNumero,
            tipo_origem: "FUNCIONARIO",
            origem_id: funcionarioId,
            tipo_destino: "FUNCIONARIO",
            destino_id: destinoFuncionarioId!,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada || "Transferência realizada pelo Painel de Atendimento.",
            validacao,
          });
          toast.success("Equipamento transferido com sucesso.");
        } else if (acao === "SINALIZAR_MANUTENCAO") {
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "DEVOLUCAO",
            quantidade: quantidadeNumero,
            tipo_origem: "FUNCIONARIO",
            origem_id: funcionarioId,
            tipo_destino: "EQUIPE",
            destino_id: equipeAlmoxarifado,
            data,
            referencia_documento: null,
            observacoes: observacaoInformada || "Devolução para sinalização de manutenção.",
            validacao,
          });
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "SINALIZAR_MANUTENCAO",
            quantidade: quantidadeNumero,
            tipo_origem: "EQUIPE",
            origem_id: equipeAlmoxarifado,
            tipo_destino: "EQUIPE",
            destino_id: manutencaoId()!,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada || "Sinalização para manutenção pelo Painel de Atendimento.",
          });
          toast.success("Equipamento devolvido e sinalizado para manutenção.");
        } else if (acao === "DEVOLVER_FORNECEDOR") {
          if (item.estoque.vinculo === "PROPRIO") {
            throw new Error("Equipamentos próprios devem seguir o fluxo de baixa definitiva.");
          }
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "DEVOLUCAO",
            quantidade: quantidadeNumero,
            tipo_origem: "FUNCIONARIO",
            origem_id: funcionarioId,
            tipo_destino: "EQUIPE",
            destino_id: equipeAlmoxarifado,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada || "Devolução ao Almoxarifado para retorno ao fornecedor.",
            validacao,
          });
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "DEVOLUCAO_FORNECEDOR",
            quantidade: quantidadeNumero,
            tipo_origem: "EQUIPE",
            origem_id: equipeAlmoxarifado,
            tipo_destino: "EMPRESA",
            destino_id: item.estoque.empresa_id,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada ||
              "Devolução ao fornecedor realizada pelo Painel de Atendimento.",
          });
          toast.success("Equipamento devolvido ao fornecedor.");
        } else {
          if (item.estoque.vinculo !== "PROPRIO") {
            throw new Error(
              "Equipamentos alugados ou emprestados devem ser devolvidos ao fornecedor.",
            );
          }
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "DEVOLUCAO",
            quantidade: quantidadeNumero,
            tipo_origem: "FUNCIONARIO",
            origem_id: funcionarioId,
            tipo_destino: "EQUIPE",
            destino_id: equipeAlmoxarifado,
            data,
            referencia_documento: null,
            observacoes: observacaoInformada || "Devolução para baixa definitiva.",
            validacao,
          });
          await salvarMovimentacao({
            projeto_id: projetoId,
            estoque_equipamento_id: estoqueId,
            tipo: "BAIXA",
            quantidade: quantidadeNumero,
            tipo_origem: "EQUIPE",
            origem_id: equipeAlmoxarifado,
            tipo_destino: "EMPRESA",
            destino_id: item.estoque.empresa_id,
            data,
            referencia_documento: null,
            observacoes:
              observacaoInformada || "Baixa definitiva realizada pelo Painel de Atendimento.",
          });
          toast.success("Equipamento devolvido e baixado definitivamente.");
        }
      }
      setDialogAcao(false);
      setDialogConfirmacao(false);
    } catch (error) {
      if (propagarErro) throw error;
      toast.error(
        error instanceof Error ? error.message : "Não foi possível concluir o atendimento.",
      );
    } finally {
      salvamentoEmAndamentoRef.current = false;
      setSalvando(false);
    }
  };

  const salvarAcao = async () => {
    if (!projetoId || !funcionarioId || !funcionario || !estoqueId) {
      toast.error("Selecione o funcionário e o equipamento.");
      return;
    }
    const item = acao === "APROPRIAR" ? estoqueSelecionado : itemDevolucao;
    if (!item) return;
    const quantidadeNumero =
      item.equipamento.tipo_controle === "INDIVIDUAL" ? 1 : Number(quantidade);
    if (!Number.isInteger(quantidadeNumero) || quantidadeNumero <= 0) {
      toast.error("Informe uma quantidade inteira maior que zero.");
      return;
    }
    const equipeAlmoxarifado = almoxarifadoId();
    if (!equipeAlmoxarifado) {
      toast.error("A equipe Almoxarifado não foi encontrada neste projeto.");
      return;
    }
    if (exigeConfirmacao(acao)) {
      setDialogConfirmacao(true);
      return;
    }
    await executarAcao();
  };

  if (!projetoId)
    return (
      <p className="text-sm text-muted-foreground">Selecione um projeto para abrir o painel.</p>
    );
  if (!dados)
    return <p className="text-sm text-muted-foreground">Carregando painel de apropriações…</p>;

  return (
    <div className="space-y-4 text-[15px] lg:space-y-3 lg:text-base">
      <header className="flex items-center gap-2 border-b pb-2">
        <ClipboardSignature className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Painel de apropriações
        </h1>
      </header>

      {dados.errosEstado.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="space-y-2 p-4">
            <p className="font-semibold text-destructive">
              Existem registros com histórico de movimentações inconsistente
            </p>
            <p className="text-sm">
              Estes equipamentos foram retirados da consulta até o histórico ser corrigido:
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {dados.errosEstado.map((erro) => (
                <li key={erro.estoqueId}>
                  <span className="font-medium">{erro.equipamentoNome}</span>: {erro.mensagem}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Tabs value={modo} onValueChange={(value) => setModo(value as ModoPainel)} className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border bg-card p-1 shadow-sm">
          <TabsTrigger
            value="ATENDIMENTO"
            className="gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md data-[state=active]:shadow-primary/25 sm:text-base lg:text-lg"
          >
            <UserRound className="size-4 sm:size-5" aria-hidden="true" />
            Atendimento ao funcionário
          </TabsTrigger>
          <TabsTrigger
            value="CONSULTA"
            className="gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md data-[state=active]:shadow-primary/25 sm:text-base lg:text-lg"
          >
            <Search className="size-4 sm:size-5" aria-hidden="true" />
            Consulta de equipamento
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {modo === "ATENDIMENTO" && (
        <Card className="border-l-4 border-l-primary shadow-sm">
          <CardHeader className="border-b bg-muted/20 pb-2">
            <div className="flex items-center gap-2">
              <UserRound className="size-4 text-primary" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold lg:text-lg">Funcionário atendido</h2>
                <p className="text-sm text-muted-foreground lg:text-base">
                  Selecione uma pessoa para consultar ou atualizar a ficha.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 p-3">
            <Combobox
              opcoes={dados.funcionarios.map((item) => ({
                value: item.id,
                label: item.nome,
                hint: [
                  item.matricula && `Matrícula: ${item.matricula}`,
                  item.cpf && `CPF: ${formatarCpf(item.cpf)}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
              value={funcionarioId}
              onChange={setFuncionarioId}
              placeholder="Pesquisar funcionário…"
              vazio="Nenhum funcionário ativo encontrado."
            />
            {funcionario && (
              <div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <p className="text-sm text-muted-foreground">Nome</p>
                  <p className="text-base font-semibold lg:text-lg">{funcionario.nome}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">CPF</p>
                  <p className="text-base font-medium lg:text-lg">
                    {formatarCpf(funcionario.cpf) || "Não informado"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Matrícula / função</p>
                  <p className="text-base font-medium lg:text-lg">
                    {[funcionario.matricula, funcionario.funcao].filter(Boolean).join(" · ") ||
                      "Não informado"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Equipe</p>
                  <p className="text-base font-medium lg:text-lg">
                    {equipe?.nome ?? "Sem equipe definida"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Empresa</p>
                  <p className="text-base font-medium lg:text-lg">
                    {dados.empresas.find((item) => item.id === funcionario.empresa_id)?.nome ??
                      "Não informada"}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {modo === "CONSULTA" && (
        <Card className="border-l-4 border-l-amber-500 shadow-sm">
          <CardHeader className="border-b bg-muted/20 pb-2">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-primary" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold lg:text-lg">
                  Consultar posse de equipamento
                </h2>
                <p className="text-sm text-muted-foreground lg:text-base">
                  Pesquise por nome, marca, modelo, patrimônio, identificação, serial ou
                  funcionário.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={buscaEquipamento}
                onChange={(event) => setBuscaEquipamento(event.target.value)}
                className="h-11 pl-9 text-base lg:h-12 lg:text-lg"
                placeholder="Ex.: furadeira, patrimônio, serial ou nome do funcionário"
                aria-label="Pesquisar equipamentos e responsáveis"
              />
            </div>
            {!buscaEquipamento.trim() ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                Digite pelo menos uma informação para consultar quem está em posse.
              </p>
            ) : consultasFiltradas.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                Nenhum equipamento ou responsável corresponde à pesquisa.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-medium text-muted-foreground">
                  {consultasFiltradas.length} registro(s) encontrado(s)
                </p>
                {consultasFiltradas.map((item) => (
                  <div
                    key={item.estoque.id}
                    className="rounded-xl border border-l-4 border-l-sky-500 bg-card p-3 shadow-sm"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <p className="break-words text-base font-semibold lg:text-lg">
                          {item.equipamento.nome}
                        </p>
                        <p className="mt-1 break-words text-base text-muted-foreground">
                          {[item.equipamento.marca, item.equipamento.modelo]
                            .filter(Boolean)
                            .join(" · ") || "Sem marca ou modelo"}
                        </p>
                        <p className="mt-2 break-words text-sm text-muted-foreground">
                          {item.identificacao}
                          {item.estoque.patrimonio && item.identificacao !== item.estoque.patrimonio
                            ? ` · Patrimônio: ${item.estoque.patrimonio}`
                            : ""}
                          {item.estoque.serial && item.identificacao !== item.estoque.serial
                            ? ` · Serial: ${item.estoque.serial}`
                            : ""}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <Badge variant="outline">
                            Equipe proprietária:{" "}
                            {origemEquipamento(item.estoque, dados.equipes, dados.empresas).equipe}
                          </Badge>
                          <Badge variant="outline">
                            Proprietário:{" "}
                            {origemEquipamento(item.estoque, dados.equipes, dados.empresas).empresa}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs">
                        <Badge variant={item.proprietarios.length ? "default" : "outline"}>
                          {item.proprietarios.length ? "Em posse" : situacaoConsulta(item)}
                        </Badge>
                        <Badge variant="outline">Disponível: {num(item.disponivel)}</Badge>
                        {item.manutencao > 0 && (
                          <Badge variant="outline">Manutenção: {num(item.manutencao)}</Badge>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 border-t pt-3">
                      <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                        Responsável atual
                      </p>
                      {item.proprietarios.length === 0 ? (
                        <p className="mt-2 text-base text-muted-foreground">
                          Nenhum funcionário possui este equipamento no momento.
                        </p>
                      ) : (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {item.proprietarios.map((proprietario) => (
                            <div
                              key={proprietario.id}
                              className="flex min-w-0 items-start justify-between gap-3 rounded-lg border-l-2 border-l-emerald-500 bg-muted/30 p-3"
                            >
                              <div className="min-w-0">
                                <p className="break-words text-base font-medium">
                                  {proprietario.nome}
                                  {!proprietario.ativo && (
                                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                                      (inativo)
                                    </span>
                                  )}
                                </p>
                                {proprietario.matricula && (
                                  <p className="mt-0.5 text-sm text-muted-foreground">
                                    Matrícula: {proprietario.matricula}
                                  </p>
                                )}
                                <p className="mt-1 text-xs text-foreground">
                                  <span className="font-semibold">Equipe:</span> {proprietario.equipe}
                                  <span className="mx-1 text-muted-foreground">·</span>
                                  <span className="font-semibold">Empresa:</span> {proprietario.empresa}
                                </p>
                              </div>
                              <span className="shrink-0 text-sm font-semibold">
                                {num(proprietario.quantidade)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3">
                      <p className="text-sm text-muted-foreground">
                        {item.ultimasMovimentacoes.length
                          ? `${item.ultimasMovimentacoes.length} últimas movimentações disponíveis`
                          : "Nenhuma movimentação registrada"}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="shrink-0 gap-1.5"
                        onClick={() => setMovimentacoesSelecionadas(item)}
                      >
                        <History className="size-4" aria-hidden="true" />
                        Ver movimentações
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {modo === "ATENDIMENTO" &&
        (funcionario ? (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <Resumo
                label="Itens vinculados"
                valor={dados.itens.length}
                icon={<PackageCheck className="size-4" />}
                accentClassName="border-l-primary"
              />
              <Resumo
                label="Quantidade em uso"
                valor={dados.itens.reduce((total, item) => total + item.quantidade, 0)}
                icon={<UserRound className="size-4" />}
                accentClassName="border-l-emerald-500"
              />
              <Resumo
                label="Unidades disponíveis"
                valor={dados.disponiveis.reduce((total, item) => total + item.disponivel, 0)}
                icon={<UserRoundPlus className="size-4" />}
                accentClassName="border-l-amber-500"
              />
            </div>
            <Card className="border-l-4 border-l-emerald-500 shadow-sm">
              <CardHeader className="flex flex-col gap-2 border-b bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold lg:text-lg">Ficha de atendimento</h2>
                  <p className="text-sm text-muted-foreground lg:text-base">
                    Equipamentos atualmente vinculados a este funcionário.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      imprimirAtendimento(
                        funcionario,
                        equipe?.nome ?? "Sem equipe",
                        dados.itens,
                        dados.equipes,
                        dados.empresas,
                      )
                    }
                  >
                    <FileDown className="mr-2 size-4" />
                    Imprimir / PDF
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    className="bg-primary px-5 text-base font-bold shadow-md shadow-primary/25 hover:bg-primary/90"
                    onClick={abrirApropriacao}
                  >
                    <UserRoundPlus className="mr-2 size-4" />
                    Apropriar
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 p-0">
                {dados.itens.length > 0 && (
                  <div className="border-b bg-muted/10 p-4">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        value={buscaFicha}
                        onChange={(event) => setBuscaFicha(event.target.value)}
                        className="h-11 pl-9 text-base"
                        placeholder="Filtrar por equipamento, marca, modelo ou identificação"
                        aria-label="Filtrar ficha de equipamentos"
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Exibindo {itensFiltrados.length} de {dados.itens.length} equipamento(s)
                      {buscaFicha.trim() ? " conforme o filtro atual" : " vinculados"}.
                    </p>
                  </div>
                )}
                {dados.itens.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhum equipamento apropriado para este funcionário.
                  </div>
                ) : itensFiltrados.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhum equipamento corresponde ao filtro informado.
                  </div>
                ) : (
                  <div className="md:overflow-x-auto">
                    <table className="hidden w-full min-w-[720px] text-base md:table">
                      <thead className="bg-muted/30 text-left text-sm uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">Equipamento</th>
                          <th className="px-3 py-2">Identificação</th>
                          <th className="px-3 py-2">Origem</th>
                          <th className="px-3 py-2 text-right">Quantidade</th>
                          <th className="px-3 py-2 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {itensFiltrados.map((item) => (
                          <tr key={item.estoque.id} className="hover:bg-muted/20">
                            <td className="px-3 py-2">
                              <p className="font-semibold">{item.equipamento.nome}</p>
                              <p className="text-sm text-muted-foreground">
                                {referenciasEquipamento(item)}
                              </p>
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              <div>{item.identificacao}</div>
                              <div className="mt-1 text-xs">
                                {referenciasFisicas(item.estoque, item.identificacao)}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <p className="font-medium">
                                {
                                  origemEquipamento(item.estoque, dados.equipes, dados.empresas)
                                    .equipe
                                }
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {
                                  origemEquipamento(item.estoque, dados.equipes, dados.empresas)
                                    .empresa
                                }
                              </p>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {num(item.quantidade)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() => abrirDevolucao(item)}
                                >
                                  <UserRoundMinus className="mr-1.5 size-4" />
                                  Desapropriar
                                </Button>
                                <DropdownMenu
                                  open={menuOpcoesAberto === item.estoque.id}
                                  onOpenChange={(open) =>
                                    setMenuOpcoesAberto(open ? item.estoque.id : null)
                                  }
                                >
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="gap-1"
                                    >
                                      Opções
                                      <ChevronDown className="size-4" aria-hidden="true" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-64">
                                    <DropdownMenuItem
                                      onSelect={() => abrirAcaoAdicional(item, "TRANSFERIR")}
                                    >
                                      <ArrowRightLeft className="size-4" />
                                      Transferir para funcionário
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onSelect={() =>
                                        abrirAcaoAdicional(item, "SINALIZAR_MANUTENCAO")
                                      }
                                    >
                                      <Wrench className="size-4" />
                                      Sinalizar para manutenção
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {item.estoque.vinculo === "PROPRIO" ? (
                                      <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onSelect={() => abrirAcaoAdicional(item, "BAIXA")}
                                      >
                                        <Ban className="size-4" />
                                        Baixa definitiva
                                      </DropdownMenuItem>
                                    ) : (
                                      <DropdownMenuItem
                                        className="text-rose-700 focus:text-rose-700"
                                        onSelect={() =>
                                          abrirAcaoAdicional(item, "DEVOLVER_FORNECEDOR")
                                        }
                                      >
                                        <PackageX className="size-4" />
                                        Devolver ao fornecedor
                                      </DropdownMenuItem>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="space-y-3 p-3 md:hidden">
                      {itensFiltrados.map((item) => {
                        const origem = origemEquipamento(
                          item.estoque,
                          dados.equipes,
                          dados.empresas,
                        );
                        return (
                          <article
                            key={item.estoque.id}
                            className="rounded-xl border bg-card p-4 shadow-sm"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="break-words text-base font-semibold">
                                  {item.equipamento.nome}
                                </h3>
                                <p className="mt-1 break-words text-sm text-muted-foreground">
                                  {referenciasEquipamento(item)}
                                </p>
                              </div>
                              <Badge className="shrink-0">Qtd. {num(item.quantidade)}</Badge>
                            </div>
                            <dl className="mt-4 grid gap-3 text-sm">
                              <div>
                                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  Identificação
                                </dt>
                                <dd className="mt-1 break-words font-medium">
                                  {referenciasFisicas(item.estoque, item.identificacao)}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  Origem do equipamento
                                </dt>
                                <dd className="mt-1 break-words">
                                  <span className="font-medium">{origem.equipe}</span>
                                  <span className="text-muted-foreground"> · {origem.empresa}</span>
                                </dd>
                              </div>
                            </dl>
                            <div className="mt-4 grid gap-2 sm:grid-cols-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => abrirDevolucao(item)}
                              >
                                <UserRoundMinus className="mr-1.5 size-4" />
                                Desapropriar
                              </Button>
                              <DropdownMenu
                                open={menuOpcoesAberto === item.estoque.id}
                                onOpenChange={(open) =>
                                  setMenuOpcoesAberto(open ? item.estoque.id : null)
                                }
                              >
                                <DropdownMenuTrigger asChild>
                                  <Button type="button" variant="outline" className="w-full gap-1">
                                    Mais ações
                                    <ChevronDown className="size-4" aria-hidden="true" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-64">
                                  <DropdownMenuItem
                                    onSelect={() => abrirAcaoAdicional(item, "TRANSFERIR")}
                                  >
                                    <ArrowRightLeft className="size-4" />
                                    Transferir para funcionário
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      abrirAcaoAdicional(item, "SINALIZAR_MANUTENCAO")
                                    }
                                  >
                                    <Wrench className="size-4" />
                                    Sinalizar para manutenção
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  {item.estoque.vinculo === "PROPRIO" ? (
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive"
                                      onSelect={() => abrirAcaoAdicional(item, "BAIXA")}
                                    >
                                      <Ban className="size-4" />
                                      Baixa definitiva
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem
                                      className="text-rose-700 focus:text-rose-700"
                                      onSelect={() =>
                                        abrirAcaoAdicional(item, "DEVOLVER_FORNECEDOR")
                                      }
                                    >
                                      <PackageX className="size-4" />
                                      Devolver ao fornecedor
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="p-10 text-center">
              <UserRound className="mx-auto size-10 text-muted-foreground/50" />
              <p className="mt-3 font-medium">
                Selecione um funcionário para iniciar o atendimento
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                A ficha, os equipamentos e as ações aparecerão nesta área.
              </p>
            </CardContent>
          </Card>
        ))}

      <ValidarTransacaoDialog
        open={dialogValidacao}
        movimento={movimentoPendente}
        requisitos={requisitosValidacao}
        salvando={salvando}
        onOpenChange={(open) => {
          setDialogValidacao(open);
          if (!open) {
            setMovimentoPendente(null);
            setRequisitosValidacao([]);
          }
        }}
        onConfirm={async (validacao) => {
          await executarAcao(validacao, true);
          setDialogValidacao(false);
          setMovimentoPendente(null);
          setRequisitosValidacao([]);
        }}
      />

      <Dialog
        open={Boolean(movimentacoesSelecionadas)}
        onOpenChange={(open) => !open && setMovimentacoesSelecionadas(null)}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="size-5 text-primary" aria-hidden="true" />
              Últimas movimentações
            </DialogTitle>
            {movimentacoesSelecionadas && (
              <p className="text-sm text-muted-foreground">
                {movimentacoesSelecionadas.equipamento.nome} · {movimentacoesSelecionadas.identificacao}
              </p>
            )}
          </DialogHeader>
          {!movimentacoesSelecionadas?.ultimasMovimentacoes.length ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Nenhuma movimentação registrada para este equipamento.
            </p>
          ) : (
            <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              {movimentacoesSelecionadas.ultimasMovimentacoes.map((movimento) => (
                <article key={movimento.id} className="rounded-lg border bg-muted/10 p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{movimento.tipo}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Data da movimentação: {new Date(movimento.data).toLocaleDateString("pt-BR")}
                        {movimento.criadoEm && ` · Registrada em ${new Date(movimento.criadoEm).toLocaleString("pt-BR")}`}
                      </p>
                    </div>
                    <Badge variant="outline">Quantidade: {num(movimento.quantidade)}</Badge>
                  </div>
                  <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div className="rounded-md bg-muted/30 p-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Origem</p>
                      <p className="mt-1 font-medium">{movimento.origem}</p>
                    </div>
                    <div className="rounded-md bg-muted/30 p-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Destino</p>
                      <p className="mt-1 font-medium">{movimento.destino}</p>
                    </div>
                  </div>
                  {movimento.referenciaDocumento && (
                    <p className="mt-3 text-sm">
                      <span className="font-semibold">Documento:</span> {movimento.referenciaDocumento}
                    </p>
                  )}
                  <div className="mt-3 rounded-md border bg-background p-3 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Observações</p>
                    <p className="mt-1 whitespace-pre-wrap break-words">
                      {movimento.observacoes || "Nenhuma observação registrada."}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMovimentacoesSelecionadas(null)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogAcao} onOpenChange={(open) => !salvando && setDialogAcao(open)}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-4xl lg:max-w-5xl xl:max-w-6xl">
          <DialogHeader>
            <DialogTitle>{descricaoAcao(acao)}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-lg border bg-muted/20 p-3 text-sm">
              <span className="text-muted-foreground">Funcionário: </span>
              <strong>{funcionario?.nome}</strong>
            </div>
            {acao === "APROPRIAR" ? (
              <div className="space-y-2">
                <Label>Equipamento disponível</Label>
                <div className="rounded-xl border-2 border-primary/35 bg-primary/[0.045] p-3 shadow-sm ring-1 ring-primary/10">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div>
                      <Label className="text-base font-bold text-foreground">
                        Equipamento disponível
                      </Label>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Pesquise por nome, marca, modelo ou identificador físico.
                      </p>
                    </div>
                    <Badge className="shrink-0 bg-primary text-primary-foreground">
                      Obrigatório
                    </Badge>
                  </div>
                  <Combobox
                    className="h-12 border-primary/40 bg-background text-base font-semibold text-foreground shadow-sm data-[placeholder]:text-muted-foreground"
                    opcoes={dados.disponiveis.map((item) => ({
                      value: item.estoque.id,
                      label: `${item.equipamento.nome} · ${origemEquipamento(item.estoque, dados.equipes, dados.empresas).equipe} · disponível: ${item.disponivel}`,
                      hint: [
                        referenciasEquipamento(item),
                        origemEquipamento(item.estoque, dados.equipes, dados.empresas).texto,
                        referenciasFisicas(item.estoque, item.identificacao),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }))}
                    value={estoqueId}
                    onChange={setEstoqueId}
                    placeholder="Selecionar equipamento…"
                    vazio="Nenhum equipamento disponível."
                  />
                  {estoqueSelecionado && (
                    <div className="mt-3 rounded-lg border border-primary/20 bg-background px-3 py-2 text-sm">
                      <p className="font-semibold text-foreground">
                        {estoqueSelecionado.equipamento.nome}
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        {referenciasEquipamento(estoqueSelecionado)}
                      </p>
                      <p className="mt-1 text-sm font-medium text-foreground">
                        {
                          origemEquipamento(
                            estoqueSelecionado.estoque,
                            dados.equipes,
                            dados.empresas,
                          ).texto
                        }
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {referenciasFisicas(
                          estoqueSelecionado.estoque,
                          estoqueSelecionado.identificacao,
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                <p className="font-medium">{itemDevolucao?.equipamento.nome}</p>
                <p className="text-muted-foreground">{itemDevolucao?.identificacao}</p>
                {itemDevolucao && (
                  <p className="mt-1 text-xs font-medium text-foreground">
                    {origemEquipamento(itemDevolucao.estoque, dados.equipes, dados.empresas).texto}
                  </p>
                )}
              </div>
            )}
            {acao === "TRANSFERIR" && (
              <div className="space-y-2">
                <Label>Funcionário de destino</Label>
                <Combobox
                  opcoes={dados.funcionarios
                    .filter((item) => item.id !== funcionarioId)
                    .map((item) => ({
                      value: item.id,
                      label: item.nome,
                      hint: [
                        item.matricula && `Matrícula: ${item.matricula}`,
                        item.cpf && `CPF: ${formatarCpf(item.cpf)}`,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }))}
                  value={destinoFuncionarioId}
                  onChange={setDestinoFuncionarioId}
                  placeholder="Pesquisar funcionário de destino…"
                  vazio="Nenhum outro funcionário ativo encontrado."
                />
              </div>
            )}
            {acao === "SINALIZAR_MANUTENCAO" && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                O sistema registrará a devolução ao Almoxarifado e, em seguida, a sinalização para a
                equipe Manutenção.
              </div>
            )}
            {acao === "DEVOLVER_FORNECEDOR" && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
                Como este equipamento não é próprio, ele será devolvido ao Almoxarifado e depois ao
                proprietário cadastrado. Essa operação não registra baixa definitiva.
              </div>
            )}
            {acao === "BAIXA" && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                A baixa é definitiva: a quantidade será retirada do saldo físico após a devolução ao
                Almoxarifado e não poderá ser recuperada por uma simples desapropriação.
              </div>
            )}
            {estoqueSelecionado?.equipamento.tipo_controle === "QUANTITATIVO" ||
            itemDevolucao?.equipamento.tipo_controle === "QUANTITATIVO" ? (
              <div className="space-y-2">
                <Label>Quantidade</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  max={
                    acao === "APROPRIAR"
                      ? estoqueSelecionado?.disponivel
                      : itemDevolucao?.quantidade
                  }
                  value={quantidade}
                  onChange={(event) => setQuantidade(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Informe a quantidade desta operação.
                </p>
              </div>
            ) : null}
            {acao !== "APROPRIAR" && (
              <div className="space-y-2">
                <Label htmlFor="observacoes-painel">Observações</Label>
                <Textarea
                  id="observacoes-painel"
                  value={observacoes}
                  onChange={(event) => setObservacoes(event.target.value)}
                  placeholder="Informe motivo, condição do equipamento ou outras observações…"
                  className="min-h-24 text-base"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogAcao(false)}
              disabled={salvando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void salvarAcao()}
              disabled={salvando || !estoqueId || (acao === "TRANSFERIR" && !destinoFuncionarioId)}
            >
              {salvando
                ? "Registrando…"
                : acao === "APROPRIAR"
                  ? "Confirmar apropriação"
                  : `Continuar: ${descricaoAcao(acao).toLowerCase()}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogConfirmacao}
        onOpenChange={(open) => !salvando && setDialogConfirmacao(open)}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ban className="size-5 text-destructive" aria-hidden="true" />
              Confirmar {descricaoAcao(acao).toLowerCase()}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>
              Esta ação altera a posse e será registrada no histórico do equipamento. Confirme
              somente depois de revisar a quantidade e as observações.
            </p>
            {acao === "BAIXA" && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 font-semibold text-destructive">
                Atenção: a baixa definitiva reduz o saldo físico e não é desfeita por uma simples
                devolução.
              </p>
            )}
            {acao === "SINALIZAR_MANUTENCAO" && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
                Serão criados dois registros: devolução ao Almoxarifado e sinalização para
                Manutenção.
              </p>
            )}
            {acao === "DEVOLVER_FORNECEDOR" && (
              <p className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-rose-950">
                Serão criados dois registros: devolução ao Almoxarifado e devolução ao proprietário
                do equipamento.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogConfirmacao(false)}
              disabled={salvando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={acao === "BAIXA" ? "destructive" : "default"}
              onClick={() => void executarAcao()}
              disabled={salvando}
            >
              {salvando ? "Registrando…" : "Confirmar e registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Resumo({
  label,
  valor,
  icon,
  accentClassName,
}: {
  label: string;
  valor: number;
  icon: ReactNode;
  accentClassName: string;
}) {
  return (
    <Card className={`border-l-4 ${accentClassName} shadow-sm`}>
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="mt-1 text-2xl font-bold">{num(valor)}</p>
        </div>
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}

function referenciasEquipamento(item: Pick<ItemPainel, "equipamento">): string {
  return (
    [item.equipamento.marca, item.equipamento.modelo].filter(Boolean).join(" · ") ||
    "Marca/modelo não informados"
  );
}

function referenciasFisicas(estoque: EstoqueEquipamento, identificacao: string): string {
  return (
    [
      identificacao !== "Sem identificação" ? `Identificação: ${identificacao}` : null,
      estoque.patrimonio ? `Patrimônio: ${estoque.patrimonio}` : null,
      estoque.serial ? `Serial: ${estoque.serial}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Sem identificadores físicos"
  );
}

function origemEquipamento(
  estoque: EstoqueEquipamento,
  equipes: Equipe[],
  empresas: Empresa[],
): { equipe: string; empresa: string; texto: string } {
  const equipe = equipes.find((item) => item.id === estoque.equipe_id)?.nome ?? "Projeto inteiro";
  const empresa =
    empresas.find((item) => item.id === estoque.empresa_id)?.nome ?? "Proprietário não localizado";
  return {
    equipe,
    empresa,
    texto: `Equipe proprietária: ${equipe} · Proprietário: ${empresa} · Vínculo: ${estoque.vinculo}`,
  };
}

function normalizarBusca(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

function situacaoConsulta(item: ConsultaPosse): string {
  if (item.manutencao > 0) return "Em manutenção";
  if (item.disponivel > 0) return "No Almoxarifado";
  return "Sem saldo disponível";
}

function escapar(valor: unknown): string {
  return String(valor ?? "—")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function imprimirAtendimento(
  funcionario: Funcionario,
  equipe: string,
  itens: ItemPainel[],
  equipes: Equipe[],
  empresas: Empresa[],
) {
  const janela = window.open("", "_blank", "width=1000,height=800");
  if (!janela) {
    toast.error("O navegador bloqueou a janela de impressão.");
    return;
  }
  const linhas = itens.length
    ? itens
        .map(
          (item) =>
            `<tr><td>${escapar(item.equipamento.nome)}</td><td>${escapar(item.identificacao)}</td><td>${escapar(origemEquipamento(item.estoque, equipes, empresas).equipe)}</td><td>${escapar(origemEquipamento(item.estoque, equipes, empresas).empresa)}</td><td>${escapar(item.quantidade)}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="5">Nenhum equipamento apropriado.</td></tr>`;
  janela.document.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Atendimento de equipamentos — ${escapar(funcionario.nome)}</title><style>@page{size:A4 portrait;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172b3a;font-size:12px;margin:0}.topo{border-bottom:3px solid #17324d;padding-bottom:12px;margin-bottom:18px}.marca{font-size:10px;font-weight:700;letter-spacing:1.5px;color:#17324d;text-transform:uppercase}h1{margin:5px 0;font-size:24px;color:#17324d}.dados{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px;margin-bottom:18px}.campo{border:1px solid #d9e0e7;border-radius:6px;padding:8px}.rotulo{display:block;color:#667788;font-size:9px;text-transform:uppercase;font-weight:700;margin-bottom:3px}table{width:100%;border-collapse:collapse}th{background:#17324d;color:white;text-align:left;padding:8px;font-size:10px;text-transform:uppercase}td{border-bottom:1px solid #d9e0e7;padding:8px;vertical-align:top}td:last-child,th:last-child{text-align:right}.assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:70px}.assinatura{border-top:1px solid #172b3a;text-align:center;padding-top:7px}.rodape{margin-top:30px;border-top:1px solid #d9e0e7;padding-top:8px;color:#667788;font-size:10px}@media print{.acoes{display:none}}</style></head><body><div class="acoes" style="text-align:right;margin-bottom:12px"><button onclick="window.print()">Imprimir / Salvar PDF</button></div><div class="topo"><div class="marca">ALMOXARIFADO · Atendimento de equipamentos</div><h1>Ficha de atendimento</h1><div>Emitido em ${escapar(new Date().toLocaleString("pt-BR"))}</div></div><div class="dados"><div class="campo"><span class="rotulo">Funcionário</span>${escapar(funcionario.nome)}</div><div class="campo"><span class="rotulo">CPF</span>${escapar(formatarCpf(funcionario.cpf) || "Não informado")}</div><div class="campo"><span class="rotulo">Equipe</span>${escapar(equipe)}</div></div><table><thead><tr><th>Equipamento</th><th>Identificação</th><th>Equipe proprietária</th><th>Proprietário</th><th>Quantidade</th></tr></thead><tbody>${linhas}</tbody></table><div class="assinaturas"><div class="assinatura">Funcionário atendido</div><div class="assinatura">Responsável pelo almoxarifado</div></div><div class="rodape">Documento emitido a partir do estado atual das apropriações do projeto.</div><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),300));</script></body></html>`,
  );
  janela.document.close();
  janela.focus();
}
