import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  Clock3,
  Copy,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  ListFilter,
  Link2,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  KeyRound,
  LockKeyhole,
  Unlock,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  XCircle,
} from "lucide-react";
import QRCode from "qrcode";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { AcompanhamentoInteligencia } from "@/components/inteligencia/AcompanhamentoInteligencia";
import { Combobox } from "@/components/common/Combobox";
import { getDB } from "@/db/db";
import { useProjetoAtivoId } from "@/hooks/useAppData";
import { configuracoesRepo } from "@/services/configuracoes-repo";
import { inventarioRepo } from "@/services/inventario-repo";
import { inventarioService, type InferenciaInventario } from "@/services/inventario-service";
import { baixarInventarioNuvem, consultarInventarioNuvem, enviarInventarioNuvem } from "@/lib/inventario-r2";
import { publicarPainelInventarioNuvem } from "@/lib/painel-inventario-r2";
import { criptografarInventario, descriptografarInventario } from "@/services/inventario-sync";
import { inteligenciaRepo } from "@/services/inteligencia-repo";
import { calcularAcuracidadeInventarios, calcularPlanoInventarioInteligente, criarPeriodoPadrao, type PlanoInventarioInteligente } from "@/services/estatisticas-materiais";
import type { Inventario, InventarioItem } from "@/types";
import { verificarPin } from "@/utils/seguranca";
import { montarPublicacaoPainelInventario } from "@/services/painel-inventario";

export const Route = createFileRoute("/app/inventario")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Inventário — Almoxarifado" },
      { name: "description", content: "Contagem física e ajuste auditável do estoque." },
    ],
  }),
  component: InventarioPage,
});

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(n);
const ITENS_POR_PAGINA_HISTORICO = 25;
const dataFmt = (v?: string | null) => (v ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(v)) : "—");
const dispositivoId = () => {
  const chave = "almoxarifado:dispositivo-id";
  const atual = sessionStorage.getItem(chave);
  if (atual) return atual;
  const novo = crypto.randomUUID();
  sessionStorage.setItem(chave, novo);
  return novo;
};
const chaveSenhaInventario = (projetoId: string) => `almoxarifado:inventario-senha:${projetoId}`;
function lerSenhaInventario(projetoId: string): string {
  const bruto = sessionStorage.getItem(chaveSenhaInventario(projetoId));
  if (!bruto) return "";
  try {
    const registro = JSON.parse(bruto) as { senha?: string; expiraEm?: number };
    if (typeof registro.senha === "string" && typeof registro.expiraEm === "number" && registro.expiraEm > Date.now()) return registro.senha;
  } catch { /* compatibilidade com sessão antiga */ }
  sessionStorage.removeItem(chaveSenhaInventario(projetoId));
  return "";
}

type CompartilhamentoInventario = { url: string; qrDataUrl: string; publicadoEm: string; publicados: number };

function imprimirInventario(
  inventario: Inventario,
  itens: InventarioItem[],
  produtoMap: ReadonlyMap<string, { nome: string; codigo?: string | null | undefined; unidade_id?: string | null | undefined }>,
  equipeMap: ReadonlyMap<string, string>,
  unidadeMap: ReadonlyMap<string, { sigla?: string | null | undefined }>,
  modo: "ABERTO" | "CONCLUIDO",
) {
  const janela = window.open("", "_blank", "width=1100,height=800");
  if (!janela) return;

  const escopo = inventario.equipe_id ? (equipeMap.get(inventario.equipe_id) ?? "Equipe") : "Projeto completo";
  const linhas = itens.map((item) => {
    const produto = produtoMap.get(item.produto_id);
    const unidade = produto?.unidade_id ? (unidadeMap.get(produto.unidade_id)?.sigla ?? "") : "";
    const contado = item.quantidade_contada == null ? "" : fmt(item.quantidade_contada);
    const sistema = fmt(item.quantidade_sistema);
    const diferenca = modo === "CONCLUIDO" && item.quantidade_contada != null ? fmt(item.quantidade_contada - item.quantidade_sistema) : "";
    return `<tr><td>${produto?.codigo ?? ""}</td><td>${produto?.nome ?? "Produto"}</td><td>${equipeMap.get(item.equipe_id) ?? "—"}</td><td>${unidade}</td><td class="num">${sistema}</td><td class="num">${contado}</td><td class="num">${diferenca}</td><td>${item.observacao ?? ""}</td></tr>`;
  }).join("");

  janela.document.write(`<!doctype html><html><head><title>Inventário</title><style>body{font-family:Arial,sans-serif;margin:28px;color:#111}h1{font-size:22px;margin:0 0 6px}p{margin:4px 0;color:#444}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:20px 0}.box{border:1px solid #ddd;border-radius:8px;padding:10px}.label{font-size:11px;color:#666}.value{font-weight:600;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:11px}th,td{border:1px solid #ddd;padding:7px;text-align:left}th{background:#f3f3f3}.num{text-align:right}.assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin-top:55px}.assinatura{border-top:1px solid #111;padding-top:6px;text-align:center;font-size:11px}@media print{body{margin:12mm}.no-print{display:none}}</style></head><body><h1>Inventário de Estoque</h1><p><strong>${escopo}</strong> · ${inventario.status === "CONCLUIDO" ? "Concluído" : "Aberto — formulário para conferência física"}</p><div class="meta"><div class="box"><div class="label">Abertura</div><div class="value">${dataFmt(inventario.data_abertura)}</div></div><div class="box"><div class="label">Encerramento</div><div class="value">${dataFmt(inventario.data_encerramento)}</div></div><div class="box"><div class="label">Responsável</div><div class="value">${escopo}</div></div><div class="box"><div class="label">Observação</div><div class="value">${inventario.observacao ?? "—"}</div></div></div><table><thead><tr><th>Código</th><th>Produto</th><th>Equipe</th><th>Un.</th><th>Sistema</th><th>Contagem</th><th>Diferença</th><th>Observação</th></tr></thead><tbody>${linhas}</tbody></table><div class="assinaturas"><div class="assinatura">Responsável pela conferência</div><div class="assinatura">Responsável pelo almoxarifado</div></div></body></html>`);
  janela.document.close();
  janela.focus();
  janela.print();
}

function statusBadge(status: Inventario["status"]) {
  if (status === "ABERTO") return <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">Aberto</Badge>;
  if (status === "CONCLUIDO") return <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700"><CheckCircle2 className="mr-1 size-3.5" />Concluído</Badge>;
  return <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700"><XCircle className="mr-1 size-3.5" />Cancelado</Badge>;
}

