import {
  ArrowLeftRight,
  Calculator,
  Boxes,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  FileChartLine,
  FileClock,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  LayoutList,
  LogOut,
  Menu,
  PackageSearch,
  Settings,
  Settings2,
  ShieldAlert,
  UserCheck,
  Workflow,
  Warehouse,
  WifiOff,
  Wrench,
  X,
  Calendar,
  Clock3,
  OptionIcon,
  QrCode,
  SlidersHorizontal,
  Search,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useOnline, useProjetoAtivoId } from "@/hooks/useAppData";
import { inicializarProjeto } from "@/services/projeto-inicializacao";
import { configuracoesRepo } from "@/services/configuracoes-repo";
import type { Configuracao } from "@/types";
import { useLiveQuery } from "dexie-react-hooks";
import { getDB } from "@/db/db";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  visivel?: (configuracao?: Configuracao) => boolean;
  search?: { produto: string | undefined };
  subgrupo?: string;
  abrirNovaAba?: boolean;
};

type NavGroup = {
  label: string;
  icon: typeof Boxes;
  items: NavItem[];
  modulo?: keyof Configuracao["modulos"];
  descricao?: string;
};

const navGroups: NavGroup[] = [
  {
    label: "Visão geral",
    icon: LayoutDashboard,
    descricao: "Resumo do projeto e acesso inicial",
    items: [
      { to: "/app", label: "Dashboard principal", icon: LayoutDashboard, exact: true, subgrupo: "Visão geral" },
    ],
  },
  {
    label: "Atendimento",
    icon: UserCheck,
    descricao: "Painéis operacionais e consultas públicas",
    items: [
      {
        to: "/app/painel-apropriacoes",
        label: "Painel de apropriações",
        icon: UserCheck,
        subgrupo: "Atendimento",
      },
      {
        to: "/app/compartilhar-painel",
        label: "Compartilhar painel",
        icon: QrCode,
        subgrupo: "Consulta pública",
      },
    ],
  },
  {
    label: "Cadastros",
    icon: Settings2,
    descricao: "Base cadastral compartilhada pelos módulos",
    items: [
      { to: "/app/cadastros", label: "Cadastros", icon: Settings2, subgrupo: "Base" },
    ],
  },
  {
    label: "Documentos",
    icon: FileText,
    modulo: "documentos",
    descricao: "Documentação e recebimentos",
    items: [
      { to: "/app/documentos", label: "Documentos", icon: FileText, exact: true, subgrupo: "Documentos" },
      { to: "/app/recebimentos", label: "Recebimentos", icon: PackageSearch, subgrupo: "Documentos" },
    ],
  },
  {
    label: "Equipamentos",
    icon: Wrench,
    modulo: "equipamentos",
    descricao: "Controle, análise e custos do parque",
    items: [
      { to: "/app/equipamentos", label: "Equipamentos", icon: LayoutList, subgrupo: "Gestão" },
      { to: "/app/apropriacoes", label: "Apropriações", icon: UserCheck, subgrupo: "Gestão" },
      { to: "/app/fichas-equipamentos", label: "Fichas de equipamentos", icon: ClipboardList, subgrupo: "Gestão" },
      { to: "/app/movimentacoes-equipamentos", label: "Movimentações", icon: ArrowLeftRight, subgrupo: "Gestão" },
      { to: "/app/relatorios-equipamentos", label: "Relatórios", icon: FileChartLine, subgrupo: "Gestão" },
      { to: "/app/estatisticas-equipamentos", label: "Estatísticas", icon: ChartColumn, subgrupo: "Análise" },
      { to: "/app/simulacao-custos", label: "Simulação de custos", icon: Calculator, subgrupo: "Análise" },
      { to: "/app/previsto-real-equipamentos", label: "Previsto x real", icon: GitCompareArrows, subgrupo: "Análise" },
      { to: "/app/vigia-equipamentos", label: "Vigia de equipamentos", icon: ShieldAlert, subgrupo: "Análise" },
      { to: "/app/perfis-parametros-equipamentos", label: "Perfis de parâmetros", icon: Settings2, subgrupo: "Parâmetros" },
      { to: "/app/mesclar-parametros-equipamentos", label: "Mesclar parâmetros", icon: Workflow, subgrupo: "Parâmetros" },
      { to: "/app/regras-consumo-equipamentos", label: "Regras de consumo", icon: SlidersHorizontal, subgrupo: "Parâmetros",}
    ],
  },

  {
    label: "Materiais",
    icon: Boxes,
    modulo: "materiais",
    descricao: "Estoque, lançamentos e movimentações",
    items: [
      { to: "/app/produto", label: "Perfil do produto", icon: PackageSearch, search: { produto: undefined }, subgrupo: "Consulta" },
      { to: "/app/lancar", label: "Lançar", icon: ArrowLeftRight, subgrupo: "Operação" },
      { to: "/app/estoque", label: "Estoque", icon: Warehouse, subgrupo: "Operação" },
      { to: "/app/movimentacoes", label: "Movimentações", icon: FileClock, subgrupo: "Operação" },
    ],
  },
  {
    label: "Inventário e inteligência",
    icon: ShieldAlert,
    descricao: "Conferência, monitoramento e indicadores",
    items: [
      {
        to: "/app/inventario",
        label: "Inventário de materiais",
        icon: ClipboardList,
        subgrupo: "Conferência",
        visivel: (configuracao) => configuracao?.inventario.habilitado !== false,
      },
      { to: "/app/vigia", label: "Vigia operacional", icon: ShieldAlert, subgrupo: "Monitoramento" },
      { to: "/app/estatisticas", label: "Estatísticas de materiais", icon: ChartColumn, subgrupo: "Indicadores" },
    ],
  },
  {
    label: "Adendos",
    descricao: "Ferramentas complementares",
    icon: OptionIcon,
    items: [
      { to: "/app/cronologia", label: "Regua cronologica", icon: Calendar, abrirNovaAba: true }
    ],
  }
];

