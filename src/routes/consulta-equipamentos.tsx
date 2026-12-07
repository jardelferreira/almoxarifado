import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Check, FileDown, FileSpreadsheet, Loader2, RefreshCw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { consultarPainelEquipamentosNuvem } from "@/lib/painel-equipamentos-r2";
import type { PainelEquipamentoItem, PainelEquipamentosDados, PainelEquipamentoStatus } from "@/types";
import { num } from "@/utils/format";

export const Route = createFileRoute("/consulta-equipamentos")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({ projeto: typeof search.projeto === "string" ? search.projeto : "", acesso: typeof search.acesso === "string" ? search.acesso : "" }),
  head: () => ({ meta: [{ title: "Consulta de equipamentos — Almoxarifado" }] }),
  component: ConsultaEquipamentosPage,
});

const statusLabels: Record<PainelEquipamentoStatus, string> = { ALMOXARIFADO: "No Almoxarifado", EM_USO: "Em uso", MANUTENCAO: "Manutenção", SEM_SALDO: "Sem saldo", OUTRO: "Outra situação" };
const statusClass: Record<PainelEquipamentoStatus, string> = { ALMOXARIFADO: "border-emerald-200 bg-emerald-50 text-emerald-800", EM_USO: "border-blue-200 bg-blue-50 text-blue-800", MANUTENCAO: "border-amber-200 bg-amber-50 text-amber-900", SEM_SALDO: "border-slate-200 bg-slate-100 text-slate-700", OUTRO: "border-violet-200 bg-violet-50 text-violet-800" };

