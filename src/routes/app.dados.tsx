import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArchiveRestore,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Fingerprint,
  HardDriveDownload,
  Import,
  Link2,
  LockKeyhole,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Timer,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useOnline, useProjetoAtivoId } from "@/hooks/useAppData";
import { getDB } from "@/db/db";
import {
  BACKUP_VERSAO,
  analisarBackupDados,
  criarBackupDados,
  gerarBackupDados,
  restaurarBackupDados,
  analisarRecuperacaoPins,
  restaurarPinsDoBackup,
  type BackupAnalise,
  type RecuperacaoPinsPreview,
} from "@/services/backup";
import { criptografarSnapshotProjeto, descriptografarSnapshotProjeto, lerEnvelopeSincronizacao } from "@/services/sincronizacao-projeto";
import { baixarProjetoNuvem, consultarProjetoNuvem, criarProjetoNuvem, enviarProjetoNuvem } from "@/lib/sincronizacao-r2";
import { criarCompartilhamentoProjeto, revogarCompartilhamentoProjeto } from "@/lib/compartilhamento-projeto-r2";
import { exportarProjetoParaExcel } from "@/services/exportacao-projeto";
import { lerArquivo, salvarDataset, type DatasetImportado } from "@/services/excel";
import { num } from "@/utils/format";

export const Route = createFileRoute("/app/dados")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dados e Backup — Almoxarifado" },
      {
        name: "description",
        content: "Gerenciamento de backup, restauração e exportação do projeto para Excel.",
      },
    ],
  }),
  component: DadosPage,
});

type Modulo = {
  tabela: string;
  label: string;
  descricao: string;
  grupo: "Base" | "Materiais" | "Equipamentos" | "Documentos" | "Inventário" | "Inteligência" | "Sistema";
};

const MODULOS: Modulo[] = [
  { tabela: "projetos", label: "Projetos", descricao: "Identidade e ciclo de vida dos projetos.", grupo: "Base" },
  { tabela: "categorias", label: "Categorias", descricao: "Catálogo global de materiais.", grupo: "Base" },
  { tabela: "categorias_equipamentos", label: "Categorias de equipamentos", descricao: "Classificação dos equipamentos por projeto.", grupo: "Equipamentos" },
  { tabela: "unidades", label: "Unidades", descricao: "Unidades de medida compartilhadas.", grupo: "Base" },
  { tabela: "empresas", label: "Empresas", descricao: "Empresas próprias, terceiros e fornecedores.", grupo: "Base" },
  { tabela: "funcionarios", label: "Funcionários", descricao: "Pessoas e vínculos organizacionais.", grupo: "Base" },
  { tabela: "locais", label: "Locais", descricao: "Locais físicos e frentes de trabalho.", grupo: "Base" },
  { tabela: "produtos", label: "Produtos", descricao: "Materiais, consumíveis e insumos.", grupo: "Materiais" },
  { tabela: "movimentacoes", label: "Movimentações", descricao: "Entradas, saídas, transferências e ajustes.", grupo: "Materiais" },
  { tabela: "equipes", label: "Equipes", descricao: "Equipes que segregam o estoque e a operação.", grupo: "Base" },
  { tabela: "equipe_membros", label: "Membros de equipes", descricao: "Relacionamento entre equipes e funcionários.", grupo: "Base" },
  { tabela: "arquivos", label: "Arquivos", descricao: "Metadados dos arquivos vinculados ao projeto.", grupo: "Sistema" },
  { tabela: "equipamentos", label: "Equipamentos", descricao: "Catálogo de modelos e parâmetros financeiros.", grupo: "Equipamentos" },
  { tabela: "estoque_equipamentos", label: "Estoque de equipamentos", descricao: "Unidades físicas e lotes controlados.", grupo: "Equipamentos" },
  { tabela: "apropriacoes", label: "Apropriações", descricao: "Equipamentos atribuídos a funcionários.", grupo: "Equipamentos" },
  { tabela: "movimentacoes_equipamentos", label: "Movimentações de equipamentos", descricao: "Histórico físico e operacional dos equipamentos.", grupo: "Equipamentos" },
  { tabela: "regras_consumo_equipamentos", label: "Regras de consumo", descricao: "Parâmetros de consumo por equipamento e produto.", grupo: "Equipamentos" },
  { tabela: "consumos_equipamentos", label: "Consumos de equipamentos", descricao: "Apropriações analíticas das saídas de materiais.", grupo: "Equipamentos" },
  { tabela: "manutencoes_equipamentos", label: "Manutenções", descricao: "Ocorrências técnicas e ciclo de manutenção.", grupo: "Equipamentos" },
  { tabela: "manutencao_documentos", label: "Documentos de manutenção", descricao: "Vínculos entre manutenção e documentação.", grupo: "Equipamentos" },
  { tabela: "apropriacoes_financeiras_equipamentos", label: "Apropriações financeiras", descricao: "Rateios de documentos para equipamentos.", grupo: "Equipamentos" },
  { tabela: "perfis_parametros_custos", label: "Perfis de parâmetros", descricao: "Versões reutilizáveis para simulação de custos.", grupo: "Equipamentos" },
  { tabela: "substituicoes_equipamentos", label: "Substituições de equipamentos", descricao: "Relação auditável entre o equipamento devolvido e seu substituto.", grupo: "Equipamentos" },
  { tabela: "documentos", label: "Documentos", descricao: "Notas fiscais, romaneios, pedidos e documentos internos.", grupo: "Documentos" },
  { tabela: "documento_itens", label: "Itens de documentos", descricao: "Itens, quantidades e valores documentais.", grupo: "Documentos" },
  { tabela: "documento_referencias", label: "Referências de documentos", descricao: "Relações entre documentos.", grupo: "Documentos" },
  { tabela: "inventarios", label: "Inventários", descricao: "Inventários físicos e seus estados.", grupo: "Inventário" },
  { tabela: "inventario_itens", label: "Itens de inventário", descricao: "Posições, contagens e divergências.", grupo: "Inventário" },
  { tabela: "inteligencia_acoes", label: "Ações de inteligência", descricao: "Acompanhamento, execução e resultado das recomendações.", grupo: "Inteligência" },
  { tabela: "configuracoes", label: "Configurações", descricao: "Regras, módulos habilitados e políticas do projeto.", grupo: "Sistema" },
  { tabela: "biometrias_faciais", label: "Biometrias faciais", descricao: "Vínculos locais dos cadastros faciais dos funcionários.", grupo: "Sistema" },
  { tabela: "clientes_face_api", label: "Clientes da API facial", descricao: "Clientes, escopos e credenciais da API facial vinculados ao projeto.", grupo: "Sistema" },
];

