import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ClipboardCheck,
    ChevronLeft,
    ChevronRight,
    Download,
    PackageCheck,
    Search,
    ToolCase,
    UserCheck,
    UserRound,
    UserRoundPlus,
    UserRoundX,
    Wrench,
    type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Combobox } from "@/components/common/Combobox";
import { useLiveQuery } from "dexie-react-hooks";
import { getDB, uid } from "@/db/db";
import { useProjetoAtivoId } from "@/hooks/useAppData";
import { movimentacoesEquipamentosRepo } from "@/services/equipamentos/movimentacoes-repo";
import {
    criarContextoCalculoEstado,
    estadoEquipamentosRepo,
    type EstadoEstoqueEquipamento,
} from "@/services/equipamentos/estado-repo";
import type {
    Equipamento,
    EstoqueEquipamento,
    Funcionario,
} from "@/types";
import { num } from "@/utils/format";
import { HistoricoEquipamento } from "@/components/equipamentos/HistoricoEquipamento";
import { construirHistoricoEquipamento } from "@/services/equipamentos/historico";
import { gerarRelatorioEquipamento } from "@/services/equipamentos/relatorio-equipamento";
import { ValidarTransacaoDialog } from "@/components/equipamentos/ValidarTransacaoDialog";
import {
    obterRequisitosValidacaoTransacao,
    type RascunhoMovimentacaoValidavel,
    type RequisitoValidacaoTransacao,
} from "@/services/equipamentos/validacao-transacoes";
import type { ValidacaoTransacaoEntrada } from "@/types";

export const Route = createFileRoute("/app/apropriacoes")({
    ssr: false,
    component: ApropriacoesPage,
});

type RegistroStatus = "DISPONIVEL" | "EM_USO" | "MANUTENCAO";

type ApropriacaoVisual = {
    funcionario: Funcionario;
    quantidade: number;
};

type Registro = {
    estoque: EstoqueEquipamento;
    equipamento: Equipamento;
    estado: EstadoEstoqueEquipamento;
    responsavel: Funcionario | undefined;
    apropriacoes: ApropriacaoVisual[];
    status: RegistroStatus;
};

const REGISTROS_POR_PAGINA = 25;

