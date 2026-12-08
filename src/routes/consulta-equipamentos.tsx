import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Boxes,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  History,
  PackageCheck,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { consultarPainelEquipamentosNuvem } from "@/lib/painel-equipamentos-r2";
import type { PainelEquipamentosDados, PainelEquipamentoStatus } from "@/types";
import { num } from "@/utils/format";

export const Route = createFileRoute("/consulta-equipamentos")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    projeto: typeof search["projeto"] === "string" ? search["projeto"] : "",
    acesso: typeof search["acesso"] === "string" ? search["acesso"] : "",
  }),
  head: () => ({ meta: [{ title: "Consulta de equipamentos — Almoxarifado" }] }),
  component: ConsultaEquipamentosPage,
});

const statusLabels: Record<PainelEquipamentoStatus, string> = {
  ALMOXARIFADO: "No Almoxarifado",
  EM_USO: "Em uso",
  MANUTENCAO: "Manutenção",
  SEM_SALDO: "Sem saldo",
  OUTRO: "Outra situação",
};
const statusClass: Record<PainelEquipamentoStatus, string> = {
  ALMOXARIFADO: "border-success/35 bg-success/10 text-foreground",
  EM_USO: "border-primary/30 bg-primary/10 text-primary",
  MANUTENCAO: "border-warning/45 bg-warning/15 text-foreground",
  SEM_SALDO: "border-border bg-muted text-muted-foreground",
  OUTRO: "border-accent/45 bg-accent/20 text-foreground",
};

const PAGINA_INICIAL = 25;