function Navigation({
  groups,
  selectedGroup,
  configuracao,
  onNavigate,
  onClose,
}: {
  groups: NavGroup[];
  selectedGroup: NavGroup;
  configuracao?: Configuracao | undefined;
  onNavigate?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
}) {
  const [filtro, setFiltro] = useState("");
  const inputFiltro = useRef<HTMLInputElement>(null);
  useEffect(() => setFiltro(""), [selectedGroup.label]);
  useEffect(() => {
    const buscarAtalho = (event: KeyboardEvent) => {
      const alvo = event.target;
      const digitando = alvo instanceof HTMLElement && (alvo.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName));
      if (event.key === "/" && !digitando && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputFiltro.current?.focus();
      }
    };
    window.addEventListener("keydown", buscarAtalho);
    return () => window.removeEventListener("keydown", buscarAtalho);
  }, []);
  const termo = filtro.trim().toLocaleLowerCase("pt-BR");
  const moduloAtivo = !selectedGroup.modulo || !configuracao || configuracao.modulos[selectedGroup.modulo] !== false;
  const itens = selectedGroup.items.filter((item) =>
    (!item.visivel || item.visivel(configuracao)) &&
    (!termo || `${item.label} ${item.subgrupo ?? ""}`.toLocaleLowerCase("pt-BR").includes(termo)),
  );
  const gruposInativos = groups.filter((group) =>
    group.modulo && configuracao?.modulos[group.modulo] === false &&
    (!termo || group.label.toLocaleLowerCase("pt-BR").includes(termo)),
  );

  const renderItem = (item: NavItem) => {
    const classes = "group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring";
    const activeClasses = "group relative flex min-h-10 items-center gap-3 rounded-lg bg-sidebar-accent px-3 text-sm font-semibold text-sidebar-accent-foreground shadow-sm before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring";
    const content = <><item.icon className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{item.label}</span></>;
    const props = {
      activeOptions: { exact: item.exact ?? false },
      onClick: onNavigate,
      className: classes,
      activeProps: { className: activeClasses },
      ...(item.abrirNovaAba ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    } as const;
    return item.search
      ? <Link key={item.to} to="/app/produto" search={item.search} {...props}>{content}</Link>
      : <Link key={item.to} to={item.to} {...props}>{content}</Link>;
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-sidebar text-sidebar-foreground">
      <header className="border-b border-sidebar-border px-4 py-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold uppercase tracking-wide text-sidebar-primary">Almoxarifado</p>
            <p className="mt-0.5 truncate text-xs text-sidebar-foreground/60">{selectedGroup.label}</p>
          </div>
          {onClose && <Button variant="ghost" size="icon" className="-mr-2 -mt-1 size-8 md:hidden" onClick={onClose} aria-label="Fechar menu"><X className="size-4" /></Button>}
        </div>
      </header>

      <label className="mx-3 my-3 flex h-10 items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/40 px-3 text-sidebar-foreground/60 focus-within:border-sidebar-primary/60 focus-within:ring-1 focus-within:ring-sidebar-primary/30">
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <input
          ref={inputFiltro}
          value={filtro}
          onChange={(event) => setFiltro(event.target.value)}
          placeholder="Filtrar menu..."
          aria-label="Filtrar itens do menu"
          className="min-w-0 flex-1 bg-transparent text-sm text-sidebar-foreground outline-none placeholder:text-sidebar-foreground/45"
        />
        <kbd className="rounded bg-sidebar px-1.5 py-0.5 text-[10px] text-sidebar-foreground/50">/</kbd>
      </label>

      <nav aria-label={`Menu ${selectedGroup.label}`} className="sidebar-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {moduloAtivo ? (
          <>
            <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-sidebar-foreground/50">{selectedGroup.label}</p>
            <div className="space-y-1">
              {itens.map((item, index) => {
                const previous = itens[index - 1];
                const showSubgroup = item.subgrupo && item.subgrupo !== previous?.subgrupo;
                return <div key={item.to}>{showSubgroup && <p className="px-2 pb-1 pt-3 text-[9px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/40">{item.subgrupo}</p>}{renderItem(item)}</div>;
              })}
              {itens.length === 0 && <p className="px-2 py-4 text-sm text-sidebar-foreground/55">Nenhum item encontrado.</p>}
            </div>
          </>
        ) : (
          <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-sidebar-foreground/50">Módulo inativo</p>
        )}

        {gruposInativos.length > 0 && (
          <section className="mt-6 border-t border-sidebar-border pt-4" aria-label="Módulos disponíveis para ativar">
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sidebar-foreground/50">Disponíveis para ativar</p>
              <span className="rounded-full bg-sidebar-accent px-1.5 py-0.5 text-[10px] text-sidebar-foreground/60">{gruposInativos.length}</span>
            </div>
            <div className="space-y-1">
              {gruposInativos.map((group) => {
                const Icon = group.icon;
                return (
                  <Link key={group.label} to="/app/configuracoes" onClick={onNavigate} className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-sidebar-border/70 px-3 text-sm text-sidebar-foreground/70 transition-colors hover:border-sidebar-primary/50 hover:bg-sidebar-accent">
                    <span className="flex min-w-0 items-center gap-2.5"><Icon className="size-4 shrink-0" /><span className="truncate">{group.label}</span></span>
                    <span className="shrink-0 text-xs font-semibold text-sidebar-primary">Ativar</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </nav>

      {selectedGroup.descricao && <p className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-4 text-sidebar-foreground/45">{selectedGroup.descricao}</p>}
    </div>
  );
}

function SidebarRail({
  groups,
  selectedGroup,
  onSelect,
  onHoverSelect,
  onNavigate,
  onSwitchProject,
  onTogglePanel,
  panelOpen,
  online,
  configuracao,
}: {
  groups: NavGroup[];
  selectedGroup: NavGroup;
  onSelect: (group: NavGroup) => void;
  onHoverSelect?: ((group: NavGroup) => void) | undefined;
  onNavigate?: (() => void) | undefined;
  onSwitchProject: () => void;
  onTogglePanel?: (() => void) | undefined;
  panelOpen?: boolean;
  online: boolean;
  configuracao?: Configuracao | undefined;
}) {
  const inicio = groups.find((group) => group.label === "Visão geral") ?? groups[0];
  return (
    <div className="flex h-full w-14 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-2 md:w-16 md:py-3">
      {onTogglePanel ? (
        <button
          type="button"
          onClick={onTogglePanel}
          aria-pressed={panelOpen}
          data-menu-toggle
          aria-label={panelOpen ? "Recolher menu fixo" : "Fixar menu aberto"}
          title={panelOpen ? "Recolher menu fixo" : "Fixar menu aberto"}
          className="mb-3 flex size-10 shrink-0 items-center justify-center rounded-xl border border-sidebar-primary/40 bg-sidebar-accent text-sidebar-primary transition-colors hover:border-sidebar-primary hover:bg-sidebar-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          {panelOpen ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
        </button>
      ) : (
        <Link to="/app" onClick={() => { if (inicio) onSelect(inicio); onNavigate?.(); }} aria-label="Ir para o Dashboard" title="Dashboard" className="mb-3 flex size-10 shrink-0 items-center justify-center rounded-xl bg-sidebar-accent text-sidebar-primary">
          <Warehouse className="size-[19px]" aria-hidden="true" />
        </Link>
      )}

      <nav aria-label="Áreas do aplicativo" className="sidebar-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-1.5">
        {groups.map((group) => {
          const Icon = group.icon;
          const ativo = selectedGroup.label === group.label;
          const inativo = !!group.modulo && configuracao?.modulos[group.modulo] === false;
          if (group === inicio) {
            return (
              <Link key={group.label} to="/app" onPointerEnter={(event) => { if (event.pointerType === "mouse") onHoverSelect?.(group); }} onClick={() => { onSelect(group); onNavigate?.(); }} title="Dashboard" aria-label="Dashboard" className={`relative flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring ${ativo ? "bg-sidebar-accent text-sidebar-primary before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary" : "text-sidebar-foreground/65 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"}`}>
                <Icon className="size-[18px]" aria-hidden="true" />
              </Link>
            );
          }
          return (
            <button
              key={group.label}
              type="button"
              onPointerEnter={(event) => { if (event.pointerType === "mouse") onHoverSelect?.(group); }}
              onClick={() => onSelect(group)}
              aria-label={`Abrir área ${group.label}`}
              aria-pressed={ativo}
              title={group.label}
              className={[
                "relative flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                ativo ? "bg-sidebar-accent text-sidebar-primary" : "text-sidebar-foreground/65 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                ativo ? "before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary" : "",
              ].join(" ")}
            >
              <Icon className="size-[18px]" aria-hidden="true" />
              {inativo && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-sidebar-foreground/35" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>

      <div role="group" aria-label="Ações do projeto" className="mx-1.5 mt-2 flex shrink-0 flex-col items-center gap-1 rounded-xl border border-sidebar-border bg-sidebar-accent/30 px-1 py-1.5">
        <span className="mb-1 flex size-9 items-center justify-center" title={online ? "Conectado" : "Modo offline"} role="status" aria-label={online ? "Conectado" : "Modo offline"}>
          {online ? <span className="relative flex size-3 items-center justify-center"><span className="absolute size-3 animate-ping rounded-full bg-success/30" /><span className="relative size-2 rounded-full bg-success" /></span> : <WifiOff className="size-4 text-sidebar-primary" />}
        </span>
        <Link to="/app/dados" onClick={onNavigate} title="Dados e backup" aria-label="Dados e backup" className="flex size-9 items-center justify-center rounded-lg text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground">
          <Database className="size-4" aria-hidden="true" />
        </Link>
        <Link to="/app/configuracoes" onClick={onNavigate} title="Configurações" aria-label="Configurações" className="flex size-9 items-center justify-center rounded-lg text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground">
          <Settings className="size-4" aria-hidden="true" />
        </Link>
        <button type="button" onClick={() => { onNavigate?.(); onSwitchProject(); }} title="Trocar projeto" aria-label="Trocar projeto" className="flex size-9 items-center justify-center rounded-lg text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground">
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnline();
  const [projetoId, setProjetoAtivo] = useProjetoAtivoId();
  const navigate = useNavigate();
  const location = useLocation();
  const SIDEBAR_STORAGE_KEY = "almoxarifado.sidebar.painel-aberto";
  const [painelAberto, setPainelAberto] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "false";
  });
  const [painelTemporario, setPainelTemporario] = useState(false);
  const hoverBloqueado = useRef(false);
  const painelVisivel = painelAberto || painelTemporario;
  const [mobileMenuAberto, setMobileMenuAberto] = useState(false);
  const [agora, setAgora] = useState<Date | null>(null);

  const grupoDaRota = navGroups.find((group) => group.items.some((item) =>
    location.pathname === item.to || (item.to !== "/app" && location.pathname.startsWith(`${item.to}/`)),
  )) ?? navGroups[0]!;
  const [grupoAtivo, setGrupoAtivo] = useState<NavGroup>(grupoDaRota);

  const projeto = useLiveQuery(
    () => (projetoId ? getDB().projetos.get(projetoId) : undefined),
    [projetoId],
  );

  const configuracao = useLiveQuery(
    () => (projetoId ? configuracoesRepo.obter(projetoId) : undefined),
    [projetoId],
  );

  useEffect(() => {
    if (!projetoId) return;

    void inicializarProjeto(projetoId);
  }, [projetoId]);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(painelAberto));
  }, [painelAberto]);

  useEffect(() => {
    setGrupoAtivo(grupoDaRota);
  }, [grupoDaRota]);

  useEffect(() => {
    const atualizarRelogio = () => setAgora(new Date());
    atualizarRelogio();
    const intervalo = window.setInterval(atualizarRelogio, 1000);
    return () => window.clearInterval(intervalo);
  }, []);

  const trocarProjeto = () => {
    setProjetoAtivo(null);
    void navigate({ to: "/" });
  };

  const alternarMenuFixo = () => {
    if (painelAberto) {
      hoverBloqueado.current = true;
      setPainelTemporario(false);
      setPainelAberto(false);
    } else {
      setPainelTemporario(false);
      setPainelAberto(true);
    }
  };

  const statusLabel = online ? "Online" : "Modo offline";
  const statusDescricao = online
    ? "Dados salvos neste dispositivo"
    : "Sincroniza ao reconectar";

  return (
    <div className="min-h-screen bg-background">
      {/* Navegação fixa por área no desktop; no celular funciona como gaveta compacta. */}
      {mobileMenuAberto && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] md:hidden"
          onClick={() => setMobileMenuAberto(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className="fixed inset-y-0 left-0 z-30 hidden flex-row border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-sm md:flex"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse" && !painelAberto && !hoverBloqueado.current) setPainelTemporario(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          hoverBloqueado.current = false;
          setPainelTemporario(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !painelAberto && painelTemporario) {
            setPainelTemporario(false);
            hoverBloqueado.current = true;
            event.currentTarget.querySelector<HTMLButtonElement>("[data-menu-toggle]")?.focus();
          }
        }}
      >
        <SidebarRail
          groups={navGroups}
          selectedGroup={grupoAtivo}
          onSelect={(grupo) => {
            setGrupoAtivo(grupo);
            if (!painelAberto && !hoverBloqueado.current) setPainelTemporario(true);
          }}
          onHoverSelect={(grupo) => {
            if (!painelAberto && !hoverBloqueado.current) {
              setGrupoAtivo(grupo);
              setPainelTemporario(true);
            }
          }}
          onSwitchProject={trocarProjeto}
          onTogglePanel={alternarMenuFixo}
          panelOpen={painelAberto}
          online={online}
          configuracao={configuracao}
        />
        {painelVisivel && (
          <div className={`flex h-full w-64 shrink-0 border-r border-sidebar-border bg-sidebar ${painelAberto ? "" : "absolute inset-y-0 left-16 shadow-xl"}`}>
            <Navigation groups={navGroups} selectedGroup={grupoAtivo} configuracao={configuracao} />
          </div>
        )}
      </aside>

      {mobileMenuAberto && (
        <aside className="fixed inset-y-0 left-0 z-50 flex w-[min(92vw,23rem)] max-w-[23rem] flex-row overflow-hidden bg-sidebar text-sidebar-foreground shadow-2xl md:hidden">
          <SidebarRail
            groups={navGroups}
            selectedGroup={grupoAtivo}
            onSelect={setGrupoAtivo}
            onNavigate={() => setMobileMenuAberto(false)}
            onSwitchProject={trocarProjeto}
            online={online}
            configuracao={configuracao}
          />
          <Navigation
            groups={navGroups}
            selectedGroup={grupoAtivo}
            configuracao={configuracao}
            onNavigate={() => setMobileMenuAberto(false)}
            onClose={() => setMobileMenuAberto(false)}
          />
        </aside>
      )}

      <div className={painelAberto ? "md:pl-80" : "md:pl-16"}>
        <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/95 px-3 py-2.5 backdrop-blur sm:px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileMenuAberto(true)}
              aria-label="Abrir menu"
              title="Abrir menu"
            >
              <Menu className="size-4" />
            </Button>

            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:text-xs">
                Projeto ativo
              </p>
              <p className="truncate font-display text-base font-semibold leading-tight sm:text-lg">
                {projeto ? `${projeto.codigo} · ${projeto.nome}` : "Nenhum projeto"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-xs font-semibold text-primary sm:px-3 sm:text-sm"
              title="Horário local do dispositivo"
              aria-label={`Horário atual ${agora ? agora.toLocaleTimeString("pt-BR") : "carregando"}`}
            >
              <Clock3 className="size-3.5 sm:size-4" aria-hidden="true" />
              <span className="tabular-nums">
                {agora
                  ? new Intl.DateTimeFormat("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    }).format(agora)
                  : "--:--:--"}
              </span>
              <span className="hidden border-l border-primary/20 pl-2 text-xs font-medium text-muted-foreground xl:inline">
                {agora
                  ? new Intl.DateTimeFormat("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                    }).format(agora)
                  : "--/--"}
              </span>
            </div>

            <div
              className="hidden items-center gap-1.5 rounded-full border border-border/80 bg-muted/30 px-2.5 py-1.5 text-xs font-medium text-muted-foreground lg:flex"
              role="status"
              aria-live="polite"
              title={statusDescricao}
            >
              {online ? (
                <span className="relative flex size-2.5 items-center justify-center">
                  <span className="absolute size-2 animate-ping rounded-full bg-success/60" />
                  <span className="relative size-1.5 rounded-full bg-success" />
                </span>
              ) : (
                <WifiOff className="size-3.5 text-primary" />
              )}
              {statusLabel}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  className="h-10 gap-2 rounded-xl border border-primary/20 bg-primary px-3.5 font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-all hover:bg-primary/90 hover:shadow-md hover:shadow-primary/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:px-4"
                  aria-label="Abrir menu do projeto"
                >
                  <span className="flex size-6 items-center justify-center rounded-lg bg-primary-foreground/15">
                    <Settings className="size-3.5" aria-hidden="true" />
                  </span>
                  <span className="hidden sm:inline">Menu</span>
                  <ChevronDown className="size-4 opacity-80" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72 p-2">
                <DropdownMenuLabel className="px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Projeto ativo</p>
                    <p className="mt-1 truncate text-sm font-semibold text-foreground">
                      {projeto ? `${projeto.codigo} · ${projeto.nome}` : "Nenhum projeto"}
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild className="h-11 cursor-pointer rounded-lg px-3">
                  <Link to="/app/dados">
                    <Database className="size-4" />
                    <span>Dados e backup</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="h-11 cursor-pointer rounded-lg px-3">
                  <Link to="/app/configuracoes">
                    <Settings className="size-4" />
                    <span>Configurações</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={trocarProjeto}
                  className="h-11 cursor-pointer rounded-lg px-3 text-muted-foreground focus:text-foreground"
                >
                  <LogOut className="size-4" />
                  <span>Trocar projeto</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="p-3 sm:p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
