import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, Plus, RefreshCw, RotateCcw, Trash2, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { useProjetoAtivoId } from "@/hooks/useAppData";
import type { ConfiguracaoFaceApi } from "@/types/configuracao";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  obterConfiguracaoFaceApi,
  salvarConfiguracaoFaceApi,
  testarConexaoFaceApi,
  atualizarEscoposClienteFaceApi,
  criarClienteFaceApi,
  FACE_API_SCOPES,
  listarClientesFaceApi,
  revogarClienteFaceApi,
  rotacionarClienteFaceApi,
  type FaceApiClient,
} from "@/lib/face-api-client";

export function FaceApiSettings({
  onFaceApiChange,
}: {
  onFaceApiChange?: (configuracao: ConfiguracaoFaceApi) => void;
}) {
  const [projetoId] = useProjetoAtivoId();
  const [apiUrl, setApiUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [adminKey, setAdminKey] = useState("");
  const [authorizedSubjectIds, setAuthorizedSubjectIds] = useState("");
  const [testando, setTestando] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [clientes, setClientes] = useState<FaceApiClient[]>([]);
  const [credenciais, setCredenciais] = useState<Array<FaceApiClient & { apiKey: string }>>([]);
  const [carregandoClientes, setCarregandoClientes] = useState(false);
  const [nomeNovoCliente, setNomeNovoCliente] = useState("");
  const [escoposNovoCliente, setEscoposNovoCliente] = useState<string[]>([
    "capture:validate",
    "template:read",
    "template:verify",
    "template:enroll",
  ]);
  const [clienteEditando, setClienteEditando] = useState<string | null>(null);
  const [escoposEditando, setEscoposEditando] = useState<string[]>([]);
  const [chaveGerada, setChaveGerada] = useState<string | null>(null);

  useEffect(() => {
    if (!projetoId) return;
    void obterConfiguracaoFaceApi(projetoId).then((configuracao) => {
    setApiUrl(configuracao.apiUrl);
    setApiKey(configuracao.apiKey);
    setClientId(configuracao.clientId);
    setAdminKey(configuracao.adminKey);
    setAuthorizedSubjectIds(configuracao.authorizedSubjectIds.join("\n"));
      setCredenciais(configuracao.clients);
      setClientes(configuracao.clients);
    });
  }, [projetoId]);

  function configuracaoAtual(overrides: {
    apiUrl?: string;
    apiKey?: string;
    clientId?: string;
    adminKey?: string;
    authorizedSubjectIds?: string[];
    credenciais?: Array<FaceApiClient & { apiKey: string }>;
  } = {}) {
    const urlAtual = overrides.apiUrl ?? apiUrl;
    const chaveAtual = overrides.apiKey ?? apiKey;
    const clientAtual = overrides.clientId ?? clientId;
    const credenciaisAtuais = overrides.credenciais ?? credenciais;
    const clientesComChave = credenciaisAtuais.map((cliente) =>
      cliente.clientId === clientAtual ? { ...cliente, apiKey: chaveAtual } : cliente,
    );
    const autorizados =
      overrides.authorizedSubjectIds ??
      authorizedSubjectIds
        .split(/\r?\n|,/)
        .map((item) => item.trim())
        .filter(Boolean);

    return {
      projetoId: projetoId ?? "",
      apiUrl: urlAtual,
      apiKey: chaveAtual,
      clientId: clientAtual,
      adminKey: overrides.adminKey ?? adminKey,
      clients: clientesComChave,
      authorizedSubjectIds: autorizados,
    };
  }

  function informarAlteracao(overrides: Parameters<typeof configuracaoAtual>[0] = {}) {
    const atual = configuracaoAtual(overrides);
    onFaceApiChange?.({
      api_url: atual.apiUrl,
      client_id_ativo: atual.clientId,
      clientes: atual.clients.map((cliente) => ({
        client_id: cliente.clientId,
        display_name: cliente.displayName,
        api_key: cliente.apiKey,
        scopes: cliente.scopes,
        revoked: cliente.revoked,
        created_at: cliente.createdAt,
      })),
      subject_ids_autorizados: atual.authorizedSubjectIds,
    });
  }

  async function salvar() {
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de salvar.");
      await salvarConfiguracaoFaceApi(projetoId, configuracaoAtual());
      setStatus("Configuração salva no projeto. A chave administrativa permanece local.");
      toast.success("Configuração da API facial salva no projeto.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível salvar a configuração.",
      );
    }
  }

  async function testar() {
    setTestando(true);
    setStatus("Consultando /health…");
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de testar.");
      await salvarConfiguracaoFaceApi(projetoId, configuracaoAtual());
      const resposta = await testarConexaoFaceApi(projetoId);
      setStatus(
        `API disponível${typeof resposta["service"] === "string" ? `: ${resposta["service"]}` : "."}`,
      );
      toast.success("Conexão com a API facial estabelecida.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Não foi possível conectar à API facial.");
      toast.error("Falha ao testar a API facial.");
    } finally {
      setTestando(false);
    }
  }

  async function carregarClientes() {
    setCarregandoClientes(true);
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de listar clientes.");
      await salvarConfiguracaoFaceApi(projetoId, configuracaoAtual());
      const apiClientes = await listarClientesFaceApi(projetoId);
      const atualizadas = apiClientes.map((cliente) => ({
        ...cliente,
        apiKey: credenciais.find((item) => item.clientId === cliente.clientId)?.apiKey ?? "",
      }));
      setClientes(apiClientes);
      setCredenciais(atualizadas);
      const selecionado = atualizadas.find((item) => item.clientId === clientId);
      if (selecionado) setApiKey(selecionado.apiKey);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível listar os clientes.");
    } finally {
      setCarregandoClientes(false);
    }
  }

  async function criarCliente() {
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de criar o cliente.");
      await salvarConfiguracaoFaceApi(projetoId, configuracaoAtual());
      const cliente = await criarClienteFaceApi(projetoId, nomeNovoCliente, escoposNovoCliente);
      setClientId(cliente.clientId);
      setApiKey(cliente.apiKey);
      const novasCredenciais = [...credenciais, cliente];
      setCredenciais(novasCredenciais);
      setClientes((atuais) => [...atuais, cliente]);
      await salvarConfiguracaoFaceApi(projetoId, { ...configuracaoAtual(), clientId: cliente.clientId, apiKey: cliente.apiKey, clients: novasCredenciais });
      setNomeNovoCliente("");
      setChaveGerada(cliente.apiKey);
      setAuthorizedSubjectIds("");
      toast.success("Cliente criado. Guarde a chave exibida agora; os funcionários serão autorizados no enroll.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o cliente.");
    }
  }

  async function salvarEscoposCliente(clientId: string) {
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de atualizar o cliente.");
      await atualizarEscoposClienteFaceApi(projetoId, clientId, escoposEditando);
      setClienteEditando(null);
      toast.success("Escopos do cliente atualizados.");
      await carregarClientes();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar os escopos.");
    }
  }

  async function rotacionarCliente(clientId: string) {
    if (!window.confirm("Rotacionar a chave? A chave anterior será invalidada imediatamente.")) return;
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de rotacionar o cliente.");
      const novaChave = await rotacionarClienteFaceApi(projetoId, clientId);
      setChaveGerada(novaChave);
      if (clientId === (await obterConfiguracaoFaceApi(projetoId)).clientId) {
        setApiKey(novaChave);
      }
      const novasCredenciais = credenciais.map((item) => item.clientId === clientId ? { ...item, apiKey: novaChave } : item);
      setCredenciais(novasCredenciais);
      await salvarConfiguracaoFaceApi(projetoId, { ...configuracaoAtual(), clients: novasCredenciais, apiKey: clientId === clientId ? novaChave : apiKey });
      toast.success("Chave rotacionada. Guarde a nova chave agora.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível rotacionar a chave.");
    }
  }

  async function revogarCliente(clientId: string) {
    if (!window.confirm("Revogar este cliente? As integrações que usam a chave deixarão de funcionar.")) return;
    try {
      if (!projetoId) throw new Error("Selecione um projeto antes de revogar o cliente.");
      await revogarClienteFaceApi(projetoId, clientId);
      setClientes((atuais) => atuais.map((item) => item.clientId === clientId ? { ...item, revoked: true } : item));
      const novasCredenciais = credenciais.map((item) => item.clientId === clientId ? { ...item, revoked: true } : item);
      const proximo = novasCredenciais.find((item) => !item.revoked);
      setCredenciais(novasCredenciais);
      if (proximo) { setClientId(proximo.clientId); setApiKey(proximo.apiKey); }
      await salvarConfiguracaoFaceApi(projetoId, { ...configuracaoAtual(), clients: novasCredenciais, clientId: proximo?.clientId ?? "", apiKey: proximo?.apiKey ?? "" });
      toast.success("Cliente revogado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível revogar o cliente.");
    }
  }

  function alternarEscopo(setter: (value: string[]) => void, atuais: string[], escopo: string) {
    setter(atuais.includes(escopo) ? atuais.filter((item) => item !== escopo) : [...atuais, escopo]);
  }

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
      <div className="flex items-start gap-3">
        {status?.startsWith("API disponível") ? (
          <CheckCircle2 className="mt-0.5 size-5 text-emerald-600" aria-hidden="true" />
        ) : (
          <Wifi className="mt-0.5 size-5 text-primary" aria-hidden="true" />
        )}
        <div>
          <p className="font-medium">Conexão com a Face Verification API</p>
          <p className="text-xs leading-5 text-muted-foreground">
            A URL, os clients e as chaves de cliente pertencem ao projeto e acompanham o snapshot.
            A X-Admin-Key permanece somente neste navegador.
          </p>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="face-api-url">URL base da API</Label>
          <Input
            id="face-api-url"
            type="url"
            value={apiUrl}
            onChange={(event) => {
              const valor = event.target.value;
              setApiUrl(valor);
              informarAlteracao({ apiUrl: valor });
            }}
            placeholder="http://127.0.0.1:8767"
            autoComplete="url"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="face-client-select">Client ativo para este projeto</Label>
          <select
            id="face-client-select"
            value={clientId}
            onChange={(event) => {
              const cliente = credenciais.find((item) => item.clientId === event.target.value);
              const novoClientId = event.target.value;
              const novaApiKey = cliente?.apiKey ?? "";
              setClientId(novoClientId);
              setApiKey(novaApiKey);
              informarAlteracao({ clientId: novoClientId, apiKey: novaApiKey });
            }}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Selecione um client salvo no projeto</option>
            {credenciais.map((cliente) => (
              <option key={cliente.clientId} value={cliente.clientId} disabled={cliente.revoked}>
                {cliente.displayName} — {cliente.clientId}{cliente.revoked ? " (revogado)" : cliente.apiKey ? "" : " (chave não salva)"}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="face-api-key">Chave da API</Label>
          <Input
            id="face-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => {
              const valor = event.target.value;
              setApiKey(valor);
              informarAlteracao({ apiKey: valor });
            }}
            placeholder="X-API-Key"
            autoComplete="off"
          />
        </div>
      </div>
      <div className="rounded-md border border-amber-300/70 bg-amber-50/70 p-3 text-xs leading-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <p className="font-semibold">Autorização individual no cadastro facial</p>
        <p className="mt-1">
          O funcionário só será autorizado no client ativo quando o operador confirmar o cadastro
          facial. Criar ou selecionar um client não autoriza todos os funcionários do projeto.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="face-client-id">Client ID</Label>
          <Input
            id="face-client-id"
            value={clientId}
            onChange={(event) => {
              const valor = event.target.value;
              setClientId(valor);
              informarAlteracao({ clientId: valor });
            }}
            placeholder="ID retornado ao criar o cliente"
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="face-admin-key">X-Admin-Key</Label>
          <Input
            id="face-admin-key"
            type="password"
            value={adminKey}
            onChange={(event) => setAdminKey(event.target.value)}
            placeholder="Chave administrativa da API"
            autoComplete="off"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Subjects autorizados neste navegador: {authorizedSubjectIds.split("\n").filter(Boolean).length}.
        A lista é atualizada automaticamente após cada cadastro facial aprovado.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={salvar} disabled={testando}>
          Salvar neste navegador
        </Button>
        <Button type="button" onClick={() => void testar()} disabled={testando}>
          {testando ? (
            <WifiOff className="mr-2 size-4 animate-pulse" />
          ) : (
            <Wifi className="mr-2 size-4" />
          )}
          {testando ? "Testando…" : "Testar conexão"}
        </Button>
      </div>
      {status && (
        <p className="text-xs leading-5 text-muted-foreground" aria-live="polite">
          {status}
        </p>
      )}
      <div className="space-y-4 rounded-md border bg-background p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 font-medium"><KeyRound className="size-4" /> Clientes da API facial</p>
            <p className="text-xs leading-5 text-muted-foreground">Crie e administre clientes usando a X-Admin-Key. A chave aparece somente na criação ou rotação.</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void carregarClientes()} disabled={carregandoClientes}>
            <RefreshCw className={carregandoClientes ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} />
            {carregandoClientes ? "Carregando…" : "Listar clientes"}
          </Button>
        </div>
        <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
          <Input value={nomeNovoCliente} onChange={(event) => setNomeNovoCliente(event.target.value)} placeholder="Nome do novo cliente, ex.: PWA Almoxarifado" />
          <Button type="button" onClick={() => void criarCliente()} disabled={!nomeNovoCliente.trim()}><Plus className="mr-2 size-4" />Criar cliente</Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
          {FACE_API_SCOPES.map((escopo) => <label key={escopo} className="flex items-center gap-2"><input type="checkbox" checked={escoposNovoCliente.includes(escopo)} onChange={() => alternarEscopo(setEscoposNovoCliente, escoposNovoCliente, escopo)} />{escopo}</label>)}
        </div>
        {chaveGerada && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950 dark:bg-emerald-950/20 dark:text-emerald-100"><p className="font-semibold">Chave exibida uma única vez</p><code className="mt-1 block break-all select-all">{chaveGerada}</code></div>}
        <div className="space-y-3">
          {clientes.map((cliente) => <div key={cliente.clientId} className="rounded-md border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{cliente.displayName}</p><p className="text-xs text-muted-foreground">{cliente.clientId} · {cliente.revoked ? "Revogado" : "Ativo"}</p></div><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => void rotacionarCliente(cliente.clientId)} disabled={cliente.revoked}><RotateCcw className="mr-1 size-3.5" />Rotacionar</Button><Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => void revogarCliente(cliente.clientId)} disabled={cliente.revoked}><Trash2 className="mr-1 size-3.5" />Revogar</Button></div></div>
            {clienteEditando === cliente.clientId ? <div className="mt-3 space-y-2"><div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">{FACE_API_SCOPES.map((escopo) => <label key={escopo} className="flex items-center gap-2"><input type="checkbox" checked={escoposEditando.includes(escopo)} onChange={() => alternarEscopo(setEscoposEditando, escoposEditando, escopo)} />{escopo}</label>)}</div><div className="flex gap-2"><Button type="button" size="sm" onClick={() => void salvarEscoposCliente(cliente.clientId)}>Salvar escopos</Button><Button type="button" size="sm" variant="ghost" onClick={() => setClienteEditando(null)}>Cancelar</Button></div></div> : <button type="button" className="mt-2 text-left text-xs text-muted-foreground underline" onClick={() => { setClienteEditando(cliente.clientId); setEscoposEditando(cliente.scopes); }}>Editar escopos: {cliente.scopes.join(", ") || "nenhum"}</button>}
          </div>)}
          {!clientes.length && <p className="text-xs text-muted-foreground">Nenhum cliente carregado. Informe a X-Admin-Key e clique em “Listar clientes”.</p>}
        </div>
      </div>
    </div>
  );
}