function ApropriacoesPage() {
    const [projetoId] = useProjetoAtivoId();
    const [busca, setBusca] = useState("");
    const [filtroStatus, setFiltroStatus] = useState<"TODOS" | "LIVRES" | "EM_USO" | "MANUTENCAO">("TODOS");
    const [pagina, setPagina] = useState(0);
    const operacaoRef = useRef(false);
    const chaveOperacaoApropriacaoRef = useRef<string | null>(null);
    const [selecionado, setSelecionado] = useState<Registro | null>(null);
    const [dialogApropriar, setDialogApropriar] = useState(false);
    const [dialogDevolver, setDialogDevolver] = useState(false);
    const [alvoDevolucao, setAlvoDevolucao] = useState<Registro | null>(null);
    const [funcionarioId, setFuncionarioId] = useState<string | null>(null);
    const [funcionarioDevolucaoId, setFuncionarioDevolucaoId] = useState<string | null>(null);
    const [quantidadeOperacao, setQuantidadeOperacao] = useState("1");
    const [quantidadeDevolucao, setQuantidadeDevolucao] = useState("1");
    const [salvando, setSalvando] = useState(false);
    const [dialogValidacao, setDialogValidacao] = useState(false);
    const [movimentoPendente, setMovimentoPendente] = useState<RascunhoMovimentacaoValidavel | null>(null);
    const [requisitosValidacao, setRequisitosValidacao] = useState<RequisitoValidacaoTransacao[]>([]);
    const [acaoPendente, setAcaoPendente] = useState<"APROPRIAR" | "DEVOLVER" | null>(null);

    const dados = useLiveQuery(async () => {
        if (!projetoId) return null;

        const db = getDB();
        const [equipamentos, estoques, funcionarios, equipes, empresas, categorias, movimentacoes] = await Promise.all([
            db.equipamentos.where("projeto_id").equals(projetoId).toArray(),
            db.estoque_equipamentos.where("projeto_id").equals(projetoId).toArray(),
            db.funcionarios.where("projeto_id").equals(projetoId).toArray(),
            db.equipes.where("projeto_id").equals(projetoId).toArray(),
            db.empresas.where("projeto_id").equals(projetoId).toArray(),
            db.categorias_equipamentos.where("projeto_id").equals(projetoId).toArray(),
            db.movimentacoes_equipamentos.where("projeto_id").equals(projetoId).toArray(),
        ]);

        const equipamentosPorId = new Map(equipamentos.map((item) => [item.id, item]));
        const funcionariosMap = new Map(funcionarios.map((item) => [item.id, item]));
        const contextoEstado = criarContextoCalculoEstado({
            estoques,
            equipamentos,
            equipesProjeto: equipes,
            movimentacoes,
        });

        const errosEstado: Array<{ estoqueId: string; equipamentoNome: string; mensagem: string }> = [];

        const registros = await Promise.all(
            estoques
                .filter((estoque) => estoque.ativo !== false)
                .map(async (estoque) => {
                    const equipamento = equipamentosPorId.get(estoque.equipamento_id);
                    if (!equipamento) return null;

                    try {
                        const estado = await estadoEquipamentosRepo.calcular(projetoId, estoque.id, contextoEstado);
                        const apropriacoes = [...estado.funcionarios.entries()]
                            .filter(([, quantidade]) => quantidade > 0)
                            .map(([funcionarioId, quantidade]) => {
                                const funcionario = funcionariosMap.get(funcionarioId);
                                return funcionario ? { funcionario, quantidade } : null;
                            })
                            .filter((item): item is ApropriacaoVisual => item !== null)
                            .sort((a, b) => a.funcionario.nome.localeCompare(b.funcionario.nome));
                        const responsavel = apropriacoes[0]?.funcionario;
                        const status: RegistroStatus = estado.apropriado > 0
                            ? "EM_USO"
                            : estado.disponivel > 0
                                ? "DISPONIVEL"
                                : estado.manutencao > 0
                                    ? "MANUTENCAO"
                                    : "DISPONIVEL";

                        return {
                            estoque,
                            equipamento,
                            estado,
                            responsavel,
                            apropriacoes,
                            status,
                        } satisfies Registro;
                    } catch (error) {
                        errosEstado.push({
                            estoqueId: estoque.id,
                            equipamentoNome: equipamento.nome,
                            mensagem: error instanceof Error
                                ? error.message
                                : "Histórico de movimentações inconsistente.",
                        });
                        return null;
                    }
                }),
        );

        return {
            registros: registros.filter((item): item is Registro => item !== null),
            funcionarios,
            equipes,
            empresas,
            categorias,
            movimentacoes,
            movimentacoesPorEstoque: contextoEstado.movimentacoesPorEstoque,
            errosEstado,
        };
    }, [projetoId]);

    const registros = useMemo(() => {
        if (!dados) return [];
        const termo = busca.trim().toLowerCase();

        return dados.registros.filter((item) => {
            if (filtroStatus === "LIVRES" && item.status !== "DISPONIVEL") return false;
            if (filtroStatus === "EM_USO" && item.status !== "EM_USO") return false;
            if (filtroStatus === "MANUTENCAO" && item.status !== "MANUTENCAO") return false;

            if (!termo) return true;
            return [
                item.equipamento.nome,
                item.equipamento.marca,
                item.equipamento.modelo,
                item.estoque.patrimonio,
                item.estoque.identificacao,
                item.estoque.serial,
                dados.empresas.find((empresa) => empresa.id === item.estoque.empresa_id)?.nome,
                dados.equipes.find((equipe) => equipe.id === item.estoque.equipe_id)?.nome,
                item.apropriacoes.map((apropriacao) => apropriacao.funcionario.nome).join(" "),
            ]
                .join(" ")
                .toLowerCase()
                .includes(termo);
        });
    }, [dados, busca, filtroStatus]);

    const totalPaginas = Math.max(1, Math.ceil(registros.length / REGISTROS_POR_PAGINA));
    const paginaAtual = Math.min(pagina, totalPaginas - 1);
    const registrosVisiveis = useMemo(() => {
        const inicio = paginaAtual * REGISTROS_POR_PAGINA;
        return registros.slice(inicio, inicio + REGISTROS_POR_PAGINA);
    }, [registros, paginaAtual]);

    useEffect(() => {
        setPagina(0);
    }, [busca, filtroStatus]);

    const funcionariosOpcoes = useMemo(() => {
        if (!dados) return [];
        return dados.funcionarios
            .filter((funcionario) => funcionario.status === "ATIVO")
            .sort((a, b) => a.nome.localeCompare(b.nome))
            .map((funcionario) => ({
                value: funcionario.id,
                label: funcionario.nome,
                hint: [
                    funcionario.matricula,
                    dados.empresas.find((empresa) => empresa.id === funcionario.empresa_id)?.nome,
                    dados.equipes.find((equipe) => equipe.id === funcionario.equipe_raiz_id)?.nome,
                ].filter(Boolean).join(" · ") || undefined,
            }));
    }, [dados]);

    const equipeDoFuncionario = useMemo(() => {
        if (!dados) return new Map<string, string>();
        return new Map(
            dados.funcionarios.map((funcionario) => [
                funcionario.id,
                dados.equipes.find((equipe) => equipe.id === funcionario.equipe_raiz_id)?.nome ?? "Sem equipe",
            ]),
        );
    }, [dados]);

    const participantes = useMemo(() => ({
        funcionarios: new Map(dados?.funcionarios.map((item) => [item.id, item]) ?? []),
        equipes: new Map(dados?.equipes.map((item) => [item.id, item.nome]) ?? []),
        empresas: new Map(dados?.empresas.map((item) => [item.id, item.nome]) ?? []),
    }), [dados]);

    const historicoSelecionado = useMemo(() => {
        if (!selecionado || !dados) return [];
        const movimentos = dados.movimentacoesPorEstoque.get(selecionado.estoque.id) ?? [];
        return construirHistoricoEquipamento(selecionado.equipamento, movimentos, participantes);
    }, [selecionado, dados, participantes]);

    const abrirApropriacao = (item?: Registro) => {
        const alvo = item ?? selecionado;
        if (!alvo) return;
        chaveOperacaoApropriacaoRef.current = uid();
        setSelecionado(alvo);
        setFuncionarioId(null);
        setQuantidadeOperacao("1");
        setDialogApropriar(true);
    };

    const salvarApropriacao = async (validacao: ValidacaoTransacaoEntrada[] = []) => {
        if (operacaoRef.current) return;
        if (!projetoId || !selecionado || !funcionarioId) {
            toast.error("Selecione um funcionário.");
            return;
        }

        const funcionario = dados?.funcionarios.find((item) => item.id === funcionarioId);
        if (!funcionario) return;

        const equipamentoQuantitativo = selecionado.equipamento.tipo_controle === "QUANTITATIVO";
        const quantidade = equipamentoQuantitativo ? Number(quantidadeOperacao) : 1;
        if (!Number.isInteger(quantidade) || quantidade <= 0) {
            toast.error("Informe uma quantidade inteira maior que zero.");
            return;
        }

        const chaveOperacao = chaveOperacaoApropriacaoRef.current ?? uid();
        chaveOperacaoApropriacaoRef.current = chaveOperacao;
        operacaoRef.current = true;
        setSalvando(true);
        try {
            const estadoAtual = await estadoEquipamentosRepo.calcular(
                projetoId,
                selecionado.estoque.id,
            );
            const responsaveisAtuais = [...estadoAtual.funcionarios.entries()].filter(([, quantidade]) => quantidade > 0);
            const responsavelAtualId = responsaveisAtuais[0]?.[0];

            if (!equipamentoQuantitativo && responsaveisAtuais.length > 1) {
                throw new Error("Este equipamento individual possui mais de um responsável no histórico. Corrija as movimentações antes de alterar a apropriação.");
            }

            if (!equipamentoQuantitativo && responsavelAtualId === funcionarioId) {
                toast.info("Este equipamento já está apropriado para este funcionário.");
                chaveOperacaoApropriacaoRef.current = null;
                setDialogApropriar(false);
                return;
            }

            if (!responsavelAtualId && estadoAtual.manutencao > 0) {
                throw new Error("Este equipamento não está disponível no Almoxarifado para apropriação.");
            }

            if ((equipamentoQuantitativo || !responsavelAtualId) && estadoAtual.almoxarifado < quantidade) {
                throw new Error(`Quantidade indisponível no Almoxarifado. Disponível: ${estadoAtual.almoxarifado}.`);
            }

            const almoxarifadoId = await obterAlmoxarifadoId(projetoId);
            const movimentosValidaveis: RascunhoMovimentacaoValidavel[] = [
                ...(!equipamentoQuantitativo && responsavelAtualId && responsavelAtualId !== funcionarioId
                    ? [{
                        projeto_id: projetoId,
                        tipo: "DEVOLUCAO" as const,
                        tipo_origem: "FUNCIONARIO" as const,
                        origem_id: responsavelAtualId,
                        tipo_destino: "EQUIPE" as const,
                        destino_id: almoxarifadoId,
                    }]
                    : []),
                {
                    projeto_id: projetoId,
                    tipo: "SAIDA" as const,
                    tipo_origem: "EQUIPE" as const,
                    origem_id: almoxarifadoId,
                    tipo_destino: "FUNCIONARIO" as const,
                    destino_id: funcionarioId,
                },
            ];
            if (validacao.length === 0) {
                const requisitos = (await Promise.all(
                    movimentosValidaveis.map((movimento) => obterRequisitosValidacaoTransacao(movimento)),
                )).flat().filter((requisito, indice, lista) =>
                    lista.findIndex((item) => `${item.funcionario_id}:${item.papel}` === `${requisito.funcionario_id}:${requisito.papel}`) === indice,
                );
                if (requisitos.length > 0) {
                    setMovimentoPendente(movimentosValidaveis.at(-1) ?? null);
                    setRequisitosValidacao(requisitos);
                    setAcaoPendente("APROPRIAR");
                    setDialogValidacao(true);
                    return;
                }
            }

            if (!equipamentoQuantitativo && responsavelAtualId && responsavelAtualId !== funcionarioId) {
                await movimentacoesEquipamentosRepo.salvar({
                    projeto_id: projetoId,
                    estoque_equipamento_id: selecionado.estoque.id,
                    tipo: "DEVOLUCAO",
                    quantidade: 1,
                    tipo_origem: "FUNCIONARIO",
                    origem_id: responsavelAtualId,
                    tipo_destino: "EQUIPE",
                    destino_id: almoxarifadoId,
                    data: new Date().toISOString().slice(0, 10),
                    referencia_documento: null,
                    observacoes: "Troca de responsável pela Central de Apropriações.",
                    idempotencia_id: `${chaveOperacao}:devolucao`,
                    validacao,
                });
            }

            await movimentacoesEquipamentosRepo.salvar({
                projeto_id: projetoId,
                estoque_equipamento_id: selecionado.estoque.id,
                tipo: "SAIDA",
                quantidade,
                tipo_origem: "EQUIPE",
                origem_id: almoxarifadoId,
                tipo_destino: "FUNCIONARIO",
                destino_id: funcionarioId,
                data: new Date().toISOString().slice(0, 10),
                referencia_documento: null,
                observacoes: "Apropriação realizada pela Central de Apropriações.",
                idempotencia_id: `${chaveOperacao}:saida`,
                validacao,
            });

            toast.success(`Equipamento apropriado para ${funcionario.nome}.`);
            chaveOperacaoApropriacaoRef.current = null;
            setDialogApropriar(false);
            setSelecionado(null);
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Não foi possível apropriar o equipamento.");
            return false;
        } finally {
            operacaoRef.current = false;
            setSalvando(false);
        }
    };

    const pedirDevolucao = (item?: Registro, funcionarioId?: string) => {
        const alvo = item ?? selecionado;

        if (!alvo || salvando || alvo.apropriacoes.length === 0) return;

        setAlvoDevolucao(alvo);
        setFuncionarioDevolucaoId(funcionarioId ?? alvo.apropriacoes[0]?.funcionario.id ?? null);
        setQuantidadeDevolucao("1");
        setDialogDevolver(true);
    };

    const removerApropriacao = async (validacao: ValidacaoTransacaoEntrada[] = []) => {
        if (operacaoRef.current) return;
        const alvo = alvoDevolucao;

        if (!projetoId || !alvo || !funcionarioDevolucaoId) return;

        const quantidade = alvo.equipamento.tipo_controle === "INDIVIDUAL" ? 1 : Number(quantidadeDevolucao);
        if (!Number.isInteger(quantidade) || quantidade <= 0) {
            toast.error("Informe uma quantidade inteira maior que zero.");
            return;
        }

        operacaoRef.current = true;
        setSalvando(true);

        try {
            const estadoAtual = await estadoEquipamentosRepo.calcular(
                projetoId,
                alvo.estoque.id,
            );
            const apropriadoAoFuncionario = estadoAtual.funcionarios.get(funcionarioDevolucaoId) ?? 0;
            if (apropriadoAoFuncionario < quantidade) {
                throw new Error("A apropriação exibida está desatualizada. Atualize a tela e tente novamente.");
            }

            const almoxarifadoId = await obterAlmoxarifadoId(projetoId);
            // A devolução simples apenas encerra a posse do funcionário e
            // retorna o equipamento ao Almoxarifado. Ela não deve pedir PIN
            // nem reconhecimento facial. As demais operações continuam
            // passando pelo middleware de validação antes de serem gravadas.

            await movimentacoesEquipamentosRepo.salvar({
                projeto_id: projetoId,
                estoque_equipamento_id: alvo.estoque.id,
                tipo: "DEVOLUCAO",
                quantidade,
                tipo_origem: "FUNCIONARIO",
                origem_id: funcionarioDevolucaoId,
                tipo_destino: "EQUIPE",
                destino_id: almoxarifadoId,
                data: new Date().toISOString().slice(0, 10),
                referencia_documento: null,
                observacoes: "Remoção da apropriação pela Central de Apropriações.",
                validacao,
            });

            toast.success(
                "Apropriação removida. Equipamento devolvido ao Almoxarifado.",
            );

            setDialogDevolver(false);
            setAlvoDevolucao(null);
            setFuncionarioDevolucaoId(null);
            setSelecionado(null);
            return true;
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : "Não foi possível remover a apropriação.",
            );
            return false;
        } finally {
            operacaoRef.current = false;
            setSalvando(false);
        }
    };

    const gerarRelatorio = () => {
        if (!selecionado || !dados || !projetoId) return;

        const categoria = dados.categorias.find((item) => item.id === selecionado.equipamento.categoria_id)?.nome ?? "—";
        const equipe = selecionado.responsavel
            ? equipeDoFuncionario.get(selecionado.responsavel.id) ?? "Sem equipe"
            : "Almoxarifado";
        const equipeProprietaria = dados.equipes.find(
            (item) => item.id === selecionado.estoque.equipe_id,
        )?.nome ?? "Projeto inteiro";
        const proprietario = dados.empresas.find(
            (item) => item.id === selecionado.estoque.empresa_id,
        )?.nome ?? "Proprietário não localizado";

        try {
            gerarRelatorioEquipamento({
                equipamento: selecionado.equipamento,
                estoque: selecionado.estoque,
                categoria,
                responsavel: selecionado.responsavel,
                equipe,
                equipeProprietaria,
                proprietario,
                status: selecionado.status,
                movimentacoes: dados.movimentacoesPorEstoque.get(selecionado.estoque.id) ?? [],
                maps: participantes,
            });
            toast.success("Relatório aberto para impressão ou salvamento em PDF.");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Não foi possível gerar o relatório.");
        }
    };

    if (!projetoId) {
        return <p className="text-sm text-muted-foreground">Selecione um projeto para consultar as apropriações.</p>;
    }

    if (!dados) {
        return <p className="text-sm text-muted-foreground">Carregando apropriações…</p>;
    }

    const emUso = dados.registros.reduce((total, item) => total + item.estado.apropriado, 0);
    const livres = dados.registros.reduce((total, item) => total + item.estado.disponivel, 0);
    const emManutencao = dados.registros.reduce((total, item) => total + item.estado.manutencao, 0);
    const totalUnidades = dados.registros.reduce((total, item) => total + item.estado.quantidade, 0);

    return (
        <div className="space-y-5">
            <header className="flex items-center gap-2">
                <ClipboardCheck className="size-5 shrink-0 text-sidebar-primary" aria-hidden="true" />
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
                            A tela continua disponível, mas estes equipamentos foram retirados da listagem até o histórico ser corrigido:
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

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Resumo icon={PackageCheck} label="Unidades" valor={totalUnidades} />
                <Resumo icon={UserCheck} label="Em uso" valor={emUso} destaque />
                <Resumo icon={Wrench} label="Disponíveis" valor={livres} />
                <Resumo icon={Wrench} label="Em manutenção" valor={emManutencao} />
            </div>

            <Card>
                <CardHeader className="border-b bg-muted/20 pb-4">
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div className="relative w-full lg:max-w-xl">
                            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input
                                value={busca}
                                onChange={(event) => setBusca(event.target.value)}
                                placeholder="Pesquisar equipamento, patrimônio, série ou responsável…"
                                className="pl-9"
                                aria-label="Pesquisar apropriações"
                            />
                            </div>
                            <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 lg:flex lg:w-auto">
                                {(["TODOS", "LIVRES", "EM_USO", "MANUTENCAO"] as const).map((status) => (
                                    <Button
                                        key={status}
                                        type="button"
                                        size="sm"
                                        className="w-full lg:w-auto"
                                        variant={filtroStatus === status ? "default" : "outline"}
                                        onClick={() => setFiltroStatus(status)}
                                    >
                                        {status === "TODOS" ? "Todos" : status === "LIVRES" ? "Disponíveis" : status === "EM_USO" ? "Em uso" : "Manutenção"}
                                    </Button>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                            <span>{registros.length} equipamento{registros.length === 1 ? " encontrado" : "s encontrados"}</span>
                            {(busca || filtroStatus !== "TODOS") && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="w-fit px-0 text-xs text-muted-foreground hover:text-foreground"
                                    onClick={() => { setBusca(""); setFiltroStatus("TODOS"); }}
                                >
                                    Limpar filtros
                                </Button>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-sm">
                            <thead className="border-b bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-3 font-semibold">Equipamento</th>
                                    <th className="px-4 py-3 font-semibold">Identificação</th>
                                    <th className="px-4 py-3 font-semibold">Responsável</th>
                                    <th className="px-4 py-3 font-semibold">Origem / proprietários</th>
                                    <th className="px-4 py-3 font-semibold">Status</th>
                                    <th className="w-12 px-4 py-3" aria-label="Ações" />
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {registrosVisiveis.map((item) => (
                                    <tr key={item.estoque.id} className="group hover:bg-muted/30">
                                        <td className="px-4 py-3">
                                            <button type="button" className="text-left" onClick={() => setSelecionado(item)}>
                                                <div className="font-medium group-hover:text-primary">{item.equipamento.nome}</div>
                                                <div className="text-xs text-muted-foreground">{[item.equipamento.marca, item.equipamento.modelo].filter(Boolean).join(" · ") || "Sem modelo informado"}</div>
                                            </button>
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">{item.estoque.patrimonio || item.estoque.identificacao || item.estoque.serial || "—"}</td>
                                        <td className="px-4 py-3 font-medium">
                                            {item.apropriacoes.length > 0 ? (
                                                <div className="space-y-1">{item.apropriacoes.slice(0, 2).map((apropriacao) => <div key={apropriacao.funcionario.id}>{apropriacao.funcionario.nome} <span className="text-xs text-muted-foreground">({apropriacao.quantidade})</span></div>)}{item.apropriacoes.length > 2 && <div className="text-xs text-muted-foreground">+{item.apropriacoes.length - 2} responsáveis</div>}</div>
                                            ) : <span className="text-muted-foreground">Não apropriado</span>}
                                        </td>
                                        <td className="px-4 py-3">
                                            <p className="font-medium">{dados.equipes.find((equipe) => equipe.id === item.estoque.equipe_id)?.nome ?? "Projeto inteiro"}</p>
                                            <p className="text-xs text-muted-foreground">{dados.empresas.find((empresa) => empresa.id === item.estoque.empresa_id)?.nome ?? "Proprietário não localizado"}</p>
                                        </td>
                                        <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center justify-end gap-2">
                                                {item.apropriacoes.length > 0 && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                        onClick={() => pedirDevolucao(item)}
                                                        aria-label={`Devolver ${item.equipamento.nome}`}
                                                    >
                                                        <UserRoundX className="mr-1.5 size-4" aria-hidden="true" />
                                                        Devolver
                                                    </Button>
                                                )}
                                                {item.estado.disponivel > 0 && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="shadow-sm"
                                                        onClick={() => { setSelecionado(item); abrirApropriacao(item); }}
                                                        disabled={item.estado.disponivel < 1}
                                                        aria-label={`Apropriar ${item.equipamento.nome}`}
                                                    >
                                                        <UserRoundPlus className="mr-1.5 size-4" aria-hidden="true" />
                                                        Apropriar
                                                    </Button>
                                                )}
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setSelecionado(item)}
                                                    aria-label={`Consultar ${item.equipamento.nome}`}
                                                    title="Consultar equipamento"
                                                    className="gap-1.5 border-border/80 bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
                                                >
                                                    <ToolCase className="size-4" aria-hidden="true" />
                                                    Visualizar
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="space-y-2 p-3 md:hidden">
                        {registrosVisiveis.map((item) => (
                            <div key={item.estoque.id} className="rounded-xl border bg-card p-4 shadow-sm transition hover:bg-muted/30">
                                <button type="button" onClick={() => setSelecionado(item)} className="w-full text-left">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold">{item.equipamento.nome}</p>
                                            <p className="mt-0.5 text-xs text-muted-foreground">{item.estoque.patrimonio || item.estoque.identificacao || item.estoque.serial || "Sem identificação"}</p>
                                        </div>
                                        <StatusBadge status={item.status} />
                                    </div>
                                    <div className="mt-3 flex items-center gap-2 text-sm">
                                        <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
                                        <span>{item.apropriacoes.length > 0 ? `${item.apropriacoes.length} responsável(is) · ${item.estado.apropriado} em uso` : "Não apropriado"}</span>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                                        <Badge variant="outline">Equipe: {dados.equipes.find((equipe) => equipe.id === item.estoque.equipe_id)?.nome ?? "Projeto inteiro"}</Badge>
                                        <Badge variant="outline">Proprietário: {dados.empresas.find((empresa) => empresa.id === item.estoque.empresa_id)?.nome ?? "Não localizado"}</Badge>
                                    </div>
                                </button>
                                <div className="mt-4">
                                    <div className="grid gap-2">
                                    {item.apropriacoes.length > 0 && (
                                        <Button
                                            type="button"
                                            className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                            variant="outline"
                                            onClick={() => pedirDevolucao(item)}
                                        >
                                            <UserRoundX className="mr-2 size-4" aria-hidden="true" />
                                            Devolver apropriação
                                        </Button>
                                    )}
                                    {item.estado.disponivel > 0 && (
                                        <Button
                                            type="button"
                                            className="w-full shadow-sm"
                                            onClick={() => { setSelecionado(item); abrirApropriacao(item); }}
                                            disabled={item.estado.disponivel < 1}
                                        >
                                            <UserRoundPlus className="mr-2 size-4" aria-hidden="true" />
                                            Apropriar equipamento
                                        </Button>
                                    )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {registros.length > 0 && (
                        <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                            <span>Mostrando {paginaAtual * REGISTROS_POR_PAGINA + 1}–{Math.min((paginaAtual + 1) * REGISTROS_POR_PAGINA, registros.length)} de {registros.length} equipamentos</span>
                            <div className="flex items-center justify-between gap-2 sm:justify-end">
                                <span>Página {paginaAtual + 1} de {totalPaginas}</span>
                                <Button type="button" variant="outline" size="sm" className="h-8" disabled={paginaAtual === 0} onClick={() => setPagina((atual) => Math.max(0, atual - 1))}>
                                    <ChevronLeft className="mr-1 size-4" />Anterior
                                </Button>
                                <Button type="button" variant="outline" size="sm" className="h-8" disabled={paginaAtual >= totalPaginas - 1} onClick={() => setPagina((atual) => Math.min(totalPaginas - 1, atual + 1))}>
                                    Próxima<ChevronRight className="ml-1 size-4" />
                                </Button>
                            </div>
                        </div>
                    )}

                    {registros.length === 0 && (
                        <div className="px-4 py-12 text-center text-sm text-muted-foreground">Nenhum equipamento encontrado para os filtros atuais.</div>
                    )}
                </CardContent>
            </Card>

            <Sheet open={Boolean(selecionado)} onOpenChange={(open) => !open && setSelecionado(null)}>
                <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
                    {selecionado && (
                        <>
                            <SheetHeader className="border-b pb-4 pr-8 text-left">
                                <div className="flex items-center gap-2 text-sidebar-primary"><Wrench className="size-5" aria-hidden="true" /><span className="text-xs font-semibold uppercase tracking-[0.12em]">{selecionado.equipamento.tipo_controle === "INDIVIDUAL" ? "Equipamento individual" : "Equipamento quantitativo"}</span></div>
                                <SheetTitle className="text-xl">{selecionado.equipamento.nome}</SheetTitle>
                                <SheetDescription>
                                    {selecionado.estoque.patrimonio || selecionado.estoque.identificacao || selecionado.estoque.serial || "Sem identificação"}
                                </SheetDescription>
                            </SheetHeader>

                            <div className="space-y-6 py-5">
                                <section aria-labelledby="responsavel-atual" className="rounded-xl border bg-muted/20 p-4">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <p id="responsavel-atual" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Distribuição atual</p>
                                            <p className="mt-1 text-lg font-semibold">{selecionado.estado.apropriado} em uso · {selecionado.estado.disponivel} disponível</p>
                                            <p className="text-sm text-muted-foreground">{selecionado.apropriacoes.length > 0 ? `${selecionado.apropriacoes.length} responsável(is) com apropriação` : "Nenhuma apropriação ativa"}</p>
                                        </div>
                                        <StatusBadge status={selecionado.status} />
                                    </div>
                                </section>

                                {selecionado.apropriacoes.length > 0 && <section className="space-y-3 rounded-xl border p-4">
                                    <div>
                                        <h2 className="font-semibold">Apropriações ativas</h2>
                                        <p className="mt-1 text-xs text-muted-foreground">As quantidades podem ser devolvidas parcialmente para equipamentos quantitativos.</p>
                                    </div>
                                    <div className="space-y-2">
                                        {selecionado.apropriacoes.map((apropriacao) => <div key={apropriacao.funcionario.id} className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="min-w-0"><p className="truncate font-medium">{apropriacao.funcionario.nome}</p><p className="text-xs text-muted-foreground">{equipeDoFuncionario.get(apropriacao.funcionario.id) ?? "Sem equipe"} · {apropriacao.quantidade} unidade(s)</p></div>
                                            <Button type="button" size="sm" variant="outline" className="w-full shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto" onClick={() => pedirDevolucao(selecionado, apropriacao.funcionario.id)} disabled={salvando}><UserRoundX className="mr-1.5 size-4" aria-hidden="true" />Devolver</Button>
                                        </div>)}
                                    </div>
                                </section>}

                                <InfoSection title="Identificação">
                                    <Info label="Patrimônio" value={selecionado.estoque.patrimonio} />
                                    <Info label="Identificação" value={selecionado.estoque.identificacao} />
                                    <Info label="Número de série" value={selecionado.estoque.serial} />
                                    <Info label="Vínculo" value={selecionado.estoque.vinculo} />
                                    <Info label="Equipe proprietária" value={dados.equipes.find((equipe) => equipe.id === selecionado.estoque.equipe_id)?.nome ?? "Projeto inteiro"} />
                                    <Info label="Proprietário" value={dados.empresas.find((empresa) => empresa.id === selecionado.estoque.empresa_id)?.nome} />
                                </InfoSection>

                                <InfoSection title="Cadastro">
                                    <Info label="Categoria" value={dados.categorias.find((categoria) => categoria.id === selecionado.equipamento.categoria_id)?.nome} />
                                    <Info label="Marca" value={selecionado.equipamento.marca} />
                                    <Info label="Modelo" value={selecionado.equipamento.modelo} />
                                    <Info label="Controle" value={selecionado.equipamento.tipo_controle} />
                                    <Info label="Observações" value={selecionado.estoque.observacoes} wide />
                                </InfoSection>

                                <SheetFooter className="border-t pt-4 sm:flex-col sm:space-x-0">
                                    <div className="grid w-full gap-2">
                                        {selecionado.estado.disponivel > 0 && (
                                            <Button
                                                type="button"
                                                className="h-11 shadow-sm"
                                                onClick={() => abrirApropriacao()}
                                                disabled={salvando || selecionado.estado.disponivel < 1}
                                            >
                                                <UserRoundPlus className="mr-2 size-4" aria-hidden="true" />
                                                {selecionado.apropriacoes.length > 0 ? "Apropriar mais unidades" : "Apropriar equipamento"}
                                            </Button>
                                        )}
                                        <Button type="button" variant="outline" onClick={gerarRelatorio}>
                                            <Download className="mr-2 size-4" aria-hidden="true" />
                                            Gerar relatório
                                        </Button>
                                    </div>
                                </SheetFooter>
                                <HistoricoEquipamento eventos={historicoSelecionado} />
                            </div>
                        </>
                    )}
                </SheetContent>
            </Sheet>

            <Dialog open={dialogApropriar} onOpenChange={(open) => !salvando && setDialogApropriar(open)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{selecionado?.equipamento.tipo_controle === "QUANTITATIVO" ? "Apropriar quantidade" : selecionado?.responsavel ? "Alterar responsável" : "Apropriar equipamento"}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="rounded-lg border bg-muted/20 p-3">
                            <p className="font-medium">{selecionado?.equipamento.nome}</p>
                            <p className="text-xs text-muted-foreground">{selecionado?.estoque.patrimonio || selecionado?.estoque.identificacao || selecionado?.estoque.serial || "Sem identificação"}</p>
                            <p className="mt-1 text-xs font-medium text-foreground">Equipe: {dados.equipes.find((equipe) => equipe.id === selecionado?.estoque.equipe_id)?.nome ?? "Projeto inteiro"} · Proprietário: {dados.empresas.find((empresa) => empresa.id === selecionado?.estoque.empresa_id)?.nome ?? "Não localizado"}</p>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="funcionario-apropriacao">Funcionário responsável</Label>
                            <Combobox
                                opcoes={funcionariosOpcoes}
                                value={funcionarioId}
                                onChange={(value) => {
                                    setFuncionarioId(value);
                                    chaveOperacaoApropriacaoRef.current = null;
                                }}
                                placeholder="Selecionar funcionário…"
                                vazio="Nenhum funcionário ativo encontrado."
                            />
                        </div>
                        {selecionado?.equipamento.tipo_controle === "QUANTITATIVO" && <div className="space-y-2">
                            <Label htmlFor="quantidade-apropriacao">Quantidade</Label>
                            <Input id="quantidade-apropriacao" type="number" min={1} step={1} max={selecionado.estado.disponivel} value={quantidadeOperacao} onChange={(event) => { setQuantidadeOperacao(event.target.value); chaveOperacaoApropriacaoRef.current = null; }} />
                            <p className="text-xs text-muted-foreground">Disponível no Almoxarifado: {selecionado.estado.disponivel} unidade(s).</p>
                        </div>}
                        {funcionarioId && (() => {
                            const funcionario = dados.funcionarios.find((item) => item.id === funcionarioId);
                            return (
                                <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 text-sm sm:grid-cols-2">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Equipe</p>
                                        <p className="font-medium">{equipeDoFuncionario.get(funcionarioId) ?? "Sem equipe definida"}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Empresa</p>
                                        <p className="font-medium">{dados.empresas.find((empresa) => empresa.id === funcionario?.empresa_id)?.nome ?? "Não informada"}</p>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDialogApropriar(false)} disabled={salvando}>Cancelar</Button>
                        <Button onClick={() => void salvarApropriacao()} disabled={salvando || !funcionarioId}>
                            <UserRoundPlus className="mr-2 size-4" />
                            {salvando ? "Salvando…" : selecionado?.equipamento.tipo_controle === "QUANTITATIVO" ? "Apropriar quantidade" : "Apropriar"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={dialogDevolver}
                onOpenChange={(open) => {
                    if (!salvando) {
                        setDialogDevolver(open);
                        if (!open) setAlvoDevolucao(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Confirmar devolução</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <p className="text-sm text-muted-foreground">
                            Confirme a devolução deste equipamento para o Almoxarifado. Esta ação registrará uma nova movimentação e removerá a apropriação atual.
                        </p>
                        <div className="rounded-lg border bg-muted/20 p-3">
                            <p className="font-medium">{alvoDevolucao?.equipamento.nome}</p>
                            <p className="text-xs text-muted-foreground">
                                {alvoDevolucao?.estoque.patrimonio || alvoDevolucao?.estoque.identificacao || alvoDevolucao?.estoque.serial || "Sem identificação"}
                            </p>
                            <p className="mt-2 text-sm">
                                Responsável: <span className="font-medium">{alvoDevolucao?.apropriacoes.find((item) => item.funcionario.id === funcionarioDevolucaoId)?.funcionario.nome ?? "—"}</span>
                            </p>
                        </div>
                        {alvoDevolucao?.equipamento.tipo_controle === "QUANTITATIVO" && <>
                            <div className="space-y-2">
                                <Label>Funcionário</Label>
                                <Combobox
                                    opcoes={alvoDevolucao.apropriacoes.map((apropriacao) => ({ value: apropriacao.funcionario.id, label: apropriacao.funcionario.nome, hint: `${apropriacao.quantidade} unidade(s) apropriada(s)` }))}
                                    value={funcionarioDevolucaoId}
                                    onChange={setFuncionarioDevolucaoId}
                                    placeholder="Selecionar funcionário…"
                                    vazio="Nenhuma apropriação ativa."
                                    allowClear={false}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="quantidade-devolucao">Quantidade a devolver</Label>
                                <Input id="quantidade-devolucao" type="number" min={1} step={1} max={alvoDevolucao.apropriacoes.find((item) => item.funcionario.id === funcionarioDevolucaoId)?.quantidade ?? 1} value={quantidadeDevolucao} onChange={(event) => setQuantidadeDevolucao(event.target.value)} />
                            </div>
                        </>}
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setDialogDevolver(false)}
                            disabled={salvando}
                        >
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() => void removerApropriacao()}
                            disabled={salvando || !alvoDevolucao}
                        >
                            <UserRoundX className="mr-2 size-4" />
                            {salvando ? "Devolvendo…" : "Confirmar devolução"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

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
                        setAcaoPendente(null);
                    }
                }}
                onConfirm={async (validacao) => {
                    const sucesso =
                        acaoPendente === "APROPRIAR"
                            ? await salvarApropriacao(validacao)
                            : acaoPendente === "DEVOLVER"
                                ? await removerApropriacao(validacao)
                                : false;
                    if (!sucesso) return;
                    setDialogValidacao(false);
                    setMovimentoPendente(null);
                    setRequisitosValidacao([]);
                    setAcaoPendente(null);
                }}
            />
        </div>
    );
}

async function obterAlmoxarifadoId(projetoId: string) {
    const equipes = await getDB().equipes.where("projeto_id").equals(projetoId).toArray();
    const almoxarifado = equipes.find((equipe) => equipe.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() === "almoxarifado");
    if (!almoxarifado) throw new Error("A equipe Almoxarifado não foi encontrada neste projeto.");
    return almoxarifado.id;
}

function Resumo({ icon: Icon, label, valor, destaque = false }: { icon: LucideIcon; label: string; valor: number; destaque?: boolean }) {
    return (
        <Card>
            <CardContent className="flex items-center gap-3 p-4">
                <div className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${destaque ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                    <Icon className="size-5" aria-hidden="true" />
                </div>
                <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className="text-2xl font-bold">{num(valor)}</p>
                </div>
            </CardContent>
        </Card>
    );
}

function StatusBadge({ status }: { status: RegistroStatus }) {
    if (status === "EM_USO") return <Badge><UserCheck className="mr-1 size-3" />Em uso</Badge>;
    if (status === "MANUTENCAO") return <Badge variant="outline"><Wrench className="mr-1 size-3" />Em manutenção</Badge>;
    return <Badge variant="secondary"><PackageCheck className="mr-1 size-3" />Disponível</Badge>;
}

function InfoSection({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section aria-labelledby={`info-${title}`}>
            <h2 id={`info-${title}`} className="mb-3 font-semibold">{title}</h2>
            <div className="grid gap-3 sm:grid-cols-2">{children}</div>
        </section>
    );
}

function Info({ label, value, wide = false }: { label: string; value?: string | null | undefined; wide?: boolean }) {
    return (
        <div className={wide ? "sm:col-span-2" : ""}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-sm font-medium">{value || "—"}</p>
        </div>
    );
}