function MultiFiltro({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const selecionado = value.length > 0;
  return (
    <details className="group relative min-w-[170px]">
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg border bg-background px-3 text-sm font-semibold shadow-sm outline-none transition hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring ${selecionado ? "border-primary bg-primary/[0.04] text-primary" : ""}`}
      >
        <span className="truncate">
          {label}: {value.length ? `${value.length} selecionado(s)` : "Todos"}
        </span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute left-0 z-30 mt-1 max-h-72 w-full min-w-60 overflow-y-auto overscroll-contain rounded-lg border bg-popover p-2 shadow-xl">
        <div className="flex items-center justify-between border-b px-2 pb-2 text-xs">
          <span>{label}</span>
          <button type="button" className="text-primary" onClick={() => onChange([])}>
            Limpar
          </button>
        </div>
        {options.map((option) => (
          <button
            type="button"
            key={option}
            className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            onClick={() =>
              onChange(
                value.includes(option)
                  ? value.filter((item) => item !== option)
                  : [...value, option],
              )
            }
          >
            <span
              className={`flex size-4 items-center justify-center rounded border ${value.includes(option) ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}
            >
              {value.includes(option) && <Check className="size-3" />}
            </span>
            <span className="break-words">{option}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

function ConsultaEquipamentosPage() {
  const { projeto, acesso } = useSearch({ from: "/consulta-equipamentos" });
  const [dados, setDados] = useState<PainelEquipamentosDados | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [novaAtualizacao, setNovaAtualizacao] = useState(false);
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(0);
  const [itensPorPagina, setItensPorPagina] = useState(PAGINA_INICIAL);
  const [filtros, setFiltros] = useState({
    status: [] as string[],
    equipe: [] as string[],
    proprietario: [] as string[],
    controle: [] as string[],
  });
  const dadosRef = useRef<PainelEquipamentosDados | null>(null);

  const carregar = useCallback(
    async (silencioso = false) => {
      if (!projeto || !acesso) {
        toast.error("Este link de consulta está incompleto.");
        return;
      }
      try {
        if (!silencioso) setCarregando(true);
        const remoto = await consultarPainelEquipamentosNuvem({
          data: { projetoId: projeto, token: acesso },
        });
        const atual = dadosRef.current;
        if (atual && remoto.atualizado_em !== atual.atualizado_em) {
          setNovaAtualizacao(true);
        } else if (!atual) {
          dadosRef.current = remoto;
          setDados(remoto);
        }
      } catch (error) {
        if (!silencioso || !dadosRef.current)
          toast.error(
            error instanceof Error ? error.message : "Não foi possível carregar os equipamentos.",
          );
      } finally {
        setCarregando(false);
      }
    },
    [acesso, projeto],
  );

  useEffect(() => {
    void carregar();
    const id = window.setInterval(() => void carregar(true), 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [carregar]);

  const itens = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return (dados?.itens ?? []).filter((item) => {
      const texto = [
        item.nome,
        item.categoria,
        item.marca,
        item.modelo,
        item.descricao,
        item.proprietario,
        item.equipe_proprietaria,
        item.vinculo,
        item.identificacao,
        item.serial,
        item.patrimonio,
        ...item.responsaveis,
        ...item.localizacao,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR");
      return (
        (!termo || texto.includes(termo)) &&
        (!filtros.status.length || filtros.status.includes(statusLabels[item.status])) &&
        (!filtros.equipe.length ||
          filtros.equipe.includes(item.equipe_proprietaria ?? "Projeto inteiro")) &&
        (!filtros.proprietario.length ||
          filtros.proprietario.includes(item.proprietario ?? "Não informado")) &&
        (!filtros.controle.length || filtros.controle.includes(item.controle))
      );
    });
  }, [busca, dados, filtros]);
  const totalPaginas = Math.max(1, Math.ceil(itens.length / itensPorPagina));
  const paginaAtual = Math.min(pagina, totalPaginas - 1);
  const itensVisiveis = useMemo(() => {
    const inicio = paginaAtual * itensPorPagina;
    return itens.slice(inicio, inicio + itensPorPagina);
  }, [itens, itensPorPagina, paginaAtual]);

  useEffect(() => {
    setPagina(0);
  }, [busca, filtros, itensPorPagina]);
  const opcoes = useMemo(
    () => ({
      status: [...new Set((dados?.itens ?? []).map((i) => statusLabels[i.status]))].sort(),
      equipe: [
        ...new Set((dados?.itens ?? []).map((i) => i.equipe_proprietaria ?? "Projeto inteiro")),
      ].sort((a, b) => a.localeCompare(b, "pt-BR")),
      proprietario: [
        ...new Set((dados?.itens ?? []).map((i) => i.proprietario ?? "Não informado")),
      ].sort((a, b) => a.localeCompare(b, "pt-BR")),
      controle: [...new Set((dados?.itens ?? []).map((i) => i.controle))].sort(),
    }),
    [dados],
  );

  const total = useMemo(
    () =>
      itens.reduce(
        (acc, item) => ({
          saldo: acc.saldo + item.saldo,
          almoxarifado: acc.almoxarifado + item.almoxarifado,
          emUso: acc.emUso + item.em_uso,
          manutencao: acc.manutencao + item.manutencao,
        }),
        { saldo: 0, almoxarifado: 0, emUso: 0, manutencao: 0 },
      ),
    [itens],
  );

  const filtrosAtivos = [
    ...filtros.status.map((item) => ({ grupo: "status" as const, valor: item, rotulo: item })),
    ...filtros.equipe.map((item) => ({ grupo: "equipe" as const, valor: item, rotulo: item })),
    ...filtros.proprietario.map((item) => ({
      grupo: "proprietario" as const,
      valor: item,
      rotulo: item,
    })),
    ...filtros.controle.map((item) => ({ grupo: "controle" as const, valor: item, rotulo: item })),
  ];
  const temFiltros = Boolean(busca.trim() || filtrosAtivos.length);
  const limparFiltros = () => {
    setBusca("");
    setFiltros({ status: [], equipe: [], proprietario: [], controle: [] });
  };
  const removerFiltro = (grupo: (typeof filtrosAtivos)[number]["grupo"], valor: string) => {
    setFiltros((atual) => ({ ...atual, [grupo]: atual[grupo].filter((item) => item !== valor) }));
  };

  const exportarExcel = async () => {
    const XLSX = await import("xlsx");
    const linhas = itens.map((item) => ({
      Equipamento: item.nome,
      Categoria: item.categoria ?? "",
      Marca: item.marca ?? "",
      Modelo: item.modelo ?? "",
      Controle: item.controle,
      Proprietário: item.proprietario ?? "",
      "Equipe proprietária": item.equipe_proprietaria ?? "Projeto inteiro",
      Identificação: item.identificacao ?? "",
      Serial: item.serial ?? "",
      Patrimônio: item.patrimonio ?? "",
      Saldo: item.saldo,
      Almoxarifado: item.almoxarifado,
      "Em uso": item.em_uso,
      Manutenção: item.manutencao,
      Responsáveis: item.responsaveis.join(", "),
      "Última movimentação": item.ultima_movimentacao
        ? `${item.ultima_movimentacao.tipo} — ${item.ultima_movimentacao.data}`
        : "",
    }));
    const sheet = XLSX.utils.json_to_sheet(linhas);
    sheet["!cols"] = Object.keys(linhas[0] ?? {}).map(() => ({ wch: 20 }));
    sheet["!autofilter"] = { ref: sheet["!ref"] ?? "A1" };
    const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
    const totalRow = [
      "TOTAL",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      total.saldo,
      total.almoxarifado,
      total.emUso,
      total.manutencao,
    ];
    XLSX.utils.sheet_add_aoa(sheet, [totalRow], { origin: -1 });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Equipamentos");
    XLSX.writeFile(book, `painel-equipamentos-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`${itens.length} registro(s) exportado(s).`);
  };

  const exportarPdf = () => {
    const janela = window.open("", "_blank", "width=1100,height=800");
    if (!janela) {
      toast.error("O navegador bloqueou a janela de exportação.");
      return;
    }
    const esc = (v: unknown) =>
      String(v ?? "—")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    const rows = itens
      .map(
        (i) =>
          `<tr><td>${esc(i.nome)}<br><small>${esc([i.marca, i.modelo].filter(Boolean).join(" · "))}</small></td><td>${esc(i.proprietario)}</td><td>${esc(i.equipe_proprietaria ?? "Projeto inteiro")}</td><td>${esc([i.identificacao, i.serial, i.patrimonio].filter(Boolean).join(" · "))}</td><td class="n">${i.saldo}</td><td class="n">${i.almoxarifado}</td><td class="n">${i.em_uso}</td><td class="n">${i.manutencao}</td><td>${esc(i.responsaveis.join(", "))}</td></tr>`,
      )
      .join("");
    janela.document.write(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Painel de equipamentos</title><style>@page{size:A4 landscape;margin:10mm}body{font:10px Arial;color:#17324d}h1{margin:0 0 4px}small{color:#637483}.actions{position:fixed;right:10px;top:10px;display:flex;gap:8px}.actions button{padding:8px 12px;border:0;border-radius:5px;font-weight:700;cursor:pointer}.print{background:#17324d;color:white}.pdf{background:#f59e0b;color:#17202a}.close{background:#e6edf2;color:#17324d}.hint{color:#637483;margin:8px 0 14px}table{width:100%;border-collapse:collapse}th{background:#17324d;color:white;text-align:left;padding:6px}td{padding:5px;border-bottom:1px solid #dbe3e8}tr:nth-child(even) td{background:#f4f7f9}.n{text-align:right}.total td{background:#dceaf2;font-weight:bold;border-top:2px solid #17324d}@media print{.actions,.hint{display:none}}</style></head><body><div class="actions"><button id="imprimir-relatorio" class="print" type="button">Imprimir</button><button id="salvar-pdf-relatorio" class="pdf" type="button">Salvar como PDF</button><button id="fechar-relatorio" class="close" type="button">Fechar</button></div><h1>Catálogo de equipamentos</h1><div>${esc(dados?.projeto_nome)} · ${itens.length} registro(s) · Atualizado em ${esc(dados?.atualizado_em ? new Date(dados.atualizado_em).toLocaleString("pt-BR") : "—")}</div><p class="hint">“Salvar como PDF” abre a impressão do navegador. Escolha “Salvar em PDF” no destino.</p><table><thead><tr><th>Equipamento</th><th>Proprietário</th><th>Equipe proprietária</th><th>Identificação / série / patrimônio</th><th>Saldo</th><th>Almox.</th><th>Em uso</th><th>Manut.</th><th>Responsáveis atuais</th></tr></thead><tbody>${rows}<tr class="total"><td>TOTAL</td><td colspan="3"></td><td class="n">${total.saldo}</td><td class="n">${total.almoxarifado}</td><td class="n">${total.emUso}</td><td class="n">${total.manutencao}</td><td></td></tr></tbody></table></body></html>`,
    );
    janela.document.close();
    let acoesConfiguradas = false;
    const configurarAcoes = () => {
      if (acoesConfiguradas) return;
      acoesConfiguradas = true;
      const imprimir = () => {
        janela.focus();
        janela.print();
      };
      janela.document.getElementById("imprimir-relatorio")?.addEventListener("click", imprimir);
      janela.document.getElementById("salvar-pdf-relatorio")?.addEventListener("click", imprimir);
      janela.document
        .getElementById("fechar-relatorio")
        ?.addEventListener("click", () => janela.close());
    };
    configurarAcoes();
    janela.addEventListener("load", configurarAcoes, { once: true });
    janela.focus();
  };

  const atualizar = async () => {
    if (novaAtualizacao) {
      setNovaAtualizacao(false);
      setCarregando(true);
      try {
        const atualizado = await consultarPainelEquipamentosNuvem({
          data: { projetoId: projeto, token: acesso },
        });
        dadosRef.current = atualizado;
        setDados(atualizado);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível atualizar.");
      } finally {
        setCarregando(false);
      }
    } else await carregar();
  };
  if (carregando && !dados) return <ConsultaEquipamentosSkeleton />;
  return (
    <main className="min-h-screen bg-background p-3 text-foreground sm:p-5 lg:p-6">
      <div className="mx-auto max-w-[1600px] space-y-3 sm:space-y-4">
        <header className="rounded-2xl border-l-4 border-l-accent bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
                Almoxarifado · consulta pública
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Painel de equipamentos
              </h1>
              <p className="mt-1 truncate text-sm text-foreground" title={dados?.projeto_nome}>
                {dados?.projeto_nome} <span className="text-muted-foreground">·</span> leitura
                somente
              </p>
            </div>
            <Button
              variant="outline"
              className="min-h-11 shrink-0"
              onClick={() => void atualizar()}
              disabled={carregando}
            >
              <RefreshCw className={`mr-2 size-4 ${carregando ? "animate-spin" : ""}`} />
              Atualizar
            </Button>
          </div>
          {novaAtualizacao && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-warning/45 bg-warning/10 p-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
              <span className="font-medium">Há uma nova atualização publicada.</span>
              <Button size="sm" className="w-full sm:w-auto" onClick={() => void atualizar()}>
                Aplicar atualização
              </Button>
            </div>
          )}
        </header>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label="Saldo total"
            value={total.saldo}
            icon={<Boxes className="size-4" />}
            tone="primary"
          />
          <Metric
            label="No Almoxarifado"
            value={total.almoxarifado}
            icon={<PackageCheck className="size-4" />}
            tone="success"
          />
          <Metric
            label="Em uso"
            value={total.emUso}
            icon={<UserRound className="size-4" />}
            tone="primary"
          />
          <Metric
            label="Manutenção"
            value={total.manutencao}
            icon={<History className="size-4" />}
            tone="warning"
          />
        </section>
        <Card className="overflow-visible">
          <CardHeader className="border-b px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-primary" />
              <div>
                <h2 className="font-semibold">Pesquisar e filtrar</h2>
                <p className="text-xs text-muted-foreground">
                  Selecione mais de uma opção para combinar resultados.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:p-4">
            <div className="flex flex-col gap-2 lg:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Pesquisar equipamento, marca, modelo, origem, série ou responsável…"
                  className="pl-9"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <MultiFiltro
                  label="Situação"
                  options={opcoes.status}
                  value={filtros.status}
                  onChange={(v) => setFiltros((f) => ({ ...f, status: v }))}
                />
                <MultiFiltro
                  label="Equipe"
                  options={opcoes.equipe}
                  value={filtros.equipe}
                  onChange={(v) => setFiltros((f) => ({ ...f, equipe: v }))}
                />
                <MultiFiltro
                  label="Proprietário"
                  options={opcoes.proprietario}
                  value={filtros.proprietario}
                  onChange={(v) => setFiltros((f) => ({ ...f, proprietario: v }))}
                />
                <MultiFiltro
                  label="Controle"
                  options={opcoes.controle}
                  value={filtros.controle}
                  onChange={(v) => setFiltros((f) => ({ ...f, controle: v }))}
                />
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={limparFiltros}
                  disabled={!temFiltros}
                >
                  <X className="mr-2 size-4" />
                  Limpar
                </Button>
              </div>
            </div>
            {temFiltros && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                <span className="font-semibold text-foreground">Filtros ativos:</span>
                {busca.trim() && (
                  <FilterChip label={`Busca: ${busca.trim()}`} onRemove={() => setBusca("")} />
                )}
                {filtrosAtivos.map((filtro) => (
                  <FilterChip
                    key={`${filtro.grupo}-${filtro.valor}`}
                    label={filtro.rotulo}
                    onRemove={() => removerFiltro(filtro.grupo, filtro.valor)}
                  />
                ))}
              </div>
            )}
            <div className="flex flex-col gap-3 border-t pt-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span className="font-medium">
                Exibindo {itens.length} de {dados?.itens.length ?? 0} registro(s)
              </span>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void exportarExcel()}
                  disabled={!itens.length}
                >
                  <FileSpreadsheet className="mr-2 size-4" /> Excel
                </Button>
                <Button variant="outline" size="sm" onClick={exportarPdf} disabled={!itens.length}>
                  <FileDown className="mr-2 size-4" /> PDF / imprimir
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden shadow-sm">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-primary/10 text-left text-xs uppercase tracking-wide text-primary">
                <tr>
                  {[
                    "Equipamento",
                    "Origem",
                    "Identificação",
                    "Situação",
                    "Saldo",
                    "Em uso",
                    "Manut.",
                    "Responsáveis",
                  ].map((h) => (
                    <th key={h} className="px-4 py-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {itensVisiveis.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-primary/[0.04]">
                    <td className="px-4 py-3">
                      <strong>{item.nome}</strong>
                      <div className="text-xs text-muted-foreground">
                        {[item.marca, item.modelo, item.categoria].filter(Boolean).join(" · ") ||
                          "Sem características"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{item.proprietario ?? "Não informado"}</div>
                      <div className="text-xs text-muted-foreground">
                        Equipe: {item.equipe_proprietaria ?? "Projeto inteiro"} · {item.vinculo}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {[item.identificacao, item.serial, item.patrimonio]
                        .filter(Boolean)
                        .join(" · ") || "Sem identificação"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={statusClass[item.status]}>
                        {statusLabels[item.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{num(item.saldo)}</td>
                    <td className="px-4 py-3 text-right">{num(item.em_uso)}</td>
                    <td className="px-4 py-3 text-right">{num(item.manutencao)}</td>
                    <td className="px-4 py-3 text-xs">
                      {item.responsaveis.join(", ") || "—"}
                      <div className="mt-1 text-muted-foreground">
                        {item.ultima_movimentacao
                          ? `${item.ultima_movimentacao.tipo} · ${item.ultima_movimentacao.data}`
                          : "Sem movimentações"}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 p-3 md:hidden">
            {itensVisiveis.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border-l-4 border-l-primary/40 bg-card p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{item.nome}</h2>
                    <p className="text-xs text-muted-foreground">
                      {[item.marca, item.modelo].filter(Boolean).join(" · ") ||
                        "Sem características"}
                    </p>
                  </div>
                  <Badge className={statusClass[item.status]}>{statusLabels[item.status]}</Badge>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Proprietário</dt>
                    <dd className="font-medium">{item.proprietario ?? "Não informado"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Equipe</dt>
                    <dd className="font-medium">{item.equipe_proprietaria ?? "Projeto inteiro"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Saldo</dt>
                    <dd className="font-medium">{item.saldo}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Em uso</dt>
                    <dd className="font-medium">{item.em_uso}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-muted-foreground">
                  {[item.identificacao, item.serial, item.patrimonio].filter(Boolean).join(" · ") ||
                    "Sem identificação"}
                </p>
                <p className="mt-2 text-xs">
                  Responsáveis: {item.responsaveis.join(", ") || "Nenhum"}
                </p>
                <p className="mt-2 flex items-start gap-1.5 border-t pt-2 text-xs text-muted-foreground">
                  <History className="mt-0.5 size-3.5 shrink-0" />
                  {item.ultima_movimentacao
                    ? `${item.ultima_movimentacao.tipo} · ${item.ultima_movimentacao.data}`
                    : "Sem movimentações registradas"}
                </p>
              </article>
            ))}
          </div>
          {itens.length > 0 && (
            <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Mostrando {paginaAtual * itensPorPagina + 1}–{Math.min((paginaAtual + 1) * itensPorPagina, itens.length)} de {itens.length} equipamentos</span>
                <label className="flex items-center gap-2">
                  <span>Por página</span>
                  <select aria-label="Equipamentos por página" className="h-8 rounded-md border border-input bg-background px-2 text-foreground" value={itensPorPagina} onChange={(event) => setItensPorPagina(Number(event.target.value))}>
                    {[10, 25, 50, 100].map((quantidade) => <option key={quantidade} value={quantidade}>{quantidade}</option>)}
                  </select>
                </label>
              </div>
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
          {!itens.length && (
            <p className="p-12 text-center text-sm text-muted-foreground">
              Nenhum equipamento corresponde aos filtros atuais.
            </p>
          )}
        </Card>
        <p className="text-center text-xs text-muted-foreground">
          Atualizado em{" "}
          {dados?.atualizado_em ? new Date(dados.atualizado_em).toLocaleString("pt-BR") : "—"}. O
          painel verifica novas publicações automaticamente a cada 5 minutos.
        </p>
      </div>
    </main>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/[0.06] px-2.5 text-primary hover:bg-primary/10"
    >
      <span className="max-w-[220px] truncate">{label}</span>
      <X className="size-3.5" />
      <span className="sr-only">Remover filtro {label}</span>
    </button>
  );
}

function ConsultaEquipamentosSkeleton() {
  return (
    <main
      className="min-h-screen bg-background p-3 sm:p-5 lg:p-6"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="mx-auto max-w-[1600px] space-y-3 sm:space-y-4">
        <section className="rounded-2xl border-l-4 border-l-accent bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <div className="size-10 animate-pulse rounded-xl bg-primary/10" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonLine className="w-36" />
              <SkeletonLine className="h-8 w-64" />
              <SkeletonLine className="w-80 max-w-full" />
            </div>
            <SkeletonLine className="hidden h-11 w-28 sm:block" />
          </div>
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonMetric key={index} />
          ))}
        </section>
        <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="space-y-3 border-b p-4">
            <SkeletonLine className="h-5 w-44" />
            <SkeletonLine className="h-11 w-full" />
            <div className="flex gap-2 overflow-hidden">
              {Array.from({ length: 4 }, (_, index) => (
                <SkeletonLine key={index} className="h-10 w-32 shrink-0" />
              ))}
            </div>
          </div>
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }, (_, index) => (
              <SkeletonLine key={index} className="h-14 w-full" />
            ))}
          </div>
        </section>
        <p className="text-center text-xs text-muted-foreground">
          Preparando a consulta de equipamentos…
        </p>
      </div>
    </main>
  );
}

function SkeletonLine({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-muted ${className}`} aria-hidden="true" />;
}

function SkeletonMetric() {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <SkeletonLine className="h-3 w-28" />
      <SkeletonLine className="mt-3 h-8 w-16" />
    </div>
  );
}

function Metric({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone: "primary" | "success" | "warning";
}) {
  const tones = {
    primary: "border-primary/25 bg-primary/[0.04] text-primary",
    success: "border-success/30 bg-success/[0.06] text-foreground",
    warning: "border-warning/40 bg-warning/[0.08] text-foreground",
  };
  return (
    <Card className={tones[tone]}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide opacity-80">{label}</p>
          {icon}
        </div>
        <p className="mt-1 text-2xl font-bold">{num(value)}</p>
      </CardContent>
    </Card>
  );
}