function MultiFiltro({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (value: string[]) => void }) {
  return <details className="relative min-w-[170px]">
    <summary className="flex h-10 cursor-pointer list-none items-center justify-between rounded-md border bg-background px-3 text-sm font-medium shadow-sm">{label}: {value.length ? `${value.length} selecionado(s)` : "Todos"}<span>⌄</span></summary>
    <div className="absolute z-20 mt-1 max-h-64 w-full min-w-56 overflow-y-auto rounded-lg border bg-popover p-2 shadow-lg">
      <div className="flex items-center justify-between border-b px-2 pb-2 text-xs"><span>{label}</span><button type="button" className="text-primary" onClick={() => onChange([])}>Limpar</button></div>
      {options.map((option) => <button type="button" key={option} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option])}><span className={`flex size-4 items-center justify-center rounded border ${value.includes(option) ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{value.includes(option) && <Check className="size-3" />}</span><span className="break-words">{option}</span></button>)}
    </div>
  </details>;
}

function ConsultaEquipamentosPage() {
  const { projeto, acesso } = useSearch({ from: "/consulta-equipamentos" });
  const [dados, setDados] = useState<PainelEquipamentosDados | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [novaAtualizacao, setNovaAtualizacao] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState({ status: [] as string[], equipe: [] as string[], proprietario: [] as string[], controle: [] as string[] });
  const dadosRef = useRef<PainelEquipamentosDados | null>(null);

  const carregar = async (silencioso = false) => {
    if (!projeto || !acesso) { toast.error("Este link de consulta está incompleto."); return; }
    try {
      if (!silencioso) setCarregando(true);
      const remoto = await consultarPainelEquipamentosNuvem({ data: { projetoId: projeto, token: acesso } });
      const atual = dadosRef.current;
      if (atual && remoto.atualizado_em !== atual.atualizado_em) { setNovaAtualizacao(true); }
      else if (!atual) { dadosRef.current = remoto; setDados(remoto); }
    } catch (error) { if (!silencioso || !dados) toast.error(error instanceof Error ? error.message : "Não foi possível carregar os equipamentos."); }
    finally { setCarregando(false); }
  };

  useEffect(() => { void carregar(); const id = window.setInterval(() => void carregar(true), 5 * 60 * 1000); return () => window.clearInterval(id); }, [projeto, acesso]);

  const itens = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return (dados?.itens ?? []).filter((item) => {
      const texto = [item.nome, item.categoria, item.marca, item.modelo, item.descricao, item.proprietario, item.equipe_proprietaria, item.vinculo, item.identificacao, item.serial, item.patrimonio, ...item.responsaveis, ...item.localizacao].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
      return (!termo || texto.includes(termo)) && (!filtros.status.length || filtros.status.includes(statusLabels[item.status])) && (!filtros.equipe.length || filtros.equipe.includes(item.equipe_proprietaria ?? "Projeto inteiro")) && (!filtros.proprietario.length || filtros.proprietario.includes(item.proprietario ?? "Não informado")) && (!filtros.controle.length || filtros.controle.includes(item.controle));
    });
  }, [busca, dados, filtros]);
  const opcoes = useMemo(() => ({ status: [...new Set((dados?.itens ?? []).map((i) => statusLabels[i.status]))].sort(), equipe: [...new Set((dados?.itens ?? []).map((i) => i.equipe_proprietaria ?? "Projeto inteiro"))].sort((a, b) => a.localeCompare(b, "pt-BR")), proprietario: [...new Set((dados?.itens ?? []).map((i) => i.proprietario ?? "Não informado"))].sort((a, b) => a.localeCompare(b, "pt-BR")), controle: [...new Set((dados?.itens ?? []).map((i) => i.controle))].sort() }), [dados]);

  const total = useMemo(() => itens.reduce((acc, item) => ({ saldo: acc.saldo + item.saldo, almoxarifado: acc.almoxarifado + item.almoxarifado, emUso: acc.emUso + item.em_uso, manutencao: acc.manutencao + item.manutencao }), { saldo: 0, almoxarifado: 0, emUso: 0, manutencao: 0 }), [itens]);

  const exportarExcel = async () => {
    const XLSX = await import("xlsx-js-style");
    const linhas = itens.map((item) => ({ Equipamento: item.nome, Categoria: item.categoria ?? "", Marca: item.marca ?? "", Modelo: item.modelo ?? "", Controle: item.controle, Proprietário: item.proprietario ?? "", "Equipe proprietária": item.equipe_proprietaria ?? "Projeto inteiro", Identificação: item.identificacao ?? "", Serial: item.serial ?? "", Patrimônio: item.patrimonio ?? "", Saldo: item.saldo, Almoxarifado: item.almoxarifado, "Em uso": item.em_uso, Manutenção: item.manutencao, Responsáveis: item.responsaveis.join(", "), "Última movimentação": item.ultima_movimentacao ? `${item.ultima_movimentacao.tipo} — ${item.ultima_movimentacao.data}` : "" }));
    const sheet = XLSX.utils.json_to_sheet(linhas); sheet["!cols"] = Object.keys(linhas[0] ?? {}).map(() => ({ wch: 20 })); sheet["!autofilter"] = { ref: sheet["!ref"] };
    const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1"); for (let c = range.s.c; c <= range.e.c; c++) { const cell = sheet[XLSX.utils.encode_cell({ r: 0, c })]; if (cell) cell.s = { fill: { fgColor: { rgb: "17324D" } }, font: { bold: true, color: { rgb: "FFFFFF" } } }; }
    const totalRow = ["TOTAL", "", "", "", "", "", "", "", "", "", total.saldo, total.almoxarifado, total.emUso, total.manutencao]; XLSX.utils.sheet_add_aoa(sheet, [totalRow], { origin: -1 });
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, "Equipamentos"); XLSX.writeFile(book, `painel-equipamentos-${new Date().toISOString().slice(0, 10)}.xlsx`); toast.success(`${itens.length} registro(s) exportado(s).`);
  };

  const exportarPdf = () => {
    const janela = window.open("", "_blank", "width=1100,height=800"); if (!janela) { toast.error("O navegador bloqueou a janela de exportação."); return; }
    const esc = (v: unknown) => String(v ?? "—").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const rows = itens.map((i) => `<tr><td>${esc(i.nome)}<br><small>${esc([i.marca, i.modelo].filter(Boolean).join(" · "))}</small></td><td>${esc(i.proprietario)}</td><td>${esc(i.equipe_proprietaria ?? "Projeto inteiro")}</td><td>${esc([i.identificacao, i.serial, i.patrimonio].filter(Boolean).join(" · "))}</td><td class="n">${i.saldo}</td><td class="n">${i.almoxarifado}</td><td class="n">${i.em_uso}</td><td class="n">${i.manutencao}</td><td>${esc(i.responsaveis.join(", "))}</td></tr>`).join("");
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Painel de equipamentos</title><style>@page{size:A4 landscape;margin:10mm}body{font:10px Arial;color:#17324d}h1{margin:0 0 4px}small{color:#637483}.actions{position:fixed;right:10px;top:10px;display:flex;gap:8px}.actions button{padding:8px 12px;border:0;border-radius:5px;font-weight:700;cursor:pointer}.print{background:#17324d;color:white}.pdf{background:#f59e0b;color:#17202a}.close{background:#e6edf2;color:#17324d}.hint{color:#637483;margin:8px 0 14px}table{width:100%;border-collapse:collapse}th{background:#17324d;color:white;text-align:left;padding:6px}td{padding:5px;border-bottom:1px solid #dbe3e8}tr:nth-child(even) td{background:#f4f7f9}.n{text-align:right}.total td{background:#dceaf2;font-weight:bold;border-top:2px solid #17324d}@media print{.actions,.hint{display:none}}</style></head><body><div class="actions"><button class="print" onclick="window.print()">Imprimir</button><button class="pdf" onclick="window.print()">Salvar como PDF</button><button class="close" onclick="window.close()">Fechar</button></div><h1>Catálogo de equipamentos</h1><div>${esc(dados?.projeto_nome)} · ${itens.length} registro(s) · Atualizado em ${esc(dados?.atualizado_em ? new Date(dados.atualizado_em).toLocaleString("pt-BR") : "—")}</div><p class="hint">Use “Salvar como PDF” e selecione a impressora PDF do sistema.</p><table><thead><tr><th>Equipamento</th><th>Proprietário</th><th>Equipe proprietária</th><th>Identificação / série / patrimônio</th><th>Saldo</th><th>Almox.</th><th>Em uso</th><th>Manut.</th><th>Responsáveis atuais</th></tr></thead><tbody>${rows}<tr class="total"><td>TOTAL</td><td colspan="3"></td><td class="n">${total.saldo}</td><td class="n">${total.almoxarifado}</td><td class="n">${total.emUso}</td><td class="n">${total.manutencao}</td><td></td></tr></tbody></table></body></html>`); janela.document.close(); janela.focus();
  };

  const atualizar = async () => { if (novaAtualizacao) { setNovaAtualizacao(false); setCarregando(true); try { const atualizado = await consultarPainelEquipamentosNuvem({ data: { projetoId: projeto, token: acesso } }); dadosRef.current = atualizado; setDados(atualizado); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível atualizar."); } finally { setCarregando(false); } } else await carregar(); };
  if (carregando && !dados) return <div className="flex min-h-screen items-center justify-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />Carregando painel de equipamentos…</div>;
  return <main className="min-h-screen bg-slate-50 p-3 text-slate-900 sm:p-6">
    <div className="mx-auto max-w-[1600px] space-y-4">
      <header className="rounded-xl border bg-white p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Almoxarifado · consulta pública</p><h1 className="mt-1 text-2xl font-bold sm:text-3xl">Painel de equipamentos</h1><p className="mt-1 text-sm text-slate-600">{dados?.projeto_nome} · leitura somente</p></div><Button variant="outline" onClick={() => void atualizar()} disabled={carregando}><RefreshCw className={`mr-2 size-4 ${carregando ? "animate-spin" : ""}`} />Atualizar</Button></div>{novaAtualizacao && <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><span>Há uma nova atualização publicada.</span><Button size="sm" onClick={() => void atualizar()}>Aplicar atualização</Button></div>}</header>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Saldo total" value={total.saldo} /><Metric label="No Almoxarifado" value={total.almoxarifado} /><Metric label="Em uso" value={total.emUso} /><Metric label="Manutenção" value={total.manutencao} /></section>
      <Card><CardContent className="space-y-3 p-3"><div className="flex flex-col gap-2 lg:flex-row"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar equipamento, marca, modelo, origem, série ou responsável…" className="pl-9" /></div><div className="flex flex-wrap gap-2"><MultiFiltro label="Situação" options={opcoes.status} value={filtros.status} onChange={(v) => setFiltros((f) => ({ ...f, status: v }))} /><MultiFiltro label="Equipe" options={opcoes.equipe} value={filtros.equipe} onChange={(v) => setFiltros((f) => ({ ...f, equipe: v }))} /><MultiFiltro label="Proprietário" options={opcoes.proprietario} value={filtros.proprietario} onChange={(v) => setFiltros((f) => ({ ...f, proprietario: v }))} /><MultiFiltro label="Controle" options={opcoes.controle} value={filtros.controle} onChange={(v) => setFiltros((f) => ({ ...f, controle: v }))} /><Button variant="outline" onClick={() => { setBusca(""); setFiltros({ status: [], equipe: [], proprietario: [], controle: [] }); }}><X className="mr-2 size-4" />Limpar</Button></div></div><div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600"><span>{itens.length} de {dados?.itens.length ?? 0} registro(s)</span><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void exportarExcel()} disabled={!itens.length}><FileSpreadsheet className="mr-2 size-4" />Excel</Button><Button variant="outline" size="sm" onClick={exportarPdf} disabled={!itens.length}><FileDown className="mr-2 size-4" />PDF / imprimir</Button></div></div></CardContent></Card>
      <Card className="overflow-hidden"><div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-100 text-left text-xs uppercase tracking-wide"><tr>{["Equipamento", "Origem", "Identificação", "Situação", "Saldo", "Em uso", "Manut.", "Responsáveis"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody className="divide-y">{itens.map((item) => <tr key={item.id} className="hover:bg-slate-50"><td className="px-4 py-3"><strong>{item.nome}</strong><div className="text-xs text-slate-600">{[item.marca, item.modelo, item.categoria].filter(Boolean).join(" · ") || "Sem características"}</div></td><td className="px-4 py-3"><div>{item.proprietario ?? "Não informado"}</div><div className="text-xs text-slate-600">Equipe: {item.equipe_proprietaria ?? "Projeto inteiro"} · {item.vinculo}</div></td><td className="px-4 py-3 text-xs">{[item.identificacao, item.serial, item.patrimonio].filter(Boolean).join(" · ") || "Sem identificação"}</td><td className="px-4 py-3"><Badge className={statusClass[item.status]}>{statusLabels[item.status]}</Badge></td><td className="px-4 py-3 text-right font-semibold">{num(item.saldo)}</td><td className="px-4 py-3 text-right">{num(item.em_uso)}</td><td className="px-4 py-3 text-right">{num(item.manutencao)}</td><td className="px-4 py-3 text-xs">{item.responsaveis.join(", ") || "—"}<div className="mt-1 text-slate-500">{item.ultima_movimentacao ? `${item.ultima_movimentacao.tipo} · ${item.ultima_movimentacao.data}` : "Sem movimentações"}</div></td></tr>)}</tbody></table></div><div className="grid gap-3 p-3 md:hidden">{itens.map((item) => <article key={item.id} className="rounded-lg border bg-white p-3 shadow-sm"><div className="flex items-start justify-between gap-2"><div><h2 className="font-semibold">{item.nome}</h2><p className="text-xs text-slate-600">{[item.marca, item.modelo].filter(Boolean).join(" · ") || "Sem características"}</p></div><Badge className={statusClass[item.status]}>{statusLabels[item.status]}</Badge></div><dl className="mt-3 grid grid-cols-2 gap-2 text-xs"><div><dt className="text-slate-500">Proprietário</dt><dd className="font-medium">{item.proprietario ?? "Não informado"}</dd></div><div><dt className="text-slate-500">Equipe</dt><dd className="font-medium">{item.equipe_proprietaria ?? "Projeto inteiro"}</dd></div><div><dt className="text-slate-500">Saldo</dt><dd className="font-medium">{item.saldo}</dd></div><div><dt className="text-slate-500">Em uso</dt><dd className="font-medium">{item.em_uso}</dd></div></dl><p className="mt-2 text-xs text-slate-600">{[item.identificacao, item.serial, item.patrimonio].filter(Boolean).join(" · ") || "Sem identificação"}</p><p className="mt-2 text-xs">Responsáveis: {item.responsaveis.join(", ") || "Nenhum"}</p></article>)}</div>{!itens.length && <p className="p-12 text-center text-sm text-slate-600">Nenhum equipamento corresponde aos filtros atuais.</p>}</Card>
      <p className="text-center text-xs text-slate-500">Atualizado em {dados?.atualizado_em ? new Date(dados.atualizado_em).toLocaleString("pt-BR") : "—"}. O painel verifica novas publicações automaticamente a cada 5 minutos.</p>
    </div>
  </main>;
}

function Metric({ label, value }: { label: string; value: number }) { return <Card><CardContent className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{num(value)}</p></CardContent></Card>; }