const GRUPOS = ["Base", "Materiais", "Equipamentos", "Documentos", "Inventário", "Inteligência", "Sistema"] as const;

type BackupPreview = {
  fileName: string;
  fileSize: number;
  json: string;
  analise: BackupAnalise;
};

function formatarBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}


function DadosPage() {
  const [projetoId] = useProjetoAtivoId();
  const online = useOnline();
  const inputXlsx = useRef<HTMLInputElement>(null);
  const inputBackup = useRef<HTMLInputElement>(null);
  const inputRecuperacaoPins = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<DatasetImportado | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [backupAceite, setBackupAceite] = useState(false);
  const [recuperacaoPins, setRecuperacaoPins] = useState<{ fileName: string; json: string; analise: RecuperacaoPinsPreview } | null>(null);
  const [recuperacaoPinsAceita, setRecuperacaoPinsAceita] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [statusRestauracao, setStatusRestauracao] = useState("Revalidando integridade e relacionamentos…");
  const [processando, setProcessando] = useState(false);
  const [senhaNuvem, setSenhaNuvem] = useState("");
  const [sincronizando, setSincronizando] = useState(false);
  const [estadoNuvem, setEstadoNuvem] = useState<{ existe: boolean; etag: string | null; atualizadoEm: string | null; tamanho: number } | null>(null);
  const [chaveRecuperacao, setChaveRecuperacao] = useState<string | null>(null);
  const [dialogRecuperacao, setDialogRecuperacao] = useState(false);
  const [dialogRotacao, setDialogRotacao] = useState(false);
  const [chaveRecuperacaoEntrada, setChaveRecuperacaoEntrada] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmacaoNovaSenha, setConfirmacaoNovaSenha] = useState("");
  const [validadeCompartilhamento, setValidadeCompartilhamento] = useState("7");
  const [compartilhandoProjeto, setCompartilhandoProjeto] = useState(false);
  const [linkCompartilhado, setLinkCompartilhado] = useState<{ url: string; expiraEm: string; token: string } | null>(null);

  const dados = useLiveQuery(async () => {
    const db = getDB();
    type RegistroProjeto = {
      id?: unknown;
      projeto_id?: unknown;
      categoria_id?: unknown;
      unidade_id?: unknown;
      unidade_base_id?: unknown;
      unidade_consumo_id?: unknown;
      equipe_id?: unknown;
      estoque_equipamento_id?: unknown;
      documento_id?: unknown;
      inventario_id?: unknown;
    };
    const tabelas: Array<[string, RegistroProjeto[]]> = await Promise.all(
      MODULOS.map(async ({ tabela }): Promise<[string, RegistroProjeto[]]> => {
        const existe = db.tables.some((item) => item.name === tabela);
        if (!existe) return [tabela, []];
        return [tabela, (await db.table(tabela).toArray()) as RegistroProjeto[]];
      }),
    );

    const mapa = new Map<string, RegistroProjeto[]>(tabelas);
    if (!projetoId) {
      return MODULOS.map((modulo) => ({ ...modulo, quantidade: 0 }));
    }

    const equipeIds = new Set(
      (mapa.get("equipes") ?? [])
        .filter((item) => item.projeto_id === projetoId)
        .map((item) => String(item.id)),
    );
    const documentoIds = new Set(
      (mapa.get("documentos") ?? [])
        .filter((item) => item.projeto_id === projetoId)
        .map((item) => String(item.id)),
    );
    const inventarioIds = new Set(
      (mapa.get("inventarios") ?? [])
        .filter((item) => item.projeto_id === projetoId)
        .map((item) => String(item.id)),
    );
    const estoqueEquipamentoIds = new Set(
      (mapa.get("estoque_equipamentos") ?? [])
        .filter((item) => item.projeto_id === projetoId)
        .map((item) => String(item.id)),
    );
    const produtosProjeto = (mapa.get("produtos") ?? []).filter((item) => item.projeto_id === projetoId);
    const categoriasUsadas = new Set(
      produtosProjeto.map((item) => String(item.categoria_id ?? "")).filter(Boolean),
    );
    const unidadesUsadas = new Set(
      [
        ...produtosProjeto.map((item) => String(item.unidade_id ?? "")),
        ...(mapa.get("regras_consumo_equipamentos") ?? [])
          .filter((item) => item.projeto_id === projetoId)
          .flatMap((item) => [String(item.unidade_base_id ?? ""), String(item.unidade_consumo_id ?? "")]),
        ...(mapa.get("consumos_equipamentos") ?? [])
          .filter((item) => item.projeto_id === projetoId)
          .map((item) => String(item.unidade_id ?? "")),
      ].filter(Boolean),
    );

    const contar = (tabela: string) => {
      const registros = mapa.get(tabela) ?? [];
      if (tabela === "categorias") return registros.filter((item) => categoriasUsadas.has(String(item.id))).length;
      if (tabela === "unidades") return registros.filter((item) => unidadesUsadas.has(String(item.id))).length;
      if (tabela === "equipe_membros") return registros.filter((item) => equipeIds.has(String(item.equipe_id))).length;
      if (tabela === "apropriacoes") return registros.filter((item) => estoqueEquipamentoIds.has(String(item.estoque_equipamento_id))).length;
      if (tabela === "documento_itens") return registros.filter((item) => documentoIds.has(String(item.documento_id))).length;
      if (tabela === "inventario_itens") return registros.filter((item) => inventarioIds.has(String(item.inventario_id))).length;
      if (tabela === "projetos") return registros.filter((item) => item.id === projetoId).length;
      return registros.filter((item) => !item.projeto_id || item.projeto_id === projetoId).length;
    };

    return MODULOS.map((modulo) => ({ ...modulo, quantidade: contar(modulo.tabela) }));
  }, [projetoId]);

  const totalRegistros = useMemo(
    () => (dados ?? []).reduce((total, modulo) => total + modulo.quantidade, 0),
    [dados],
  );

  const gruposDados = useMemo(() => {
    return GRUPOS.map((grupo) => ({
      grupo,
      itens: (dados ?? []).filter((item) => item.grupo === grupo),
      total: (dados ?? [])
        .filter((item) => item.grupo === grupo)
        .reduce((total, item) => total + item.quantidade, 0),
    })).filter((item) => item.itens.length > 0);
  }, [dados]);

  const exportarExcel = async () => {
    if (!projetoId) return;
    try {
      setProcessando(true);
      await exportarProjetoParaExcel(projetoId);
      toast.success("Projeto exportado para Excel.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar o projeto.");
    } finally {
      setProcessando(false);
    }
  };

  const gerarBackup = async () => {
    if (!projetoId) {
      toast.error("Selecione um projeto antes de gerar o backup.");
      return;
    }
    try {
      setProcessando(true);
      await gerarBackupDados(projetoId);
      toast.success(`Backup de projeto v${BACKUP_VERSAO} gerado com integridade SHA-256.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o backup.");
    } finally {
      setProcessando(false);
    }
  };

  const importarPlanilha = async (file: File) => {
    try {
      setPreview(await lerArquivo(await file.arrayBuffer()));
    } catch (error) {
      toast.error(`Falha ao ler a planilha: ${error instanceof Error ? error.message : "arquivo inválido"}`);
    }
  };

  const confirmarImportacao = async () => {
    if (!preview || !projetoId) return;
    try {
      setProcessando(true);
      await salvarDataset(preview, projetoId);
      setPreview(null);
      toast.success("Dados da planilha importados para o projeto ativo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível importar a planilha.");
    } finally {
      setProcessando(false);
    }
  };

  const prepararBackup = async (file: File) => {
    try {
      setRestaurando(true);
      setStatusRestauracao("Lendo e validando o arquivo…");
      const json = await file.text();
      setStatusRestauracao("Conferindo o projeto de origem e a integridade do backup…");
      const analise = await analisarBackupDados(json, projetoId);
      setBackupAceite(false);
      setBackupPreview({ fileName: file.name, fileSize: file.size, json, analise });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar o backup.");
    } finally {
      setRestaurando(false);
    }
  };

  const prepararRecuperacaoPins = async (file: File) => {
    if (!projetoId) return;
    try {
      setRestaurando(true);
      const json = await file.text();
      const analise = await analisarRecuperacaoPins(json, projetoId);
      setRecuperacaoPins({ fileName: file.name, json, analise });
      setRecuperacaoPinsAceita(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível analisar o backup para recuperar os PINs.");
    } finally {
      setRestaurando(false);
    }
  };

  const confirmarRecuperacaoPins = async () => {
    if (!projetoId || !recuperacaoPins || !recuperacaoPinsAceita) return;
    try {
      setRestaurando(true);
      const resultado = await restaurarPinsDoBackup(recuperacaoPins.json, projetoId);
      setRecuperacaoPins(null);
      setRecuperacaoPinsAceita(false);
      toast.success(`${num(resultado.funcionariosAtualizados)} verificadores de PIN restaurados. Validação por PIN ativada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível restaurar os verificadores de PIN.");
    } finally {
      setRestaurando(false);
    }
  };

  const confirmarRestauracao = async () => {
    if (!projetoId) {
      toast.error("Abra um projeto antes de restaurar um backup.");
      return;
    }
    if (!backupPreview || !backupAceite) return;
    try {
      setRestaurando(true);
      setStatusRestauracao("Aplicando o backup ao projeto autorizado…");
      const resultado = await restaurarBackupDados(backupPreview.json, {
        projetoAtualId: projetoId,
        confirmarSubstituicao: true,
      });
      setStatusRestauracao("Restauração concluída com sucesso.");
      setBackupPreview(null);
      setBackupAceite(false);
      toast.success(`Projeto restaurado: ${num(resultado.registrosImportados)} registros restaurados e ${num(resultado.registrosSubstituidos)} registros substituídos.`);
    } catch (error) {
      setStatusRestauracao("A importação foi interrompida. Nenhum dado parcial foi aplicado.");
      toast.error(error instanceof Error ? error.message : "Não foi possível restaurar o backup.");
    } finally {
      setRestaurando(false);
    }
  };

  const configurarNuvem = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Abra um projeto e informe uma senha de sincronização com pelo menos 16 caracteres.");
      return;
    }
    try {
      setSincronizando(true);
      const resultado = await criarProjetoNuvem({ data: { projetoId, senha: senhaNuvem } });
      setEstadoNuvem({ existe: false, etag: null, atualizadoEm: null, tamanho: 0 });
      setChaveRecuperacao(resultado.chaveRecuperacao);
      setDialogRecuperacao(true);
      toast.success("Sincronização do projeto configurada na nuvem.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível configurar a sincronização.");
    } finally {
      setSincronizando(false);
    }
  };

  const gerarRecuperacao = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Informe a senha atual do projeto para gerar a chave de recuperação.");
      return;
    }
    try {
      setSincronizando(true);
      const resultado = await criarProjetoNuvem({ data: { projetoId, senha: senhaNuvem, operacao: "gerar_recuperacao" } });
      setChaveRecuperacao(resultado.chaveRecuperacao);
      setDialogRecuperacao(true);
      toast.success("Chave de recuperação gerada. Guarde-a fora do sistema.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar a chave de recuperação.");
    } finally {
      setSincronizando(false);
    }
  };

  const rotacionarSenha = async () => {
    if (!projetoId || chaveRecuperacaoEntrada.length < 32) {
      toast.error("Informe a chave de recuperação completa.");
      return;
    }
    if (novaSenha.length < 16) {
      toast.error("A nova senha deve ter pelo menos 16 caracteres.");
      return;
    }
    if (novaSenha !== confirmacaoNovaSenha) {
      toast.error("A confirmação da nova senha não confere.");
      return;
    }
    let chaveGerada: string | null = null;
    try {
      setSincronizando(true);
      const backup = await criarBackupDados(projetoId);
      const resultado = await criarProjetoNuvem({
        data: {
          projetoId,
          senha: novaSenha,
          chaveRecuperacao: chaveRecuperacaoEntrada,
          operacao: "rotacionar_recuperacao",
        },
      });
      chaveGerada = resultado.chaveRecuperacao;
      setSenhaNuvem(novaSenha);
      setChaveRecuperacao(chaveGerada);
      if (!resultado.estado) throw new Error("A API não retornou o estado remoto do projeto.");
      setEstadoNuvem(resultado.estado);
      const snapshot = await criptografarSnapshotProjeto(projetoId, backup, novaSenha);
      const resposta = await enviarProjetoNuvem({
        data: {
          projetoId,
          senha: novaSenha,
          envelope: new TextDecoder().decode(snapshot.bytes),
          etagAtual: resultado.estado.etag,
        },
      });
      setChaveRecuperacaoEntrada("");
      setNovaSenha("");
      setConfirmacaoNovaSenha("");
      setDialogRotacao(false);
      setEstadoNuvem({ existe: true, etag: resposta.etag, atualizadoEm: resposta.atualizadoEm, tamanho: resposta.tamanho });
      setDialogRecuperacao(true);
      toast.success("Senha trocada e snapshot remoto recriptografado com sucesso.");
    } catch (error) {
      if (chaveGerada) {
        setDialogRotacao(false);
        setDialogRecuperacao(true);
      }
      toast.error(error instanceof Error ? error.message : "Não foi possível trocar a senha do projeto.");
    } finally {
      setSincronizando(false);
    }
  };

  const copiarChaveRecuperacao = async () => {
    if (!chaveRecuperacao) return;
    try {
      await navigator.clipboard.writeText(chaveRecuperacao);
      toast.success("Chave de recuperação copiada.");
    } catch {
      toast.error("Não foi possível copiar a chave. Use o botão de download.");
    }
  };

  const baixarChaveRecuperacao = () => {
    if (!chaveRecuperacao || !projetoId) return;
    const blob = new Blob([
      `ALMOXARIFADO — CHAVE DE RECUPERAÇÃO\n\nProjeto: ${projetoId}\nChave: ${chaveRecuperacao}\n\nGuarde este arquivo offline. A chave não será exibida novamente automaticamente.\n`,
    ], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `chave-recuperacao-${projetoId}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const consultarNuvem = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Informe a senha de sincronização para consultar o projeto.");
      return;
    }
    try {
      setSincronizando(true);
      const estado = await consultarProjetoNuvem({ data: { projetoId, senha: senhaNuvem } });
      setEstadoNuvem(estado);
      toast.success(estado.existe ? "Snapshot remoto localizado." : "Projeto configurado, mas ainda sem snapshot.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível consultar a nuvem.");
    } finally {
      setSincronizando(false);
    }
  };

  const enviarNuvem = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Informe a senha de sincronização antes de enviar.");
      return;
    }
    try {
      setSincronizando(true);
      const backup = await criarBackupDados(projetoId);
      const snapshot = await criptografarSnapshotProjeto(projetoId, backup, senhaNuvem);
      const resposta = await enviarProjetoNuvem({
        data: {
          projetoId,
          senha: senhaNuvem,
          envelope: new TextDecoder().decode(snapshot.bytes),
          etagAtual: estadoNuvem?.etag ?? null,
        },
      });
      setEstadoNuvem({ existe: true, etag: resposta.etag, atualizadoEm: resposta.atualizadoEm, tamanho: resposta.tamanho });
      toast.success("Snapshot criptografado enviado para a nuvem.");
    } catch (error) {
      const mensagem = error instanceof Error ? error.message : "Não foi possível enviar o snapshot.";
      if (mensagem.includes("CONFLITO_NUVEM")) {
        try {
          const estadoAtualizado = await consultarProjetoNuvem({ data: { projetoId, senha: senhaNuvem } });
          setEstadoNuvem(estadoAtualizado);
        } catch {
          // A mensagem principal abaixo já orienta o operador a consultar
          // novamente; não ocultamos o conflito por uma falha secundária.
        }
        toast.error("Conflito detectado: outro dispositivo atualizou o projeto. O estado remoto foi recarregado; baixe-o para revisar antes de enviar novamente.");
      } else {
        toast.error(mensagem);
      }
    } finally {
      setSincronizando(false);
    }
  };

  const baixarNuvem = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Informe a senha de sincronização antes de baixar.");
      return;
    }
    try {
      setSincronizando(true);
      const remoto = await baixarProjetoNuvem({ data: { projetoId, senha: senhaNuvem } });
      const envelope = lerEnvelopeSincronizacao(new TextEncoder().encode(remoto.envelope));
      const backup = await descriptografarSnapshotProjeto(envelope, projetoId, senhaNuvem);
      const json = JSON.stringify(backup, null, 2);
      const analise = await analisarBackupDados(json, projetoId);
      setEstadoNuvem({ existe: true, etag: remoto.etag, atualizadoEm: remoto.atualizadoEm, tamanho: new TextEncoder().encode(remoto.envelope).byteLength });
      setBackupAceite(false);
      setBackupPreview({ fileName: "snapshot-remoto.enc.json", fileSize: new TextEncoder().encode(remoto.envelope).byteLength, json, analise });
      toast.success("Snapshot remoto baixado. Revise os dados antes de restaurar.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível baixar o snapshot remoto.");
    } finally {
      setSincronizando(false);
    }
  };

  const gerarSegredoCompartilhamento = (): string => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    let binario = "";
    for (const byte of bytes) binario += String.fromCharCode(byte);
    return btoa(binario).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
  };

  const compartilharProjeto = async () => {
    if (!projetoId || senhaNuvem.length < 16) {
      toast.error("Informe a senha do projeto com pelo menos 16 caracteres.");
      return;
    }
    try {
      setCompartilhandoProjeto(true);
      const backup = await criarBackupDados(projetoId);
      const segredo = gerarSegredoCompartilhamento();
      const snapshot = await criptografarSnapshotProjeto(projetoId, backup, segredo);
      const expiraEm = new Date(Date.now() + Number(validadeCompartilhamento) * 86_400_000).toISOString();
      const resultado = await criarCompartilhamentoProjeto({
        data: { projetoId, senha: senhaNuvem, envelope: new TextDecoder().decode(snapshot.bytes), expiraEm },
      });
      const url = `${window.location.origin}/compartilhar-projeto?projeto=${encodeURIComponent(projetoId)}&token=${resultado.token}#chave=${segredo}`;
      setLinkCompartilhado({ url, expiraEm: resultado.expiraEm, token: resultado.token });
      toast.success("Link seguro do projeto criado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o link do projeto.");
    } finally {
      setCompartilhandoProjeto(false);
    }
  };

  const copiarLinkCompartilhado = async () => {
    if (!linkCompartilhado) return;
    try {
      await navigator.clipboard.writeText(linkCompartilhado.url);
      toast.success("Link seguro copiado.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const compartilharLinkWhatsApp = () => {
    if (!linkCompartilhado) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(`Acesse o projeto compartilhado do almoxarifado: ${linkCompartilhado.url}`)}`, "_blank", "noopener,noreferrer");
  };

  const revogarLinkCompartilhado = async () => {
    if (!projetoId || !senhaNuvem || !linkCompartilhado) return;
    try {
      setCompartilhandoProjeto(true);
      await revogarCompartilhamentoProjeto({ data: { projetoId, senha: senhaNuvem, token: linkCompartilhado.token } });
      setLinkCompartilhado(null);
      toast.success("Link revogado. Ele não poderá mais ser utilizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível revogar o link.");
    } finally {
      setCompartilhandoProjeto(false);
    }
  };

  const podeRestaurar = !!backupPreview && backupPreview.analise.valido && backupPreview.analise.projeto_igual && backupAceite && !restaurando;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 pb-8">
      <header className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Database className="size-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Dados</h1>
                <Badge variant="outline">Gestão do aplicativo</Badge>
              </div>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Backup e restauração do projeto ativo. O arquivo só pode restaurar o mesmo projeto que o gerou.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            <span className={`size-2 rounded-full ${online ? "bg-success" : "bg-primary"}`} />
            {online ? "Online" : "Offline"}
          </div>
        </div>
      </header>

      <Card className="overflow-hidden border-l-4 border-l-sky-500 shadow-sm">
        <CardHeader className="border-b bg-sky-500/[0.04] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-sky-500/10 p-2.5 text-sky-700"><Share2 className="size-5" /></div>
            <div>
              <h2 className="font-semibold">Compartilhar projeto com outro usuário</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">Crie um link temporário para adicionar uma cópia integral e validada deste projeto em outro dispositivo.</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <label className="space-y-2">
              <span className="flex items-center gap-2 text-sm font-medium"><Timer className="size-4 text-primary" /> Validade do link</span>
              <select value={validadeCompartilhamento} onChange={(event) => setValidadeCompartilhamento(event.target.value)} className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" disabled={compartilhandoProjeto}>
                <option value="1">24 horas</option>
                <option value="7">7 dias</option>
                <option value="30">30 dias</option>
              </select>
            </label>
            <Button onClick={() => void compartilharProjeto()} disabled={compartilhandoProjeto || !projetoId || senhaNuvem.length < 16} className="h-11">
              {compartilhandoProjeto ? <RefreshCw className="size-4 animate-spin" /> : <Link2 className="size-4" />} Criar link seguro
            </Button>
          </div>
          <div className="rounded-xl border border-sky-200/70 bg-sky-50/50 p-4 text-sm dark:bg-sky-950/20">
            <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-sky-700" /> Criptografia e validação</p>
            <p className="mt-1 leading-5 text-muted-foreground">Os dados são criptografados no seu navegador. A chave fica protegida no fragmento do link e a senha do projeto nunca é compartilhada. O link expira automaticamente e pode ser revogado.</p>
          </div>
          {linkCompartilhado && (
            <div className="space-y-3 rounded-xl border border-emerald-300/70 bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 text-emerald-700" /> Link criado</p>
                <Badge variant="outline">Expira em {new Date(linkCompartilhado.expiraEm).toLocaleString("pt-BR")}</Badge>
              </div>
              <div className="break-all rounded-lg border bg-background p-3 font-mono text-xs leading-5">{linkCompartilhado.url}</div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button variant="outline" onClick={() => void copiarLinkCompartilhado()} disabled={compartilhandoProjeto}><Copy className="size-4" /> Copiar link</Button>
                <Button variant="outline" onClick={compartilharLinkWhatsApp} disabled={compartilhandoProjeto}><MessageCircle className="size-4" /> WhatsApp</Button>
                <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => void revogarLinkCompartilhado()} disabled={compartilhandoProjeto}><XCircle className="size-4" /> Revogar link</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="overflow-hidden border-border/70 shadow-sm">
          <CardHeader className="border-b bg-muted/20 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><FileSpreadsheet className="size-5" /></div>
              <div>
                <h2 className="font-semibold">Exportar projeto para Excel</h2>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">Exportação integral das tabelas do projeto, inclusive hashes de PIN e chaves de API.</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border bg-muted/10 p-3"><p className="text-xs text-muted-foreground">Projeto ativo</p><p className="mt-1 text-sm font-semibold">{projetoId ? "Selecionado" : "Nenhum"}</p></div>
              <div className="rounded-xl border bg-muted/10 p-3"><p className="text-xs text-muted-foreground">Módulos</p><p className="mt-1 num text-lg font-bold">{dados?.length ?? 0}</p></div>
              <div className="rounded-xl border bg-muted/10 p-3"><p className="text-xs text-muted-foreground">Registros</p><p className="mt-1 num text-lg font-bold">{num(totalRegistros)}</p></div>
            </div>

            <div className="rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm">
              <p className="font-semibold">A planilha inclui credenciais técnicas</p>
              <p className="mt-1 leading-5 text-muted-foreground">Hashes e salts de PIN, além de chaves de API, serão exportados e poderão ser importados. Guarde o arquivo como dado confidencial.</p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => void exportarExcel()} disabled={processando || !projetoId} className="sm:flex-1">
                {processando ? <RefreshCw className="size-4 animate-spin" /> : <Download className="size-4" />}
                Exportar projeto
              </Button>
              <Button variant="outline" onClick={() => inputXlsx.current?.click()} disabled={processando || !projetoId} className="sm:flex-1">
                <Import className="size-4" /> Importar planilha
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border/70 shadow-sm">
          <CardHeader className="border-b bg-muted/20 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-700"><ShieldCheck className="size-5" /></div>
              <div>
                <h2 className="font-semibold">Backup integral do projeto</h2>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">JSON completo, isolado pelo projeto ativo e validado por SHA-256.</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4 text-sm dark:bg-emerald-950/20">
                <p className="font-semibold">Formato v{BACKUP_VERSAO}</p>
                <p className="mt-1 leading-5 text-muted-foreground">Todos os módulos atuais, incluindo custos, manutenção, regras, perfis e inteligência.</p>
              </div>
              <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4 text-sm">
                <p className="font-semibold flex items-center gap-2"><Fingerprint className="size-4 text-primary" /> Integridade SHA-256</p>
                <p className="mt-1 leading-5 text-muted-foreground">O conteúdo é verificado antes da restauração.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => void gerarBackup()} disabled={processando || !projetoId} className="sm:flex-1">
                {processando ? <RefreshCw className="size-4 animate-spin" /> : <HardDriveDownload className="size-4" />}
                Gerar backup
              </Button>
              <Button variant="outline" onClick={() => inputBackup.current?.click()} disabled={!projetoId || restaurando || processando} className="sm:flex-1">
                {restaurando ? <RefreshCw className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
                Restaurar projeto
              </Button>
            </div>

            <p className="text-xs leading-5 text-muted-foreground">O backup só pode ser restaurado no projeto ativo que possui a mesma identidade do arquivo. A restauração substitui o estado salvo desse projeto.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden border-l-4 border-l-amber-500 shadow-sm">
        <CardHeader className="border-b bg-amber-500/[0.04] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-700"><KeyRound className="size-5" /></div>
            <div>
              <h2 className="font-semibold">Recuperar PINs e validação por PIN</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">Restaura somente os verificadores dos funcionários correspondentes e a configuração de validação. O restante do projeto não é alterado.</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <p className="text-sm leading-5 text-muted-foreground">Selecione um backup JSON íntegro do mesmo projeto. A associação usa o ID do funcionário e confere o CPF quando disponível; nenhum PIN em texto puro é recuperado ou exibido.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => inputRecuperacaoPins.current?.click()} disabled={!projetoId || restaurando || processando}>
              {restaurando ? <RefreshCw className="size-4 animate-spin" /> : <FileJson className="size-4" />}
              Selecionar backup JSON
            </Button>
          </div>
          {recuperacaoPins && (
            <div className="space-y-4 rounded-xl border border-amber-300/60 bg-amber-50/40 p-4 dark:bg-amber-950/15">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <InfoBox label="Arquivo" valor={recuperacaoPins.fileName} detalhe="Assinatura SHA-256 válida" />
                <InfoBox label="PINs no backup" valor={num(recuperacaoPins.analise.pinsNoBackup)} detalhe="Verificadores completos" />
                <InfoBox label="Correspondências" valor={num(recuperacaoPins.analise.funcionariosCorrespondentes)} detalhe="Funcionários atuais" />
                <InfoBox label="CPF divergente" valor={num(recuperacaoPins.analise.cpfsDivergentes)} detalhe="Ignorados por segurança de vínculo" />
              </div>
              <p className="text-sm">Validação no backup: <strong>{recuperacaoPins.analise.validacaoAtivadaNoBackup && recuperacaoPins.analise.metodoValidacaoNoBackup === "PIN" ? "ativada por PIN" : "não configurada para PIN"}</strong></p>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background p-3 text-sm">
                <input type="checkbox" checked={recuperacaoPinsAceita} onChange={(event) => setRecuperacaoPinsAceita(event.target.checked)} disabled={restaurando} className="mt-0.5 size-4 accent-primary" />
                <span>Confirmo a recuperação seletiva dos verificadores listados e a ativação da validação por PIN, sem restaurar os demais dados do projeto.</span>
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button onClick={() => void confirmarRecuperacaoPins()} disabled={!recuperacaoPinsAceita || restaurando || !recuperacaoPins.analise.validacaoAtivadaNoBackup || recuperacaoPins.analise.metodoValidacaoNoBackup !== "PIN" || recuperacaoPins.analise.funcionariosCorrespondentes === 0}>
                  {restaurando ? <RefreshCw className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                  Restaurar PINs e validação
                </Button>
                <Button variant="ghost" onClick={() => { setRecuperacaoPins(null); setRecuperacaoPinsAceita(false); }} disabled={restaurando}>Cancelar</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden border-primary/25 shadow-sm">
        <CardHeader className="border-b bg-primary/[0.04] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><Cloud className="size-5" /></div>
            <div className="min-w-0">
              <h2 className="font-semibold">Sincronização segura com a nuvem</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">O projeto é armazenado como um objeto criptografado no R2. O envio é manual e só substitui uma versão remota que você já consultou.</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <label className="space-y-2">
              <span className="flex items-center gap-2 text-sm font-medium"><LockKeyhole className="size-4 text-primary" /> Senha do projeto</span>
              <input
                type="password"
                value={senhaNuvem}
                onChange={(event) => setSenhaNuvem(event.target.value)}
                placeholder="Mínimo de 16 caracteres"
                autoComplete="new-password"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                disabled={!projetoId || sincronizando}
              />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => void configurarNuvem()} disabled={!projetoId || sincronizando || senhaNuvem.length < 16}>
                <Cloud className="size-4" /> Configurar projeto
              </Button>
              <Button variant="ghost" onClick={() => void gerarRecuperacao()} disabled={!projetoId || sincronizando || senhaNuvem.length < 16}>
                <KeyRound className="size-4" /> Gerar recuperação
              </Button>
              <Button variant="ghost" onClick={() => setDialogRotacao(true)} disabled={!projetoId || sincronizando}>
                <LockKeyhole className="size-4" /> Trocar senha
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border bg-muted/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{estadoNuvem?.existe ? "Snapshot remoto disponível" : estadoNuvem ? "Projeto configurado, sem snapshot" : "Estado remoto não consultado"}</p>
              <p className="mt-1 text-xs text-muted-foreground">{estadoNuvem?.atualizadoEm ? `Atualizado em ${new Date(estadoNuvem.atualizadoEm).toLocaleString("pt-BR")}` : "Consulte o projeto para carregar a versão atual."}</p>
            </div>
            <Button variant="secondary" onClick={() => void consultarNuvem()} disabled={!projetoId || sincronizando || senhaNuvem.length < 16}>
              <RefreshCw className="size-4" /> Consultar estado
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => void enviarNuvem()} disabled={!projetoId || sincronizando || senhaNuvem.length < 16 || (estadoNuvem === null)}>
              <CloudUpload className="size-4" /> {sincronizando ? "Processando…" : "Enviar snapshot"}
            </Button>
            <Button variant="outline" onClick={() => void baixarNuvem()} disabled={!projetoId || sincronizando || senhaNuvem.length < 16 || !estadoNuvem?.existe}>
              <CloudDownload className="size-4" /> Baixar para revisar
            </Button>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">A senha não é salva no navegador. Sem ela, não será possível descriptografar o snapshot remoto. O botão de baixar abre a mesma revisão de segurança usada pelos backups locais.</p>
        </CardContent>
      </Card>

      <Dialog open={dialogRotacao} onOpenChange={setDialogRotacao}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><LockKeyhole className="size-5 text-primary" /> Trocar senha do projeto</DialogTitle>
            <DialogDescription>
              Use a chave de recuperação para definir uma nova senha. O snapshot local será recriptografado e reenviado automaticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-2">
              <span className="text-sm font-medium">Chave de recuperação atual</span>
              <input
                type="password"
                value={chaveRecuperacaoEntrada}
                onChange={(event) => setChaveRecuperacaoEntrada(event.target.value)}
                placeholder="Cole a chave salva anteriormente"
                autoComplete="off"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">Nova senha</span>
              <input
                type="password"
                value={novaSenha}
                onChange={(event) => setNovaSenha(event.target.value)}
                placeholder="Mínimo de 16 caracteres"
                autoComplete="new-password"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">Confirmar nova senha</span>
              <input
                type="password"
                value={confirmacaoNovaSenha}
                onChange={(event) => setConfirmacaoNovaSenha(event.target.value)}
                placeholder="Repita a nova senha"
                autoComplete="new-password"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <p className="rounded-xl border border-warning/30 bg-warning/5 p-3 text-xs leading-5 text-muted-foreground">
              A chave usada será invalidada e uma nova chave será gerada. Guarde a nova chave quando ela aparecer.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogRotacao(false)} disabled={sincronizando}>Cancelar</Button>
            <Button onClick={() => void rotacionarSenha()} disabled={sincronizando}><LockKeyhole className="size-4" /> {sincronizando ? "Trocando…" : "Trocar senha"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogRecuperacao} onOpenChange={setDialogRecuperacao}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary" /> Chave de recuperação</DialogTitle>
            <DialogDescription>
              Guarde esta chave offline, de preferência em um gerenciador de senhas ou arquivo protegido. Ela não é armazenada em texto puro e não será exibida novamente automaticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-xl border-2 border-primary/25 bg-primary/[0.04] p-4">
              <code className="block break-all text-sm leading-6">{chaveRecuperacao}</code>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">Esta chave permitirá recuperar o acesso e trocar a senha do projeto em uma etapa posterior. Não a envie por mensagens ou salve junto com os dados locais.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => void copiarChaveRecuperacao()} disabled={!chaveRecuperacao}><Copy className="size-4" /> Copiar chave</Button>
            <Button onClick={baixarChaveRecuperacao} disabled={!chaveRecuperacao}><Download className="size-4" /> Baixar arquivo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card className="overflow-hidden border-border/70 shadow-sm">
        <CardHeader className="border-b bg-muted/20 p-5 sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-semibold">Estrutura coberta pelo backup</h2>
              <p className="mt-1 text-sm text-muted-foreground">A estrutura abaixo acompanha o banco atual, incluindo os módulos adicionados nas últimas etapas.</p>
            </div>
            <Badge variant="secondary">{MODULOS.length} tabelas</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-6">
          <div className="space-y-5">
            {gruposDados.map((grupo) => (
              <section key={grupo.grupo}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.15em] text-primary">{grupo.grupo}</h3>
                  <span className="num text-xs text-muted-foreground">{num(grupo.total)} registros</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {grupo.itens.map((modulo) => (
                    <div key={modulo.tabela} className="rounded-xl border p-4 transition-colors hover:bg-muted/20">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">{modulo.label}</p>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">{modulo.descricao}</p>
                        </div>
                        <span className="num shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{num(modulo.quantidade)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </CardContent>
      </Card>

      <input
        ref={inputXlsx}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importarPlanilha(file);
        }}
      />
      <input
        ref={inputBackup}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void prepararBackup(file);
        }}
      />
      <input
        ref={inputRecuperacaoPins}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void prepararRecuperacaoPins(file);
        }}
      />

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pré-visualização da importação do projeto</DialogTitle>
            <DialogDescription>Os dados da planilha substituirão os dados atuais do projeto ativo. A importação só grava após todas as validações.</DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="space-y-3 text-sm">
              <div className="space-y-3 text-sm">
                <div className="rounded-xl border bg-muted/20 p-4">
                  <p className="font-semibold">
                    {num(
                      Object.values(preview.contagens).reduce(
                        (total, quantidade) => total + quantidade,
                        0,
                      ),
                    )}{" "}
                    registros · {Object.values(preview.contagens).filter(Boolean).length} módulos
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    A planilha foi reconhecida em todas as tabelas suportadas pelo projeto.
                  </p>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    ["Produtos", preview.contagens["produtos"]],
                    ["Movimentações", preview.contagens["movimentacoes"]],
                    ["Equipamentos", preview.contagens["equipamentos"]],
                    ["Estoque de equipamentos", preview.contagens["estoque_equipamentos"]],
                    ["Mov. equipamentos", preview.contagens["movimentacoes_equipamentos"]],
                    ["Manutenções", preview.contagens["manutencoes_equipamentos"]],
                    ["Documentos", preview.contagens["documentos"]],
                    ["Itens de documentos", preview.contagens["documento_itens"]],
                    ["Inventários", preview.contagens["inventarios"]],
                    ["Itens de inventário", preview.contagens["inventario_itens"]],
                    ["Consumos", preview.contagens["consumos_equipamentos"]],
                    ["Regras de consumo", preview.contagens["regras_consumo_equipamentos"]],
                    ["Perfis de custos", preview.contagens["perfis_parametros_custos"]],
                    ["Substituições", preview.contagens["substituicoes_equipamentos"]],
                    ["Biometrias faciais", preview.contagens["biometrias_faciais"]],
                    ["Clientes API facial", preview.contagens["clientes_face_api"]],
                    ["Inteligência", preview.contagens["inteligencia_acoes"]],
                  ].map(([label, quantidade]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between rounded-lg border px-3 py-2"
                    >
                      <span className="text-muted-foreground">{label}</span>
                      <span className="num font-semibold">
                        {num(Number(quantidade ?? 0))}
                      </span>
                    </div>
                  ))}
                </div>

                {preview.problemas.length > 0 && (
                  <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-destructive">
                    {preview.problemas.map((problema) => (
                      <li key={problema}>{problema}</li>
                    ))}
                  </ul>
                )}
              </div>
              {preview.problemas.length > 0 && (
                <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-destructive">
                  {preview.problemas.map((problema) => <li key={problema}>{problema}</li>)}
                </ul>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>Cancelar</Button>
            <Button onClick={() => void confirmarImportacao()} disabled={processando || !!preview?.problemas.length}>Importar projeto</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!backupPreview} onOpenChange={(open) => !open && setBackupPreview(null)}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileJson className="size-5 text-primary" />
              Pré-visualização da restauração
            </DialogTitle>
            <DialogDescription>
              Selecione um backup deste projeto. O sistema só permitirá a restauração se o arquivo pertencer ao projeto ativo e passar pelas verificações de integridade.
            </DialogDescription>
          </DialogHeader>

          {backupPreview && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <InfoBox label="Arquivo" valor={backupPreview.fileName} detalhe={formatarBytes(backupPreview.fileSize)} />
                <InfoBox label="Formato" valor={`v${backupPreview.analise.versao}`} detalhe={backupPreview.analise.compatibilidade} />
                <InfoBox label="Registros" valor={num(backupPreview.analise.registros_totais)} detalhe={`${backupPreview.analise.tabelas_com_dados} tabelas com dados`} />
                <InfoBox label="Estrutura" valor={`${MODULOS.length - backupPreview.analise.tabelas_ausentes.length}/${MODULOS.length} tabelas`} detalhe={backupPreview.analise.tabelas_ausentes.length ? `${backupPreview.analise.tabelas_ausentes.length} ausente(s)` : "estrutura completa"} />
              </div>

              <div className="rounded-2xl border bg-muted/15 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  {backupPreview.analise.erros.length === 0 ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
                  ) : (
                    <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{backupPreview.analise.projeto ? `${backupPreview.analise.projeto.codigo} · ${backupPreview.analise.projeto.nome}` : "Projeto não identificado"}</p>
                    <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                      <p><span className="text-muted-foreground">ID do backup:</span> <span className="font-medium break-all">{backupPreview.analise.projeto?.id ?? "—"}</span></p>
                      <p><span className="text-muted-foreground">Projeto ativo:</span> <span className="font-medium break-all">{backupPreview.analise.projeto_atual_id ?? "nenhum"}</span></p>
                    </div>
                    {backupPreview.analise.projeto_igual ? (
                      <Badge className="mt-3 border-success/30 bg-success/10 text-success">Backup pertence ao projeto ativo</Badge>
                    ) : backupPreview.analise.projeto_atual_id ? (
                      <Badge className="mt-3 border-destructive/30 bg-destructive/10 text-destructive">Backup de outro projeto — restauração bloqueada</Badge>
                    ) : (
                      <Badge className="mt-3 border-destructive/30 bg-destructive/10 text-destructive">Nenhum projeto ativo — restauração bloqueada</Badge>
                    )}
                  </div>
                </div>
              </div>

              {restaurando ? (
                <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-4" role="status" aria-live="polite">
                  <div className="flex items-center gap-3">
                    <RefreshCw className="size-4 animate-spin text-primary" />
                    <div>
                      <p className="text-sm font-semibold">Restaurando projeto</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{statusRestauracao}</p>
                    </div>
                  </div>
                </div>
              ) : null}

              {backupPreview.analise.erros.length > 0 ? (
                <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-destructive"><AlertTriangle className="size-4" /> Restauração bloqueada</div>
                  <ul className="mt-2 max-h-44 list-disc space-y-1 overflow-y-auto pl-5 text-xs leading-5 text-destructive">
                    {backupPreview.analise.erros.map((erro) => <li key={erro}>{erro}</li>)}
                  </ul>
                </section>
              ) : null}

              {backupPreview.analise.avisos.length > 0 ? (
                <section className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-warning"><AlertTriangle className="size-4" /> Verificações adicionais</div>
                  <ul className="mt-2 max-h-36 list-disc space-y-1 overflow-y-auto pl-5 text-xs leading-5">
                    {backupPreview.analise.avisos.map((aviso) => <li key={aviso}>{aviso}</li>)}
                  </ul>
                </section>
              ) : null}

              <div className="rounded-2xl border-2 border-primary/30 bg-primary/[0.045] p-4 shadow-sm sm:p-5">
                <div className="flex items-start gap-3">
                  <input
                    id="aceitar-backup"
                    type="checkbox"
                    checked={backupAceite}
                    onChange={(event) => setBackupAceite(event.target.checked)}
                    disabled={!backupPreview.analise.valido || !backupPreview.analise.projeto_igual || restaurando}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <label htmlFor="aceitar-backup" className="cursor-pointer text-sm leading-5">
                    <span className="font-semibold text-foreground">Confirmo a restauração deste projeto.</span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      Confirmo que este arquivo pertence ao projeto ativo e autorizo substituir os dados atuais desse projeto pelo estado salvo no backup. Outros projetos não serão alterados.
                    </span>
                  </label>
                </div>
              </div>


            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => { setBackupPreview(null); setBackupAceite(false); setStatusRestauracao("Revalidando integridade e relacionamentos…"); }} disabled={restaurando}>Cancelar</Button>
            <Button onClick={() => void confirmarRestauracao()} disabled={!podeRestaurar}>
              {restaurando ? <RefreshCw className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
              Restaurar projeto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoBox({ label, valor, detalhe }: { label: string; valor: string; detalhe: string }) {
  return (
    <div className="rounded-xl border bg-muted/10 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold">{valor}</p>
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{detalhe}</p>
    </div>
  );
}