function InventarioPage() {
  const [projetoId] = useProjetoAtivoId();
  const db = getDB();
  const inventarios = useLiveQuery(() => (projetoId ? inventarioRepo.listar(projetoId) : []), [projetoId]);
  const equipes = useLiveQuery(() => (projetoId ? db.equipes.where("projeto_id").equals(projetoId).toArray() : []), [projetoId]);
  const funcionarios = useLiveQuery(() => (projetoId ? db.funcionarios.where("projeto_id").equals(projetoId).toArray() : []), [projetoId]);
  const produtos = useLiveQuery(() => (projetoId ? db.produtos.where("projeto_id").equals(projetoId).toArray() : []), [projetoId]);
  const unidades = useLiveQuery(() => db.unidades.toArray(), []);
  const movimentacoes = useLiveQuery(() => (projetoId ? db.movimentacoes.where("projeto_id").equals(projetoId).toArray() : []), [projetoId]);
  const inventarioIds = useMemo(() => (inventarios ?? []).map((inventario) => inventario.id), [inventarios]);
  const inventarioItens = useLiveQuery(
    () => inventarioIds.length
      ? db.inventario_itens.where("inventario_id").anyOf(inventarioIds).toArray()
      : [],
    [inventarioIds],
  );
  const dados = useMemo(() => {
    if (!projetoId || !inventarios || !equipes || !funcionarios || !produtos || !unidades || !movimentacoes || !inventarioItens) return null;
    return { inventarios, equipes, funcionarios, produtos, unidades, movimentacoes, inventarioItens };
  }, [projetoId, inventarios, equipes, funcionarios, produtos, unidades, movimentacoes, inventarioItens]);
  const config = useLiveQuery(() => (projetoId ? configuracoesRepo.obter(projetoId) : undefined), [projetoId]);

  const [busca, setBusca] = useState("");
  const [novoAberto, setNovoAberto] = useState(false);
  const [equipeId, setEquipeId] = useState<string | null>(null);
  const [responsavelId, setResponsavelId] = useState<string | null>(null);
  const [estoqueIds, setEstoqueIds] = useState<string[]>([]);
  const [produtoBusca, setProdutoBusca] = useState("");
  const [observacao, setObservacao] = useState("");
  const [selecionado, setSelecionado] = useState<Inventario | null>(null);
  const [itens, setItens] = useState<InventarioItem[]>([]);
  const [contagens, setContagens] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [revisaoAberta, setRevisaoAberta] = useState(false);
  const [inferenciaAberta, setInferenciaAberta] = useState(false);
  const [inferencia, setInferencia] = useState<InferenciaInventario[]>([]);
  const [carregandoInferencia, setCarregandoInferencia] = useState(false);
  const [modoRecomendado, setModoRecomendado] = useState(false);
  const [mostrarTodasRecomendadas, setMostrarTodasRecomendadas] = useState(false);
  const [statusFiltro, setStatusFiltro] = useState<"TODOS" | "CONCLUIDO" | "CANCELADO">("TODOS");
  const [equipeFiltro, setEquipeFiltro] = useState("");
  const [deFiltro, setDeFiltro] = useState("");
  const [ateFiltro, setAteFiltro] = useState("");
  const [paginaHistorico, setPaginaHistorico] = useState(0);
  useEffect(() => {
    setPaginaHistorico(0);
  }, [projetoId, busca, statusFiltro, equipeFiltro, deFiltro, ateFiltro]);
  const [operadorId, setOperadorId] = useState<string | null>(null);
  const [participanteDialog, setParticipanteDialog] = useState<"adicionar" | "desbloquear" | null>(null);
  const [participanteId, setParticipanteId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [observacoesItem, setObservacoesItem] = useState<Record<string, string>>({});
  const [sincronizacaoAberta, setSincronizacaoAberta] = useState(false);
  const [senhaSincronizacao, setSenhaSincronizacao] = useState("");
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState(false);
  const [etagNuvem, setEtagNuvem] = useState<string | null>(null);
  const [painelInventario, setPainelInventario] = useState<CompartilhamentoInventario | null>(null);
  const [compartilhamentoAberto, setCompartilhamentoAberto] = useState(false);
  const [publicandoPainel, setPublicandoPainel] = useState(false);
  const [compartilharAposSenha, setCompartilharAposSenha] = useState(false);

  const equipeMap = useMemo(() => new Map((dados?.equipes ?? []).map((e) => [e.id, e.nome])), [dados?.equipes]);
  const funcionarioMap = useMemo(() => new Map((dados?.funcionarios ?? []).map((f) => [f.id, f.nome])), [dados?.funcionarios]);
  const equipesAtivasOpcoes = useMemo(
    () => (dados?.equipes ?? []).filter((equipe) => equipe.ativo).map((equipe) => ({ value: equipe.id, label: equipe.nome })),
    [dados?.equipes],
  );
  const funcionariosAtivos = useMemo(
    () => (dados?.funcionarios ?? []).filter((funcionario) => funcionario.status === "ATIVO"),
    [dados?.funcionarios],
  );
  const funcionariosAtivosOpcoes = useMemo(
    () => funcionariosAtivos.map((funcionario) => ({ value: funcionario.id, label: funcionario.nome })),
    [funcionariosAtivos],
  );
  const participantesDisponiveisOpcoes = useMemo(() => {
    const participantesIncluidos = new Set((selecionado?.participantes ?? []).map((item) => item.funcionario_id));
    return funcionariosAtivos
      .filter((funcionario) => participanteDialog === "desbloquear" || !participantesIncluidos.has(funcionario.id))
      .map((funcionario) => ({ value: funcionario.id, label: funcionario.nome }));
  }, [funcionariosAtivos, participanteDialog, selecionado?.participantes]);
  const produtoMap = useMemo(() => new Map((dados?.produtos ?? []).map((p) => [p.id, p])), [dados?.produtos]);
  const unidadeMap = useMemo(() => new Map((dados?.unidades ?? []).map((u) => [u.id, u])), [dados?.unidades]);
  const resumoItensPorInventario = useMemo(() => {
    const resumo = new Map<string, { total: number; contados: number; divergencias: number }>();
    for (const item of dados?.inventarioItens ?? []) {
      const atual = resumo.get(item.inventario_id) ?? { total: 0, contados: 0, divergencias: 0 };
      atual.total += 1;
      if (item.quantidade_contada != null) {
        atual.contados += 1;
        if (Math.abs(item.quantidade_contada - item.quantidade_sistema) > Number.EPSILON) {
          atual.divergencias += 1;
        }
      }
      resumo.set(item.inventario_id, atual);
    }
    return resumo;
  }, [dados?.inventarioItens]);

  const posicoesInventariaveis = useMemo(() => {
    if (!dados) return [];
    const produtosAtivos = new Set(dados.produtos.filter((produto) => produto.ativo).map((produto) => produto.id));
    const equipesAtivas = new Set(dados.equipes.filter((equipe) => equipe.ativo).map((equipe) => equipe.id));
    const mapa = new Map<string, { produtoId: string; equipeId: string; saldo: number }>();
    for (const movimento of dados.movimentacoes) {
      const chave = `${movimento.produto_id}:${movimento.equipe_id}`;
      const atual = mapa.get(chave);
      const efeito = movimento.tipo === "ENTRADA" || movimento.tipo === "DEVOLUCAO"
        ? movimento.quantidade
        : movimento.tipo === "SAIDA"
          ? -movimento.quantidade
          : (movimento.sinal ?? 1) * movimento.quantidade;
      mapa.set(chave, {
        produtoId: movimento.produto_id,
        equipeId: movimento.equipe_id,
        saldo: (atual?.saldo ?? 0) + efeito,
      });
    }
    return [...mapa.values()]
      .filter((item) => produtosAtivos.has(item.produtoId))
      .filter((item) => equipesAtivas.has(item.equipeId));
  }, [dados]);

  const estoquesDisponiveis = useMemo(() => {
    return posicoesInventariaveis
      .filter((item) => !equipeId || item.equipeId === equipeId)
      .sort((a, b) => {
        const pa = produtoMap.get(a.produtoId)?.nome ?? "";
        const pb = produtoMap.get(b.produtoId)?.nome ?? "";
        return pa.localeCompare(pb) || (equipeMap.get(a.equipeId) ?? "").localeCompare(equipeMap.get(b.equipeId) ?? "");
      });
  }, [posicoesInventariaveis, equipeId, produtoMap, equipeMap]);

  const obterIdsEstoqueInventariavel = (equipeFiltro?: string | null) => {
    return posicoesInventariaveis
      .filter((item) => !equipeFiltro || item.equipeId === equipeFiltro)
      .map((item) => `${item.produtoId}:${item.equipeId}`);
  };

  const planoInventario = useMemo<PlanoInventarioInteligente>(() => {
    if (!dados) return { periodo: criarPeriodoPadrao(30), posicoesAnalisadas: 0, posicoesComInventarioAberto: 0, equipesEnvolvidas: 0, altas: 0, medias: 0, acompanhar: 0, itens: [], criterios: [] };
    return calcularPlanoInventarioInteligente(dados.produtos, dados.movimentacoes, dados.equipes, dados.inventarios, dados.inventarioItens, criarPeriodoPadrao(30));
  }, [dados]);

  const resumoAcuracidade = useMemo(() => (dados ? calcularAcuracidadeInventarios(dados.inventarios, dados.inventarioItens, 8) : null), [dados]);

  const inventariosAbertos = useMemo(
    () => (dados?.inventarios ?? []).filter((inventario) => inventario.status === "ABERTO").sort((a, b) => b.data_abertura.localeCompare(a.data_abertura)),
    [dados?.inventarios],
  );

  const historicoInventarios = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (dados?.inventarios ?? [])
      .filter((inventario) => inventario.status !== "ABERTO")
      .filter((inventario) => statusFiltro === "TODOS" || inventario.status === statusFiltro)
      .filter((inventario) => !equipeFiltro || inventario.equipe_id === equipeFiltro)
      .filter((inventario) => {
        const data = (inventario.data_encerramento ?? inventario.data_abertura).slice(0, 10);
        return (!deFiltro || data >= deFiltro) && (!ateFiltro || data <= ateFiltro);
      })
      .filter((inventario) => {
        if (!termo) return true;
        const alvo = `${equipeMap.get(inventario.equipe_id ?? "") ?? ""} ${funcionarioMap.get(inventario.responsavel_id ?? "") ?? ""} ${inventario.observacao ?? ""}`.toLowerCase();
        return alvo.includes(termo);
      })
      .sort((a, b) => (b.data_encerramento ?? b.data_abertura).localeCompare(a.data_encerramento ?? a.data_abertura));
  }, [dados?.inventarios, busca, statusFiltro, equipeFiltro, deFiltro, ateFiltro, equipeMap, funcionarioMap]);

  const paginasHistorico = Math.max(1, Math.ceil(historicoInventarios.length / ITENS_POR_PAGINA_HISTORICO));
  const paginaHistoricoSegura = Math.min(paginaHistorico, paginasHistorico - 1);
  const historicoInventariosVisiveis = historicoInventarios.slice(
    paginaHistoricoSegura * ITENS_POR_PAGINA_HISTORICO,
    (paginaHistoricoSegura + 1) * ITENS_POR_PAGINA_HISTORICO,
  );

  const progressoInventariosAbertos = useMemo(() => {
    const mapa = new Map<string, { total: number; contados: number; divergencias: number }>();
    for (const inventario of inventariosAbertos) {
      mapa.set(
        inventario.id,
        resumoItensPorInventario.get(inventario.id) ?? { total: 0, contados: 0, divergencias: 0 },
      );
    }
    return mapa;
  }, [inventariosAbertos, resumoItensPorInventario]);

  const estoquesFiltradosNovo = useMemo(() => {
    const termo = produtoBusca.trim().toLowerCase();
    if (!termo) return estoquesDisponiveis;
    return estoquesDisponiveis.filter((item) => {
      const produto = produtoMap.get(item.produtoId);
      const equipe = equipeMap.get(item.equipeId) ?? "";
      return `${produto?.nome ?? ""} ${produto?.codigo ?? ""} ${equipe}`.toLowerCase().includes(termo);
    });
  }, [produtoBusca, estoquesDisponiveis, produtoMap, equipeMap]);

  const abrirNovo = () => {
    setModoRecomendado(false);
    setMostrarTodasRecomendadas(false);
    setEquipeId(null);
    setResponsavelId(null);
    setProdutoBusca("");
    setObservacao("");
    if (dados) {
      setEstoqueIds(obterIdsEstoqueInventariavel());
    } else {
      setEstoqueIds([]);
    }
    setNovoAberto(true);
  };

  const abrirNovoRecomendado = () => {
    if (!dados || !planoInventario.itens.length) return;
    setMostrarTodasRecomendadas(true);
    const ids = planoInventario.itens.map((item) => `${item.produtoId}:${item.equipeId}`);
    const equipes = [...new Set(planoInventario.itens.map((item) => item.equipeId))];
    setModoRecomendado(true);
    setResponsavelId(null);
    setProdutoBusca("");
    setObservacao("Inventário recomendado pelo Vigia de Inventário.");
    setEstoqueIds(ids);
    setEquipeId(equipes.length === 1 ? (equipes[0] ?? null) : null);
    setNovoAberto(true);
  };

  const trocarEquipeInventario = (novaEquipeId: string | null) => {
    setEquipeId(novaEquipeId);
    setProdutoBusca("");
    if (!dados) {
      setEstoqueIds([]);
      return;
    }

    if (modoRecomendado) {
      const idsRecomendados = planoInventario.itens
        .filter((item) => !novaEquipeId || item.equipeId === novaEquipeId)
        .map((item) => `${item.produtoId}:${item.equipeId}`);
      setEstoqueIds(idsRecomendados);
      return;
    }

    setEstoqueIds(obterIdsEstoqueInventariavel(novaEquipeId));
  };

  const carregarDetalhe = async (inventario: Inventario) => {
    setSelecionado(inventario);
    const registros = await inventarioRepo.itens(inventario.id);
    setItens(registros);
    setContagens(Object.fromEntries(registros.filter((i) => i.quantidade_contada != null).map((i) => [i.id, String(i.quantidade_contada)])));
    setObservacoesItem(Object.fromEntries(registros.map((i) => [i.id, i.observacao ?? ""])));
    setOperadorId(null);
    setParticipanteId(null);
    setEtagNuvem(null);
    if (projetoId) setSenhaSincronizacao(lerSenhaInventario(projetoId));
  };

  const sincronizarInventario = async (abrirSeNecessario = true) => {
    if (!projetoId || !selecionado) return;
    const senha = senhaSincronizacao.trim();
    if (senha.length < 16) {
      if (abrirSeNecessario) setSincronizacaoAberta(true);
      return;
    }
    try {
      setSincronizandoNuvem(true);
      const estado = await consultarInventarioNuvem({ data: { projetoId, inventarioId: selecionado.id, senha } });
      const etag = estado.etag;
      if (estado.existe) {
        const remoto = await baixarInventarioNuvem({ data: { projetoId, inventarioId: selecionado.id, senha } });
        const snapshot = await descriptografarInventario(remoto.envelope, projetoId, selecionado.id, senha);
        const mesclado = await inventarioRepo.mesclarSnapshotRemoto(snapshot);
        setSelecionado(mesclado.inventario);
        setItens(mesclado.itens);
        setContagens(Object.fromEntries(mesclado.itens.filter((i) => i.quantidade_contada != null).map((i) => [i.id, String(i.quantidade_contada)])));
        setObservacoesItem(Object.fromEntries(mesclado.itens.map((i) => [i.id, i.observacao ?? ""])));
      }
      const localAtual = await inventarioRepo.obter(selecionado.id);
      const itensAtuais = await inventarioRepo.itens(selecionado.id);
      if (!localAtual) throw new Error("Inventário local não encontrado.");
      const envelope = await criptografarInventario({ inventario: localAtual, itens: itensAtuais, gerado_em: new Date().toISOString(), dispositivo_id: dispositivoId() }, senha);
      const resposta = await enviarInventarioNuvem({ data: { projetoId, inventarioId: selecionado.id, senha, envelope, etagAtual: etag } });
      setEtagNuvem(resposta.etag);
      sessionStorage.setItem(chaveSenhaInventario(projetoId), JSON.stringify({ senha, expiraEm: Date.now() + 8 * 60 * 60 * 1000 }));
      toast.success("Inventário sincronizado com a nuvem.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível sincronizar o inventário.");
    } finally { setSincronizandoNuvem(false); }
  };

  const salvarSenhaESincronizar = async () => {
    if (senhaSincronizacao.trim().length < 16) { toast.error("A senha deve ter pelo menos 16 caracteres."); return; }
    if (!projetoId) { toast.error("Nenhum projeto ativo foi selecionado."); return; }
    sessionStorage.setItem(chaveSenhaInventario(projetoId), JSON.stringify({ senha: senhaSincronizacao.trim(), expiraEm: Date.now() + 8 * 60 * 60 * 1000 }));
    setSincronizacaoAberta(false);
    await sincronizarInventario(false);
    if (compartilharAposSenha) {
      setCompartilharAposSenha(false);
      await publicarPainelSelecionado();
    }
  };

  const publicarPainelSelecionado = async () => {
    if (!projetoId || !selecionado) return;
    const senha = lerSenhaInventario(projetoId) || senhaSincronizacao.trim();
    if (senha.length < 16) {
      setCompartilharAposSenha(true);
      setSincronizacaoAberta(true);
      toast.info("Informe a senha do projeto para publicar este painel.");
      return;
    }
    try {
      setPublicandoPainel(true);
      const publicacao = await montarPublicacaoPainelInventario(projetoId, selecionado.id);
      const resultado = await publicarPainelInventarioNuvem({ data: { projetoId, senha, publicacao } });
      const url = `${window.location.origin}/consulta-inventario?projeto=${encodeURIComponent(projetoId)}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 900, margin: 2, errorCorrectionLevel: "H", color: { dark: "#17324d", light: "#ffffff" } });
      setPainelInventario({ url, qrDataUrl, publicadoEm: resultado.atualizadoEm, publicados: resultado.publicados });
      setCompartilhamentoAberto(true);
      toast.success(`${resultado.publicados} funcionário(s) autorizado(s) no painel.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível publicar o painel do inventário.");
    } finally { setPublicandoPainel(false); }
  };

  const copiarPainelInventario = async () => {
    if (!painelInventario) return;
    await navigator.clipboard.writeText(painelInventario.url);
    toast.success("Link do inventário copiado.");
  };

  const fecharParticipanteDialog = () => {
    setParticipanteDialog(null);
    setParticipanteId(null);
    setPin("");
  };

  const concluirParticipante = async () => {
    if (!selecionado || !participanteId) {
      toast.error("Selecione o funcionário envolvido.");
      return;
    }
    const funcionario = dados?.funcionarios.find((item) => item.id === participanteId);
    if (!funcionario) return;
    try {
      if (participanteDialog === "adicionar") {
        const atualizado = await inventarioRepo.adicionarParticipante(selecionado.id, funcionario.id, selecionado.responsavel_id);
        setSelecionado(atualizado);
        fecharParticipanteDialog();
        toast.success("Funcionário adicionado ao inventário.");
      } else {
        if (!funcionario.pin_hash || !funcionario.pin_salt || !funcionario.pin_iteracoes) throw new Error("Este funcionário ainda não possui PIN. Cadastre-o antes de liberar o acesso.");
        if (!(await verificarPin(pin, funcionario as typeof funcionario & { pin_hash: string; pin_salt: string; pin_iteracoes: number }))) throw new Error("PIN incorreto. Acesso não liberado.");
        await inventarioRepo.registrarAcesso(selecionado.id, funcionario.id);
        setOperadorId(funcionario.id);
        fecharParticipanteDialog();
        toast.success(`Acesso liberado para ${funcionario.nome}.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível validar o acesso.");
    }
  };

  const criar = async (): Promise<void> => {
    if (!projetoId) return;
    if (!estoqueIds.length) {
      toast.error("Selecione pelo menos um item de estoque.");
      return;
    }
    try {
      setSalvando(true);
      const inventario = await inventarioRepo.abrir({
        projetoId,
        equipeId,
        estoques: estoqueIds.flatMap((key) => {
          const [produtoId, equipeIdDoEstoque] = key.split(":");
          if (!produtoId || !equipeIdDoEstoque) return [];
          return [{ produtoId, equipeId: equipeIdDoEstoque }];
        }),
        responsavelId,
        observacao,
        modoRecomendado,
      });

      if (modoRecomendado) {
        try {
          const prioridade = planoInventario.altas > 0 ? "alta" : planoInventario.medias > 0 ? "media" : "info";
          const chavePlano = [...estoqueIds].sort().join("|");
          await inteligenciaRepo.iniciar({
            projetoId,
            chave: `inventario:plano:${planoInventario.periodo.de}:${planoInventario.periodo.ate}:${chavePlano}`,
            assinatura: "INVENTARIO:PLANO_RECOMENDADO",
            origem: "INVENTARIO",
            tipo: "PLANO_RECOMENDADO",
            prioridade,
            titulo: "Inventário recomendado pelo motor de prioridade",
            descricao: `${estoqueIds.length} posição(ões) foram selecionadas para conferência e transformadas em um inventário real após revisão manual.`,
            regra: "Plano de conferência baseado em risco de saldo, estoque mínimo, cobertura, atividade e histórico de inventário.",
            referenciaId: inventario.id,
          });
        } catch {
          toast.warning("Inventário aberto, mas não foi possível registrar o acompanhamento da recomendação.");
        }
      }

      setNovoAberto(false);
      toast.success("Inventário aberto.");
      await carregarDetalhe(inventario);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível abrir o inventário.");
    } finally { setSalvando(false); }
  };

  const salvarContagem = async (item: InventarioItem): Promise<void> => {
    const valor = Number((contagens[item.id] ?? "").replace(",", "."));
    if (!Number.isFinite(valor) || valor < 0) {
      toast.error("Informe uma contagem válida.");
      return;
    }
    try {
      if (!operadorId) {
        toast.error("Desbloqueie o inventário com o PIN de um funcionário envolvido antes de contar.");
        return;
      }
      await inventarioRepo.iniciarConferencia(item.inventario_id, item.id, operadorId, dispositivoId());
      await inventarioRepo.registrarContagem(item.inventario_id, item.id, valor, observacoesItem[item.id], operadorId, dispositivoId());
      const atualizado = await inventarioRepo.obter(item.inventario_id);
      setSelecionado(atualizado ?? selecionado);
      setItens((atual) => atual.map((i) => i.id === item.id ? { ...i, quantidade_contada: valor, observacao: observacoesItem[item.id] || null, conferido_por_id: operadorId, bloqueado_por_id: null, bloqueio_expira_em: null } : i));
      toast.success("Contagem registrada.");
      if (senhaSincronizacao.length >= 16) void sincronizarInventario(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível registrar a contagem."); }
  };

  const solicitarEncerramento = () => {
    if (!selecionado || selecionado.status !== "ABERTO") return;
    setRevisaoAberta(true);
  };

  const encerrar = async () => {
    if (!selecionado) return;
    try {
      setSalvando(true);
      const resultado = await inventarioService.encerrar(selecionado.id);
      const feedback = resultado.diferencas > 0 ? "CONFIRMADO" : "NAO_CONFIRMADO";
      const detalhe = resultado.diferencas > 0
        ? `${resultado.diferencas} posição(ões) apresentaram divergência na conferência física.`
        : "A conferência não encontrou divergências entre sistema e contagem nas posições contadas.";
      await inteligenciaRepo.concluirPorReferencia("INVENTARIO", selecionado.id, feedback, detalhe);
      setRevisaoAberta(false);
      setSelecionado(null);
      setItens([]);
      setContagens({});
      toast.success(resultado.ajustesGerados ? `${resultado.ajustesGerados} ajuste(s) gerado(s). Inventário encerrado.` : "Inventário encerrado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível encerrar o inventário.");
    } finally {
      setSalvando(false);
    }
  };

  const abrirInferencia = async () => {
    if (!selecionado || selecionado.status !== "CONCLUIDO") return;
    try {
      setCarregandoInferencia(true);
      const resultado = await inventarioService.obterInferencia(selecionado.id);
      setInferencia(resultado.itens);
      setInferenciaAberta(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível calcular a inferência do estoque.");
    } finally {
      setCarregandoInferencia(false);
    }
  };

  const aplicarInferencia = async () => {
    if (!selecionado) return;
    try {
      setSalvando(true);
      const resultado = await inventarioService.aplicarAjustes(selecionado.id);
      setInferenciaAberta(false);
      if (resultado.jaAplicado) {
        toast.info("Este inventário já foi aplicado ao estoque.");
      } else {
        toast.success(resultado.ajustesGerados ? `${resultado.ajustesGerados} ajuste(s) de estoque realizado(s).` : "O estoque já estava de acordo com a contagem.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível aplicar a inferência ao estoque.");
    } finally {
      setSalvando(false);
    }
  };

  const cancelar = async () => {
    if (!selecionado || !confirm("Cancelar este inventário? Nenhum ajuste será gerado.")) return;
    try {
      await inventarioRepo.cancelar(selecionado.id);
      const atualizado = await inventarioRepo.obter(selecionado.id);
      if (atualizado) await carregarDetalhe(atualizado);
      toast.success("Inventário cancelado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível cancelar o inventário."); }
  };

  const movimentosAjusteInventario = useMemo(() => {
    if (!selecionado || !dados) return [];
    const marcador = `Ajuste gerado pelo inventário ${selecionado.id}.`;
    return dados.movimentacoes
      .filter((movimento) => movimento.tipo === "AJUSTE" && movimento.observacao === marcador)
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [dados, selecionado]);

  const resumoItensSelecionados = useMemo(() => {
    let contados = 0;
    let divergencias = 0;
    const semContagem: InventarioItem[] = [];
    const itensDivergentes: InventarioItem[] = [];
    for (const item of itens) {
      if (item.quantidade_contada == null) {
        semContagem.push(item);
        continue;
      }
      contados += 1;
      if (Math.abs(item.quantidade_contada - item.quantidade_sistema) > Number.EPSILON) {
        divergencias += 1;
        itensDivergentes.push(item);
      }
    }
    return { contados, divergencias, semContagem, itensDivergentes };
  }, [itens]);

  if (!projetoId) return <p className="text-sm text-muted-foreground">Selecione um projeto para utilizar o inventário.</p>;
  if (!config || !dados) return <p className="text-sm text-muted-foreground">Carregando inventário…</p>;
  if (!config.inventario.habilitado) return <Card><CardContent className="p-8 text-center"><ClipboardList className="mx-auto size-10 text-muted-foreground" /><p className="mt-3 font-medium">Inventário desabilitado</p><p className="mt-1 text-sm text-muted-foreground">Habilite o inventário nas Configurações do projeto.</p></CardContent></Card>;

  const { contados, divergencias: diferencas, semContagem, itensDivergentes } = resumoItensSelecionados;
  const recomendados = planoInventario.itens;
  const equipesRecomendadas = new Set(recomendados.map((item) => item.equipeId));
  const escopoRecomendadoCompleto = !config.inventario.permitir_inventario_parcial && equipesRecomendadas.size === 1
    ? estoquesDisponiveis.filter((item) => item.equipeId === [...equipesRecomendadas][0]).length === recomendados.length
    : false;
  const recomendadosSelecionaveis = config.inventario.permitir_inventario_parcial || escopoRecomendadoCompleto;
  const ultimoInventario = resumoAcuracidade?.ultimoInventario ?? null;
  const recomendadosVisiveis = mostrarTodasRecomendadas ? recomendados : recomendados.slice(0, 9);

  return (
    <div className="space-y-7 pb-10">
      <header className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2"><ClipboardCheck className="size-7 text-primary" /><h1 className="font-display text-3xl font-bold uppercase">Inventário</h1></div>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Conferência física orientada por prioridade, com execução assistida e histórico auditável. A inteligência recomenda; o almoxarife confirma.</p>
          </div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => document.getElementById("inventarios-historico")?.scrollIntoView({ behavior: "smooth", block: "start" })}><History className="mr-2 size-4" />Histórico</Button><Button onClick={abrirNovo}><Plus className="mr-2 size-4" />Novo inventário</Button></div>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className={inventariosAbertos.length ? "border-amber-200 bg-amber-50/60" : ""}><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Em andamento</p><p className="mt-1 text-2xl font-semibold">{inventariosAbertos.length}</p><p className="mt-1 text-xs text-muted-foreground">Inventários abertos aguardando contagem.</p></CardContent></Card>
        <Card className={recomendados.length ? "border-red-200 bg-red-50/50" : ""}><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Posições prioritárias</p><p className="mt-1 text-2xl font-semibold">{recomendados.length}</p><p className="mt-1 text-xs text-muted-foreground">{planoInventario.altas} alta · {planoInventario.medias} média · {planoInventario.acompanhar} acompanhar</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Último inventário</p><p className="mt-1 text-lg font-semibold">{ultimoInventario ? dataFmt(ultimoInventario.data) : "Ainda não há"}</p><p className="mt-1 text-xs text-muted-foreground">Acuracidade: {ultimoInventario ? `${fmt(ultimoInventario.acuracidadePorPosicoes)}%` : "—"}</p></CardContent></Card>
        <Card className={ultimoInventario && ultimoInventario.itensDivergentes > 0 ? "border-amber-200 bg-amber-50/60" : ""}><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Divergências recentes</p><p className="mt-1 text-2xl font-semibold">{ultimoInventario?.itensDivergentes ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">Posições divergentes no último inventário concluído.</p></CardContent></Card>
      </section>

      <section className="rounded-2xl border border-sidebar-primary/20 bg-sidebar-primary/[0.03] p-5 shadow-sm">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex items-center gap-2"><span className="flex size-10 items-center justify-center rounded-xl bg-sidebar-primary/10 text-sidebar-primary"><Sparkles className="size-5" /></span><div><p className="font-display text-sm font-semibold uppercase tracking-wide">Plano de inventário recomendado</p><p className="text-xs text-muted-foreground">Transforma sinais de estoque e histórico físico em uma fila de conferência executável.</p></div></div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs"><Badge variant="outline" className="border-red-200 bg-red-50 text-red-700"><ShieldAlert className="mr-1 size-3.5" />{planoInventario.altas} alta</Badge><Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">{planoInventario.medias} média</Badge><Badge variant="outline">{planoInventario.equipesEnvolvidas} equipe(s) envolvida(s)</Badge><Badge variant="outline">Janela: {planoInventario.periodo.de.split("-").reverse().join("/")} → {planoInventario.periodo.ate.split("-").reverse().join("/")}</Badge></div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row"><Button onClick={abrirNovoRecomendado} disabled={!recomendados.length || !recomendadosSelecionaveis}><ClipboardCheck className="mr-2 size-4" />Criar inventário recomendado</Button><Button variant="outline" onClick={() => document.getElementById("inventario-posicoes-recomendadas")?.scrollIntoView({ behavior: "smooth", block: "start" })} disabled={!recomendados.length}><ListFilter className="mr-2 size-4" />Revisar posições</Button></div>
        </div>
        {!recomendadosSelecionaveis && recomendados.length ? <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><p className="font-semibold">O plano recomendado não pode ser aberto diretamente com a configuração atual.</p><p className="mt-1">O projeto exige inventário completo, mas a recomendação contém apenas parte das posições ou envolve mais de uma equipe. Use “Revisar posições” para analisar o plano ou habilite inventário parcial nas configurações.</p></div> : null}
        <div id="inventario-posicoes-recomendadas" className="mt-5 scroll-mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{recomendados.length ? `Mostrando ${recomendadosVisiveis.length} de ${recomendados.length} posição(ões) recomendada(s).` : "Nenhuma posição recomendada."}</span>
            {recomendados.length > 9 ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setMostrarTodasRecomendadas((atual) => !atual)}>
                {mostrarTodasRecomendadas ? "Mostrar resumo" : `Ver todas as ${recomendados.length} posições`}
              </Button>
            ) : null}
          </div>
          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {recomendadosVisiveis.map((item) => { const produto = produtoMap.get(item.produtoId); const unidade = unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? ""; const equipe = equipeMap.get(item.equipeId) ?? "Equipe"; return <Card key={`${item.produtoId}:${item.equipeId}`} className="border bg-background shadow-none"><CardContent className="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{produto?.nome ?? "Produto"}</p><p className="text-xs text-muted-foreground">{equipe} · {fmt(item.estoqueAtual)} {unidade}</p></div><Badge variant="outline" className={item.prioridade === "alta" ? "border-red-200 bg-red-50 text-red-700" : item.prioridade === "media" ? "border-amber-200 bg-amber-50 text-amber-700" : "border-slate-200 bg-slate-50 text-slate-700"}>{item.prioridade === "alta" ? "Alta" : item.prioridade === "media" ? "Média" : "Acompanhar"}</Badge></div><div className="mt-3 grid grid-cols-2 gap-2 text-xs"><div><p className="text-muted-foreground">Pontuação</p><p className="font-semibold">{item.pontos} pontos</p></div><div><p className="text-muted-foreground">Cobertura</p><p className="font-semibold">{item.coberturaDias == null ? "—" : `${fmt(item.coberturaDias)} dias`}</p></div><div><p className="text-muted-foreground">Saídas</p><p className="font-semibold">{item.saidas30Dias} / 30d</p></div><div><p className="text-muted-foreground">Inventário</p><p className="font-semibold">{item.diasDesdeInventario == null ? "Nunca" : `${item.diasDesdeInventario} dias`}</p></div></div><div className="mt-3 flex flex-wrap gap-1">{item.motivos.slice(0, 3).map((motivo) => <Badge key={motivo.codigo} variant="secondary" className="font-normal">{motivo.label} · +{motivo.pontos}</Badge>)}</div></CardContent></Card>; })}
            {!recomendados.length ? <Card className="border-dashed lg:col-span-2 xl:col-span-3"><CardContent className="flex min-h-28 items-center gap-3 p-5 text-sm text-muted-foreground"><CheckCircle2 className="size-5 text-emerald-600" />Nenhuma posição atingiu o limite mínimo de recomendação. O inventário manual continua disponível.</CardContent></Card> : null}
          </div>
        </div>
        <details className="mt-5 rounded-xl border bg-background/80 p-4"><summary className="cursor-pointer text-sm font-semibold">Como o sistema prioriza</summary><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{planoInventario.criterios.map((criterio) => <div key={criterio.label} className="rounded-lg border bg-muted/20 p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{criterio.label}</span><Badge variant="outline">{criterio.pontos}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{criterio.condicao}</p></div>)}</div><p className="mt-3 text-xs text-muted-foreground">Alta = 6+ pontos · Média = 3–5 · Acompanhar = 1–2. Posições já incluídas em inventário aberto saem da recomendação.</p></details>
      </section>

      <section className="space-y-3"><div className="flex items-end justify-between gap-3"><div><h2 className="font-display text-lg font-semibold uppercase">Inventários em andamento</h2><p className="mt-1 text-sm text-muted-foreground">O que já está em execução ganha prioridade sobre novas recomendações.</p></div><Badge variant="outline">{inventariosAbertos.length}</Badge></div>{inventariosAbertos.length ? <div className="grid gap-3 lg:grid-cols-2">{inventariosAbertos.map((inventario) => { const progresso = progressoInventariosAbertos.get(inventario.id) ?? { total: 0, contados: 0, divergencias: 0 }; const pct = progresso.total ? (progresso.contados / progresso.total) * 100 : 0; return <Card key={inventario.id} className="cursor-pointer border-amber-200 bg-amber-50/40 shadow-sm transition hover:border-amber-300" onClick={() => void carregarDetalhe(inventario)}><CardContent className="p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{inventario.equipe_id ? (equipeMap.get(inventario.equipe_id) ?? "Equipe") : "Inventário geral"}</p><p className="text-xs text-muted-foreground">Responsável: {funcionarioMap.get(inventario.responsavel_id ?? "") ?? "Não informado"} · {dataFmt(inventario.data_abertura)}</p></div>{statusBadge(inventario.status)}</div><div className="mt-4"><div className="flex items-center justify-between text-xs"><span>{progresso.contados} / {progresso.total} posições contadas</span><span>{fmt(pct)}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, pct)}%` }} /></div></div><div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{progresso.divergencias ? <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">{progresso.divergencias} divergência(s)</Badge> : <Badge variant="outline">Sem divergências registradas</Badge>}<span>Última atividade: {dataFmt(inventario.atualizado_em)}</span></div><div className="mt-4 flex justify-end"><Button size="sm" variant="outline">Continuar inventário<ArrowRight className="ml-2 size-3.5" /></Button></div></CardContent></Card>; })}</div> : <Card className="border-dashed"><CardContent className="p-8 text-center text-sm text-muted-foreground">Não há inventários abertos no momento.</CardContent></Card>}</section>

      <section className="space-y-3">
        <AcompanhamentoInteligencia projetoId={projetoId} origens={["INVENTARIO"]} compact />
      </section>

      <section id="inventarios-historico" className="space-y-3 scroll-mt-6"><div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><div className="flex items-center gap-2"><History className="size-5 text-sidebar-primary" /><h2 className="font-display text-lg font-semibold uppercase">Histórico de inventários</h2></div><p className="mt-1 text-sm text-muted-foreground">Concluídos e cancelados, com filtros próprios para auditoria e consulta.</p></div><Badge variant="outline">{historicoInventarios.length} registro(s)</Badge></div><Card><CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-5"><div className="xl:col-span-2"><Label>Buscar</Label><div className="relative mt-1.5"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Responsável, equipe ou observação…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div></div><div><Label>Status</Label><select className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm" value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value as typeof statusFiltro)}><option value="TODOS">Todos</option><option value="CONCLUIDO">Concluídos</option><option value="CANCELADO">Cancelados</option></select></div><div><Label>Equipe</Label><select className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm" value={equipeFiltro} onChange={(e) => setEquipeFiltro(e.target.value)}><option value="">Todas</option>{equipesAtivasOpcoes.map((equipe) => <option key={equipe.value} value={equipe.value}>{equipe.label}</option>)}</select></div><div className="grid grid-cols-2 gap-2"><div><Label>De</Label><Input className="mt-1.5" type="date" value={deFiltro} onChange={(e) => setDeFiltro(e.target.value)} /></div><div><Label>Até</Label><Input className="mt-1.5" type="date" value={ateFiltro} onChange={(e) => setAteFiltro(e.target.value)} /></div></div></CardContent></Card>{historicoInventarios.length ? <div className="overflow-hidden rounded-2xl border bg-card"><div className="divide-y">{historicoInventariosVisiveis.map((inventario) => { const resumo = resumoItensPorInventario.get(inventario.id) ?? { total: 0, contados: 0, divergencias: 0 }; const contadosHistorico = resumo.contados; const divergentesHistorico = resumo.divergencias; return <button key={inventario.id} type="button" onClick={() => void carregarDetalhe(inventario)} className="flex w-full flex-col gap-3 px-4 py-4 text-left transition hover:bg-muted/30 md:flex-row md:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{inventario.equipe_id ? (equipeMap.get(inventario.equipe_id) ?? "Equipe") : "Inventário geral"}</p>{statusBadge(inventario.status)}</div><p className="mt-1 text-xs text-muted-foreground">{dataFmt(inventario.data_encerramento ?? inventario.data_abertura)} · responsável: {funcionarioMap.get(inventario.responsavel_id ?? "") ?? "Não informado"}</p></div><div className="grid grid-cols-3 gap-4 text-xs md:w-auto"><div><p className="text-muted-foreground">Posições</p><p className="font-semibold">{resumo.total}</p></div><div><p className="text-muted-foreground">Contadas</p><p className="font-semibold">{contadosHistorico}</p></div><div><p className="text-muted-foreground">Divergências</p><p className="font-semibold">{divergentesHistorico}</p></div></div><ArrowRight className="hidden size-4 text-muted-foreground md:block" /></button>; })}</div></div> : <Card className="border-dashed"><CardContent className="p-8 text-center text-sm text-muted-foreground">Nenhum inventário corresponde aos filtros atuais.</CardContent></Card>}{historicoInventarios.length ? <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"><span className="text-muted-foreground">Página {paginaHistoricoSegura + 1} de {paginasHistorico} · {historicoInventarios.length} registro(s)</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={paginaHistoricoSegura === 0} onClick={() => setPaginaHistorico((atual) => Math.max(0, atual - 1))}><ChevronLeft className="mr-1 size-4" />Anterior</Button><Button type="button" size="sm" variant="outline" disabled={paginaHistoricoSegura >= paginasHistorico - 1} onClick={() => setPaginaHistorico((atual) => Math.min(paginasHistorico - 1, atual + 1))}>Próxima<ChevronRight className="ml-1 size-4" /></Button></div></div> : null}</section>

      <Dialog open={novoAberto} onOpenChange={setNovoAberto}>
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="shrink-0 border-b px-5 py-4 sm:px-6">
            <DialogTitle>{modoRecomendado ? "Revisar inventário recomendado" : "Abrir inventário"}</DialogTitle>
            <p className="text-sm text-muted-foreground">{modoRecomendado ? "As posições foram pré-selecionadas pelo motor de prioridade. Revise o escopo, equipe e responsável antes de confirmar." : "A equipe é opcional. Quando o inventário parcial estiver habilitado, você pode selecionar posições específicas; sem isso, o escopo segue as regras do projeto."}</p>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Equipe do estoque <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                <Combobox
                  value={equipeId}
                  onChange={trocarEquipeInventario}
                  placeholder="Todas as equipes — inventário geral"
                  opcoes={equipesAtivasOpcoes}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Responsável{config.inventario.exigir_responsavel ? " *" : ""}</Label>
                <Combobox
                  value={responsavelId}
                  onChange={setResponsavelId}
                  placeholder="Opcional"
                  opcoes={funcionariosAtivosOpcoes}
                />
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <Label>Produtos a contar</Label>
                  <p className="text-xs text-muted-foreground">
                    O saldo será congelado no momento da abertura. {!equipeId ? "Sem equipe, todos os produtos com estoque no projeto são incluídos no inventário geral." : config.inventario.permitir_inventario_parcial ? "Você pode selecionar apenas os produtos que serão contados." : "A configuração exige a contagem de todos os produtos da equipe."}
                  </p>
                </div>
                <div className="w-full sm:w-72">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="pl-9" placeholder="Pesquisar produto…" value={produtoBusca} onChange={(e) => setProdutoBusca(e.target.value)} />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border bg-muted/20 px-3 py-2 text-xs">
                <span>{estoquesFiltradosNovo.length} produto(s) exibido(s)</span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEstoqueIds((ids) => [...new Set([...ids, ...estoquesFiltradosNovo.map((item) => `${item.produtoId}:${item.equipeId}`)])])}
                    disabled={!estoquesFiltradosNovo.length || !config.inventario.permitir_inventario_parcial}
                  >
                    Selecionar exibidos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEstoqueIds([])}
                    disabled={!estoqueIds.length || !config.inventario.permitir_inventario_parcial}
                  >
                    Limpar
                  </Button>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border">
                <div className="max-h-[46vh] overflow-y-auto">
                  {estoquesFiltradosNovo.map((item) => {
                    const produto = produtoMap.get(item.produtoId);
                    if (!produto) return null;
                    const chave = `${item.produtoId}:${item.equipeId}`;
                    const marcado = estoqueIds.includes(chave);
                    const unidade = produto.unidade_id ? unidadeMap.get(produto.unidade_id) : undefined;
                    return (
                      <label key={chave} className="flex cursor-pointer items-center gap-3 border-b p-3 last:border-0 hover:bg-muted/30">
                        <Checkbox
                          checked={marcado}
                          disabled={!config.inventario.permitir_inventario_parcial}
                          onCheckedChange={(checked) => setEstoqueIds((ids) => checked ? [...new Set([...ids, chave])] : ids.filter((id) => id !== chave))}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{produto.nome}</span>
                          <span className="text-xs text-muted-foreground">{produto.codigo ?? "Sem código"} · {equipeMap.get(item.equipeId) ?? "Equipe"}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="num block text-sm font-medium">{fmt(item.saldo)} {unidade?.sigla ?? ""}</span>
                          <span className="text-[11px] text-muted-foreground">estoque atual</span>
                        </span>
                      </label>
                    );
                  })}
                  {!estoquesFiltradosNovo.length && (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      {equipeId ? "Nenhum estoque encontrado para esta equipe." : "Nenhum estoque encontrado no projeto."}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-1.5">
              <Label>Observação</Label>
              <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Observações do inventário…" />
            </div>
          </div>

          <DialogFooter className="sticky bottom-0 z-10 shrink-0 border-t bg-background/95 px-5 py-3 backdrop-blur sm:px-6">
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
                  {estoqueIds.length} item(ns) selecionado(s)
                </div>
                {modoRecomendado ? <span className="hidden text-xs text-muted-foreground sm:inline">Escopo sugerido pela inteligência — revisão manual obrigatória</span> : (!config.inventario.permitir_inventario_parcial ? <span className="hidden text-xs text-muted-foreground sm:inline">Inventário completo conforme configuração</span> : null)}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setNovoAberto(false)}>Cancelar</Button>
                <Button onClick={() => void criar()} disabled={salvando || !estoqueIds.length}>
                  {salvando ? "Abrindo…" : "Abrir inventário"}
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selecionado} onOpenChange={(open) => !open && setSelecionado(null)}>
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="shrink-0 border-b px-5 py-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <DialogTitle className="flex flex-wrap items-center gap-2">
                Inventário · {equipeMap.get(selecionado?.equipe_id ?? "") ?? "Inventário geral"}
                {selecionado ? statusBadge(selecionado.status) : null}
              </DialogTitle>
              {selecionado ? <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => void publicarPainelSelecionado()} disabled={publicandoPainel}><QrCode className="mr-2 size-4" />{publicandoPainel ? "Publicando…" : "Compartilhar painel"}</Button><Button type="button" size="sm" variant="outline" onClick={() => void sincronizarInventario()} disabled={sincronizandoNuvem}><Cloud className="mr-2 size-4" />{sincronizandoNuvem ? "Sincronizando…" : "Sincronizar"}</Button></div> : null}
            </div>
          </DialogHeader>

          {selecionado && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
                <div className="space-y-5">
                  <div className="grid gap-3 rounded-2xl border bg-muted/10 p-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div><p className="text-xs text-muted-foreground">Abertura</p><p className="mt-1 text-sm font-medium">{dataFmt(selecionado.data_abertura)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Encerramento</p><p className="mt-1 text-sm font-medium">{dataFmt(selecionado.data_encerramento)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Responsável</p><p className="mt-1 text-sm font-medium">{funcionarioMap.get(selecionado.responsavel_id ?? "") ?? "Não informado"}</p></div>
                    <div><p className="text-xs text-muted-foreground">Escopo</p><p className="mt-1 text-sm font-medium">{selecionado.equipe_id ? (equipeMap.get(selecionado.equipe_id) ?? "Equipe") : "Projeto completo"}</p></div>
                    {selecionado.observacao ? <div className="sm:col-span-2 lg:col-span-4"><p className="text-xs text-muted-foreground">Observação</p><p className="mt-1 whitespace-pre-wrap text-sm">{selecionado.observacao}</p></div> : null}
                  </div>

                  {selecionado.status === "ABERTO" ? (
                    <section className="rounded-2xl border border-sidebar-primary/25 bg-sidebar-primary/[0.04] p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2"><KeyRound className="size-4 text-sidebar-primary" /><p className="font-semibold">Equipe envolvida e acesso</p></div>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">Cada operador deve liberar o próprio acesso com o PIN cadastrado. O item fica reservado por até 10 minutos durante a conferência.</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={() => setParticipanteDialog("adicionar")}><Plus className="mr-2 size-4" />Adicionar envolvido</Button>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <div className="space-y-1.5">
                          <Label>Funcionário que está conferindo</Label>
                          <Combobox
                            value={operadorId}
                            onChange={(value) => { setParticipanteId(value); setParticipanteDialog("desbloquear"); }}
                            placeholder="Selecione e informe o PIN"
                            opcoes={(selecionado.participantes ?? []).map((participante) => ({ value: participante.funcionario_id, label: funcionarioMap.get(participante.funcionario_id) ?? "Funcionário" }))}
                          />
                        </div>
                        <div className="flex min-h-10 items-center gap-2 rounded-lg border bg-background px-3 text-xs text-muted-foreground">
                          {operadorId ? <><Unlock className="size-4 text-emerald-600" /> Acesso liberado</> : <><LockKeyhole className="size-4" /> Acesso bloqueado</>}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(selecionado.participantes ?? []).map((participante) => <Badge key={participante.funcionario_id} variant="outline" className={participante.funcionario_id === operadorId ? "border-emerald-300 bg-emerald-50 text-emerald-700" : ""}>{funcionarioMap.get(participante.funcionario_id) ?? "Funcionário"}{participante.ultimo_acesso_em ? " · acessou" : ""}</Badge>)}
                        {!selecionado.participantes?.length ? <span className="text-xs text-amber-700">Nenhum envolvido foi liberado ainda.</span> : null}
                      </div>
                    </section>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Posições</p><p className="mt-1 text-2xl font-bold">{itens.length}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Contadas</p><p className="mt-1 text-2xl font-bold">{contados}</p><p className="mt-1 text-xs text-muted-foreground">{itens.length ? Math.round((contados / itens.length) * 100) : 0}% concluído</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Sem diferença</p><p className="mt-1 text-2xl font-bold">{Math.max(0, contados - diferencas)}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Com diferença</p><p className="mt-1 text-2xl font-bold">{diferencas}</p></CardContent></Card>
                  </div>

                  <div className="overflow-hidden rounded-xl border">
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/30">
                          <tr className="border-b">
                            <th className="px-4 py-3 text-left">Produto</th>
                            <th className="px-4 py-3 text-left">Equipe</th>
                            <th className="px-4 py-3 text-right">Sistema</th>
                            <th className="px-4 py-3 text-left">Un.</th>
                            <th className="px-4 py-3 text-right">Contagem</th>
                            <th className="px-4 py-3 text-right">Diferença</th>
                            <th className="px-4 py-3 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody>
                          {itens.map((item) => {
                            const produto = produtoMap.get(item.produto_id);
                            const diff = item.quantidade_contada == null ? null : item.quantidade_contada - item.quantidade_sistema;
                            return (
                              <tr key={item.id} className="border-b last:border-0">
                                <td className="px-4 py-3"><p className="font-medium">{produto?.nome ?? "Produto"}</p><p className="text-xs text-muted-foreground">{produto?.codigo ?? "Sem código"}</p></td>
                                <td className="px-4 py-3">{equipeMap.get(item.equipe_id) ?? "—"}</td>
                                <td className="num px-4 py-3 text-right">{fmt(item.quantidade_sistema)}</td>
                                <td className="px-4 py-3 text-left">{unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? "—"}</td>
                                <td className="px-4 py-3 text-right">
                                  {selecionado.status === "ABERTO" ? <Input disabled={!operadorId} className="ml-auto w-32 text-right" type="number" min="0" step="any" value={contagens[item.id] ?? ""} onChange={(e) => setContagens({ ...contagens, [item.id]: e.target.value })} /> : <span>{item.quantidade_contada == null ? "—" : fmt(item.quantidade_contada)}</span>}
                                </td>
                                <td className="num px-4 py-3 text-right font-semibold">{diff == null ? "—" : `${diff > 0 ? "+" : ""}${fmt(diff)}`}</td>
                                <td className="px-4 py-3 text-right">{selecionado.status === "ABERTO" ? <div className="flex flex-col items-end gap-2"><Input disabled={!operadorId} className="w-48" placeholder="Observação da contagem" value={observacoesItem[item.id] ?? ""} onChange={(e) => setObservacoesItem({ ...observacoesItem, [item.id]: e.target.value })} /><Button disabled={!operadorId} size="sm" variant="outline" onClick={() => void salvarContagem(item)}>Salvar</Button></div> : <span className="text-xs text-muted-foreground">{item.observacao ?? "—"}</span>}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y md:hidden">
                      {itens.map((item) => {
                        const produto = produtoMap.get(item.produto_id);
                        const diff = item.quantidade_contada == null ? null : item.quantidade_contada - item.quantidade_sistema;
                        return (
                          <div key={item.id} className="space-y-3 p-4">
                            <div>
                              <p className="font-medium">{produto?.nome ?? "Produto"}</p>
                              <p className="text-xs text-muted-foreground">Equipe: {equipeMap.get(item.equipe_id) ?? "—"} · Sistema: {fmt(item.quantidade_sistema)} {unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? ""}</p>
                            </div>
                            {selecionado.status === "ABERTO" ? (
                              <>
                                <Input disabled={!operadorId} type="number" min="0" step="any" value={contagens[item.id] ?? ""} onChange={(e) => setContagens({ ...contagens, [item.id]: e.target.value })} placeholder="Quantidade contada" />
                                <Textarea disabled={!operadorId} value={observacoesItem[item.id] ?? ""} onChange={(e) => setObservacoesItem({ ...observacoesItem, [item.id]: e.target.value })} placeholder="Observação desta contagem (opcional)" />
                                <Button disabled={!operadorId} className="w-full" variant="outline" onClick={() => void salvarContagem(item)}>Salvar contagem</Button>
                              </>
                            ) : <><p className="text-sm">Contado: {item.quantidade_contada == null ? "—" : fmt(item.quantidade_contada)}</p><p className="text-xs text-muted-foreground">{item.observacao ?? "Sem observação"}</p></>}
                            <p className="text-sm font-semibold">Diferença: {diff == null ? "—" : `${diff > 0 ? "+" : ""}${fmt(diff)}`}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {selecionado.status !== "ABERTO" ? (
                    <div className="rounded-2xl border">
                      <div className="flex items-center gap-2 border-b px-4 py-3">
                        <History className="size-4 text-muted-foreground" />
                        <div><p className="font-semibold">Histórico do inventário</p><p className="text-xs text-muted-foreground">Registros gerados a partir do encerramento deste inventário.</p></div>
                      </div>
                      <div className="p-4">
                        <div className="flex items-center justify-between rounded-xl bg-muted/20 px-3 py-3 text-sm">
                          <span>Ajustes de estoque gerados</span>
                          <Badge variant="secondary">{movimentosAjusteInventario.length}</Badge>
                        </div>
                        {movimentosAjusteInventario.length > 0 ? (
                          <div className="mt-3 divide-y rounded-xl border">
                            {movimentosAjusteInventario.map((movimento) => {
                              const produto = produtoMap.get(movimento.produto_id);
                              const equipe = equipeMap.get(movimento.equipe_id) ?? "Equipe";
                              const entrada = (movimento.sinal ?? 1) > 0;
                              return (
                                <div key={movimento.id} className="flex items-center justify-between gap-3 px-3 py-3 text-sm">
                                  <div className="min-w-0">
                                    <p className="truncate font-medium">{produto?.nome ?? "Produto"}</p>
                                    <p className="text-xs text-muted-foreground">{equipe} · {dataFmt(movimento.data)}</p>
                                  </div>
                                  <span className="shrink-0 font-semibold">{entrada ? "+" : "−"}{fmt(movimento.quantidade)} {unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? ""}</span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-3 text-sm text-muted-foreground">Nenhum ajuste de estoque foi gerado no encerramento.</p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="sticky bottom-0 z-10 shrink-0 border-t bg-background/95 px-5 py-3 backdrop-blur sm:px-6">
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {selecionado.status === "ABERTO" ? (
                      <Button variant="outline" onClick={() => void cancelar()}>
                        <XCircle className="mr-2 size-4" />
                        Cancelar inventário
                      </Button>
                    ) : null}
                    <Button variant="outline" onClick={() => imprimirInventario(selecionado, itens, produtoMap, equipeMap, unidadeMap, selecionado.status === "ABERTO" ? "ABERTO" : "CONCLUIDO")}>
                      <Printer className="mr-2 size-4" />
                      {selecionado.status === "ABERTO" ? "Imprimir formulário" : "Imprimir inventário"}
                    </Button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    {selecionado.status === "CONCLUIDO" ? (
                      <Button onClick={() => void abrirInferencia()} disabled={carregandoInferencia || salvando}>
                        <ClipboardCheck className="mr-2 size-4" />
                        {carregandoInferencia ? "Calculando estoque…" : "Inferir estoque a partir do inventário"}
                      </Button>
                    ) : null}
                    {selecionado.status === "ABERTO" ? (
                      <Button onClick={solicitarEncerramento} disabled={salvando}>
                        <CheckCircle2 className="mr-2 size-4" />
                        {salvando ? "Encerrando…" : "Encerrar inventário"}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={compartilhamentoAberto} onOpenChange={setCompartilhamentoAberto}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg overflow-x-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><QrCode className="size-5 text-primary" />Compartilhar painel do inventário</DialogTitle>
            <p className="max-w-full whitespace-normal break-words text-sm text-muted-foreground">Envie este acesso aos funcionários vinculados ao inventário. Cada funcionário deverá informar CPF e PIN.</p>
          </DialogHeader>
          {painelInventario ? <div className="min-w-0 max-w-full space-y-4 py-2"><div className="w-full max-w-full overflow-hidden rounded-xl border bg-muted/20 p-3 text-center"><img src={painelInventario.qrDataUrl} alt="QR Code do painel de inventário" className="mx-auto block aspect-square w-full max-w-64 rounded-xl border bg-white p-2" /><p className="mt-3 whitespace-normal break-words text-xs text-muted-foreground">{painelInventario.publicados} funcionário(s) com PIN foram publicados em {new Date(painelInventario.publicadoEm).toLocaleString("pt-BR")}.</p></div><div className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border bg-background p-2"><Link2 className="size-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 break-all text-sm">{painelInventario.url}</span><Button size="icon" variant="ghost" className="shrink-0" onClick={() => void copiarPainelInventario()} aria-label="Copiar link"><Copy className="size-4" /></Button></div><div className="flex max-w-full flex-wrap gap-2"><Button variant="outline" onClick={() => { const link = document.createElement("a"); link.href = painelInventario.qrDataUrl; link.download = `qrcode-inventario-${selecionado?.id ?? "painel"}.png`; link.click(); }}><Download className="mr-2 size-4" />Baixar QR</Button><Button variant="outline" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Acesse o painel de conferência do inventário: ${painelInventario.url}`)}`, "_blank", "noopener,noreferrer")}><MessageCircle className="mr-2 size-4" />WhatsApp</Button></div></div> : null}
          <DialogFooter><Button variant="outline" onClick={() => setCompartilhamentoAberto(false)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={participanteDialog !== null} onOpenChange={(open) => !open && fecharParticipanteDialog()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{participanteDialog === "adicionar" ? "Adicionar envolvido" : "Liberar acesso à conferência"}</DialogTitle>
            <p className="text-sm text-muted-foreground">{participanteDialog === "adicionar" ? "O funcionário será registrado no inventário e passará a fazer parte da trilha de auditoria." : "Confirme a identidade do funcionário com o PIN cadastrado."}</p>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Funcionário</Label>
              <Combobox
                value={participanteId}
                onChange={setParticipanteId}
                placeholder="Selecione um funcionário"
                opcoes={participantesDisponiveisOpcoes}
              />
            </div>
            {participanteDialog === "desbloquear" ? (
              <div className="space-y-1.5">
                <Label>PIN</Label>
                <Input type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="4 a 8 números" />
                <p className="text-xs text-muted-foreground">O PIN será solicitado somente para liberar a conferência deste funcionário.</p>
              </div>
            ) : (
              <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">O funcionário será apenas incluído na equipe do inventário. A validação por PIN acontecerá quando ele iniciar a conferência.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={fecharParticipanteDialog}>Cancelar</Button>
            <Button onClick={() => void concluirParticipante()} disabled={!participanteId || (participanteDialog === "desbloquear" && !pin)}>{participanteDialog === "adicionar" ? "Adicionar envolvido" : "Liberar acesso"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={sincronizacaoAberta} onOpenChange={setSincronizacaoAberta}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sincronizar inventário</DialogTitle>
            <p className="text-sm text-muted-foreground">Informe a senha do projeto. Ela ficará disponível apenas nesta sessão do navegador por 8 horas.</p>
          </DialogHeader>
          <div className="space-y-1.5 py-2"><Label>Senha de sincronização</Label><Input type="password" value={senhaSincronizacao} onChange={(e) => setSenhaSincronizacao(e.target.value)} placeholder="Mínimo de 16 caracteres" /></div>
          <DialogFooter><Button variant="outline" onClick={() => setSincronizacaoAberta(false)}>Cancelar</Button><Button onClick={() => void salvarSenhaESincronizar()} disabled={sincronizandoNuvem || senhaSincronizacao.length < 16}>{sincronizandoNuvem ? "Sincronizando…" : "Salvar e sincronizar"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={inferenciaAberta} onOpenChange={setInferenciaAberta}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Inferir estoque a partir do inventário</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Esta operação vai comparar o estoque atual com a contagem física.</p>
              <p className="mt-1">O sistema não usa apenas o saldo registrado na abertura do inventário. Ele consulta as movimentações atuais, calcula o saldo de cada posição e mostra abaixo exatamente o ajuste que será lançado para que o estoque passe a refletir a quantidade contada.</p>
            </div>

            {semContagem.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">Existem posições sem contagem.</p>
                <p className="mt-1">{semContagem.length} posição(ões) não será(ão) alterada(s) pela inferência.</p>
              </div>
            ) : null}

            <div className="overflow-hidden rounded-xl border">
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30">
                    <tr className="border-b">
                      <th className="px-4 py-3 text-left">Produto</th>
                      <th className="px-4 py-3 text-left">Equipe</th>
                      <th className="px-4 py-3 text-right">Estoque atual</th>
                      <th className="px-4 py-3 text-right">Contagem</th>
                      <th className="px-4 py-3 text-center">Movimentação</th>
                      <th className="px-4 py-3 text-right">Estoque após</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inferencia.map((item) => {
                      const produto = produtoMap.get(item.produtoId);
                      const unidade = unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? "";
                      const semAlteracao = Math.abs(item.diferenca) <= Number.EPSILON;
                      return (
                        <tr key={item.itemId} className="border-b last:border-0">
                          <td className="px-4 py-3"><p className="font-medium">{produto?.nome ?? "Produto"}</p><p className="text-xs text-muted-foreground">{produto?.codigo ?? "Sem código"}</p></td>
                          <td className="px-4 py-3">{equipeMap.get(item.equipeId) ?? "—"}</td>
                          <td className="px-4 py-3 text-right">{fmt(item.quantidadeAtual)} {unidade}</td>
                          <td className="px-4 py-3 text-right font-medium">{fmt(item.quantidadeContada)} {unidade}</td>
                          <td className="px-4 py-3 text-center">{semAlteracao ? <Badge variant="secondary">Sem alteração</Badge> : <span className="inline-flex items-center gap-1 font-semibold"><span>{item.diferenca > 0 ? "+" : "−"}{fmt(Math.abs(item.diferenca))} {unidade}</span><ArrowRight className="size-4" /></span>}</td>
                          <td className="px-4 py-3 text-right font-semibold">{fmt(item.quantidadeApos)} {unidade}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y md:hidden">
                {inferencia.map((item) => {
                  const produto = produtoMap.get(item.produtoId);
                  const unidade = unidadeMap.get(produto?.unidade_id ?? "")?.sigla ?? "";
                  const semAlteracao = Math.abs(item.diferenca) <= Number.EPSILON;
                  return (
                    <div key={item.itemId} className="space-y-3 p-4">
                      <div><p className="font-medium">{produto?.nome ?? "Produto"}</p><p className="text-xs text-muted-foreground">{equipeMap.get(item.equipeId) ?? "—"} · {produto?.codigo ?? "Sem código"}</p></div>
                      <div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-muted-foreground">Estoque atual</p><p className="font-medium">{fmt(item.quantidadeAtual)} {unidade}</p></div><div><p className="text-xs text-muted-foreground">Contagem</p><p className="font-medium">{fmt(item.quantidadeContada)} {unidade}</p></div><div><p className="text-xs text-muted-foreground">Movimentação</p><p className="font-semibold">{semAlteracao ? "Sem alteração" : `${item.diferenca > 0 ? "+" : "−"}${fmt(Math.abs(item.diferenca))} ${unidade}`}</p></div><div><p className="text-xs text-muted-foreground">Estoque após</p><p className="font-semibold">{fmt(item.quantidadeApos)} {unidade}</p></div></div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border bg-muted/20 p-4 text-sm">
              <p className="font-semibold">Confirmação</p>
              <p className="mt-1 text-muted-foreground">Serão geradas {inferencia.filter((item) => Math.abs(item.diferenca) > Number.EPSILON).length} movimentação(ões) de ajuste. Depois da operação, cada posição ajustada terá como saldo o valor da contagem física informada.</p>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={() => setInferenciaAberta(false)}>Cancelar</Button>
              <Button onClick={() => void aplicarInferencia()} disabled={salvando || inferencia.some((item) => !Number.isFinite(item.quantidadeContada))}>
                <CheckCircle2 className="mr-2 size-4" />
                {salvando ? "Aplicando ajustes…" : "Confirmar e atualizar estoque"}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={revisaoAberta} onOpenChange={setRevisaoAberta}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Revisar inventário antes de encerrar</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            <div className="rounded-xl border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{selecionado?.equipe_id ? (equipeMap.get(selecionado.equipe_id) ?? "Equipe") : "Inventário geral"}</p>
                {selecionado ? statusBadge(selecionado.status) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">Aberto em {dataFmt(selecionado?.data_abertura)} · {funcionarioMap.get(selecionado?.responsavel_id ?? "") ?? "Responsável não informado"}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Posições</p><p className="mt-1 text-xl font-bold">{itens.length}</p></div>
              <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Contadas</p><p className="mt-1 text-xl font-bold">{contados} / {itens.length}</p></div>
              <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Sem diferença</p><p className="mt-1 text-xl font-bold">{Math.max(0, contados - diferencas)}</p></div>
              <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Divergências</p><p className="mt-1 text-xl font-bold">{diferencas}</p></div>
            </div>

            {semContagem.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">Ainda existem posições sem contagem.</p>
                <p className="mt-1">{semContagem.length} posição(ões) ainda não foi(ram) contada(s). {config.inventario.permitir_inventario_parcial ? "O fechamento parcial está permitido pela configuração." : "O inventário completo está configurado como obrigatório e o encerramento será bloqueado."}</p>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                <p className="font-semibold">Todas as posições foram contadas.</p>
                <p className="mt-1">O inventário está pronto para ser encerrado.</p>
              </div>
            )}

            {diferencas > 0 ? (
              <div className="rounded-xl border p-4">
                <p className="font-semibold">Divergências que serão tratadas</p>
                <div className="mt-3 max-h-52 space-y-2 overflow-y-auto">
                  {itensDivergentes.map((item) => {
                    const produto = produtoMap.get(item.produto_id);
                    const diff = (item.quantidade_contada ?? 0) - item.quantidade_sistema;
                    return <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 px-3 py-2 text-sm"><div className="min-w-0"><p className="truncate font-medium">{produto?.nome ?? "Produto"}</p><p className="text-xs text-muted-foreground">{equipeMap.get(item.equipe_id) ?? "Equipe"} · Sistema {fmt(item.quantidade_sistema)} · Contado {fmt(item.quantidade_contada ?? 0)}</p></div><span className="shrink-0 font-semibold">{diff > 0 ? "+" : ""}{fmt(diff)}</span></div>;
                  })}
                </div>
                {config.inventario.ajustar_automaticamente ? <p className="mt-3 text-sm text-muted-foreground">O fechamento gerará {diferencas} ajuste(s) de estoque, mantendo a equipe de cada posição inventariada.</p> : <p className="mt-3 text-sm text-muted-foreground">O ajuste automático está desabilitado. As divergências não alterarão o estoque ao encerrar.</p>}
              </div>
            ) : null}

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={() => setRevisaoAberta(false)}>Voltar para a contagem</Button>
              <Button onClick={() => void encerrar()} disabled={salvando}>
                <CheckCircle2 className="mr-2 size-4" />
                {salvando ? "Encerrando…" : "Confirmar encerramento"}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>    </div>
  );
}
