import { configuracoesRepo } from "@/services/configuracoes-repo";
import type { ConfiguracaoFaceApiCliente } from "@/types/configuracao";

const ADMIN_STORAGE_PREFIX = "almoxarifado.face-api.admin.v1";
const LEGACY_STORAGE_KEY = "almoxarifado.face-api.config.v1";
const DEFAULT_API_URL = "http://127.0.0.1:8767";
const MAX_IMAGE_EDGE = 1920;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type FaceApiConfig = {
  projetoId?: string | undefined;
  apiUrl: string;
  apiKey: string;
  clientId: string;
  adminKey: string;
  authorizedSubjectIds: string[];
  clients: FaceApiClientCredential[];
};

export const FACE_API_SCOPES = [
  "capture:validate",
  "face:compare",
  "template:read",
  "template:verify",
  "template:enroll",
  "template:delete",
] as const;

export type FaceApiScope = (typeof FACE_API_SCOPES)[number];

export type FaceApiClient = {
  clientId: string;
  displayName: string;
  scopes: string[];
  revoked: boolean;
  createdAt?: string | undefined;
};

export type FaceApiClientCredential = FaceApiClient & { apiKey: string };

export type FaceEnrollmentResult = {
  subjectId: string;
  enrolledImages: number;
  apiUrl: string;
};

export type FaceImagePreparation = {
  file: File;
  info: {
    originalName: string;
    originalDimensions: string;
    preparedDimensions: string;
    originalSizeBytes: number;
    preparedSizeBytes: number;
    changed: boolean;
  };
};

export type FaceVerificationResult = {
  subjectId: string;
  apiUrl: string;
  httpStatus: number;
  captureValid: boolean;
  verificationReceived: boolean;
  meanReferenceSimilarity: number | null;
  medianReferenceSimilarity: number | null;
  centroidCosineSimilarity: number | null;
};

function normalizarUrl(valor: string): string {
  const url = valor.trim().replace(/\/+$/, "");
  if (!url) throw new Error("Informe a URL base da API facial.");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("A URL da API facial não é válida.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("A URL da API facial deve começar com http:// ou https://.");
  }

  return url;
}

function configuracaoVazia(projetoId?: string): FaceApiConfig {
  return { projetoId, apiUrl: DEFAULT_API_URL, apiKey: "", clientId: "", adminKey: "", authorizedSubjectIds: [], clients: [] };
}

function chaveAdmin(projetoId: string): string {
  return `${ADMIN_STORAGE_PREFIX}.${projetoId}`;
}

export async function obterConfiguracaoFaceApi(projetoId?: string): Promise<FaceApiConfig> {
  if (!projetoId) return configuracaoVazia();
  const existente = await configuracoesRepo.obter(projetoId);
  const face = existente.face_api;
  const clientesConfigurados = (face.clientes ?? []).map((cliente) => ({
    clientId: cliente.client_id,
    displayName: cliente.display_name,
    apiKey: cliente.api_key,
    scopes: cliente.scopes,
    revoked: cliente.revoked,
    createdAt: cliente.created_at,
  }));
  const ativo =
    clientesConfigurados.find((cliente) => cliente.clientId === face.client_id_ativo) ??
    clientesConfigurados.find((cliente) => !cliente.revoked);
  let adminKey = "";
  let legado: Partial<FaceApiConfig> = {};
  if (typeof window !== "undefined") {
    adminKey = window.localStorage.getItem(chaveAdmin(projetoId)) ?? "";
    if (!adminKey) {
      try {
        legado = JSON.parse(window.localStorage.getItem(LEGACY_STORAGE_KEY) ?? "{}") as Partial<FaceApiConfig>;
        adminKey = String(legado.adminKey ?? "").trim();
      } catch {
        legado = {};
      }
    }
  }
  const clientesFinais = clientesConfigurados.length
    ? clientesConfigurados
    : legado.clientId && legado.apiKey
      ? [{ clientId: legado.clientId, displayName: "Cliente facial migrado", apiKey: legado.apiKey, scopes: [], revoked: false }]
      : [];
  const clienteFinal = clientesFinais.find((cliente) => cliente.clientId === face.client_id_ativo) ?? clientesFinais.find((cliente) => !cliente.revoked);
  return {
    projetoId,
    apiUrl: normalizarUrl(face.api_url || DEFAULT_API_URL),
    apiKey: clienteFinal?.apiKey ?? ativo?.apiKey ?? "",
    clientId: clienteFinal?.clientId ?? ativo?.clientId ?? String(legado.clientId ?? ""),
    adminKey,
    authorizedSubjectIds: normalizarSubjects(face.subject_ids_autorizados),
    clients: clientesFinais,
  };
}

function normalizarSubjects(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.map((item) => String(item).trim()).filter(Boolean))];
}

export async function salvarConfiguracaoFaceApi(projetoId: string, configuracao: FaceApiConfig): Promise<FaceApiConfig> {
  const clientesConfigurados = configuracao.clients ?? [];
  const ativo = clientesConfigurados.find((cliente) => cliente.clientId === configuracao.clientId);
  const normalizada = {
    apiUrl: normalizarUrl(configuracao.apiUrl),
    apiKey: configuracao.apiKey.trim(),
    clientId: configuracao.clientId.trim(),
    adminKey: configuracao.adminKey.trim(),
    authorizedSubjectIds: normalizarSubjects(configuracao.authorizedSubjectIds),
    clients: clientesConfigurados,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(chaveAdmin(projetoId), normalizada.adminKey);
  }
  await configuracoesRepo.salvar(projetoId, {
    face_api: {
      api_url: normalizada.apiUrl,
      client_id_ativo: ativo?.clientId ?? normalizada.clientId,
      clientes: clientesConfigurados.map((cliente) => ({
        client_id: cliente.clientId,
        display_name: cliente.displayName,
        api_key: cliente.apiKey,
        scopes: cliente.scopes,
        revoked: cliente.revoked,
        created_at: cliente.createdAt,
      })),
      subject_ids_autorizados: normalizada.authorizedSubjectIds,
    },
  });
  return { ...normalizada, projetoId, clients: clientesConfigurados };
}

function headers(apiKey: string): HeadersInit {
  return apiKey ? { "X-API-Key": apiKey } : {};
}

async function exigirConfiguracaoAdministrativa(projetoId: string): Promise<FaceApiConfig> {
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  if (!configuracao.adminKey) throw new Error("Informe a X-Admin-Key nas configurações da API facial.");
  return configuracao;
}

async function requestAdminJson(
  projetoId: string,
  path: string,
  options: RequestInit = {},
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const configuracao = await exigirConfiguracaoAdministrativa(projetoId);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${configuracao.apiUrl}${path}`, {
      ...options,
      headers: {
        "X-Admin-Key": configuracao.adminKey,
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(options.headers ?? {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });
    return { response, body: await jsonResponse(response) };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("A API facial não respondeu dentro do prazo configurado.");
    }
    throw new Error("Não foi possível acessar a administração da API facial. Verifique URL e CORS.");
  } finally {
    window.clearTimeout(timer);
  }
}

function mensagemCrudClient(status: number): string {
  if (status === 401) return "A X-Admin-Key é inválida ou não foi informada.";
  if (status === 403) return "A X-Admin-Key não possui permissão administrativa.";
  if (status === 404) return "Cliente facial não encontrado.";
  if (status === 409) return "Já existe um cliente com essa identificação.";
  if (status === 422) return "Os dados do cliente ou os escopos são inválidos.";
  return `A API facial respondeu com HTTP ${status}.`;
}

function clienteDaApi(valor: unknown): FaceApiClient | null {
  if (!valor || typeof valor !== "object") return null;
  const item = valor as Record<string, unknown>;
  const clientId = String(item["client_id"] ?? item["clientId"] ?? item["id"] ?? "").trim();
  if (!clientId) return null;
  return {
    clientId,
    displayName: String(item["display_name"] ?? item["displayName"] ?? "Cliente sem nome"),
    scopes: Array.isArray(item["scopes"]) ? item["scopes"].map(String) : [],
    revoked: item["revoked"] === true || item["active"] === false || Boolean(item["revoked_at"]),
    createdAt: typeof item["created_at"] === "string" ? item["created_at"] : undefined,
  };
}

export async function listarClientesFaceApi(projetoId: string): Promise<FaceApiClient[]> {
  const { response, body } = await requestAdminJson(projetoId, "/v1/experimental/clients");
  if (!response.ok) throw new Error(mensagemCrudClient(response.status));
  const itens = Array.isArray(body["clients"]) ? body["clients"] : Array.isArray(body) ? body : [];
  return itens.map(clienteDaApi).filter((item): item is FaceApiClient => Boolean(item));
}

export async function criarClienteFaceApi(
  projetoId: string,
  displayName: string,
  scopes: string[],
): Promise<FaceApiClientCredential> {
  const nome = displayName.trim();
  if (!nome) throw new Error("Informe um nome para o cliente facial.");
  const escopos = [...new Set(scopes.map((scope) => scope.trim()).filter(Boolean))];
  if (!escopos.length) throw new Error("Selecione pelo menos um escopo para o cliente.");
  const { response, body } = await requestAdminJson(projetoId, "/v1/experimental/clients", {
    method: "POST",
    body: JSON.stringify({ display_name: nome, scopes: escopos }),
  });
  if (!response.ok) throw new Error(mensagemCrudClient(response.status));
  const cliente = clienteDaApi(body);
  const apiKey = String(body["api_key"] ?? body["apiKey"] ?? "").trim();
  if (!cliente || !apiKey) throw new Error("A API criou o cliente, mas não retornou a chave de cliente.");
  return { ...cliente, apiKey };
}

export async function atualizarEscoposClienteFaceApi(projetoId: string, clientId: string, scopes: string[]): Promise<void> {
  const id = clientId.trim();
  const escopos = [...new Set(scopes.map((scope) => scope.trim()).filter(Boolean))];
  if (!id || !escopos.length) throw new Error("Informe o cliente e pelo menos um escopo.");
  const { response } = await requestAdminJson(projetoId, `/v1/experimental/clients/${encodeURIComponent(id)}/scopes`, {
    method: "PUT",
    body: JSON.stringify({ scopes: escopos }),
  });
  if (!response.ok) throw new Error(mensagemCrudClient(response.status));
}

export async function rotacionarClienteFaceApi(projetoId: string, clientId: string): Promise<string> {
  const id = clientId.trim();
  if (!id) throw new Error("Selecione um cliente.");
  const { response, body } = await requestAdminJson(projetoId, `/v1/experimental/clients/${encodeURIComponent(id)}/rotate`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!response.ok) throw new Error(mensagemCrudClient(response.status));
  const apiKey = String(body["api_key"] ?? body["apiKey"] ?? "").trim();
  if (!apiKey) throw new Error("A API não retornou a nova chave de cliente.");
  return apiKey;
}

export async function revogarClienteFaceApi(projetoId: string, clientId: string): Promise<void> {
  const id = clientId.trim();
  if (!id) throw new Error("Selecione um cliente.");
  const { response } = await requestAdminJson(projetoId, `/v1/experimental/clients/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error(mensagemCrudClient(response.status));
}

function mensagemAdministrativa(status: number): string {
  if (status === 401) return "A X-Admin-Key é inválida ou não foi informada.";
  if (status === 403) return "A X-Admin-Key não pode administrar este cliente.";
  if (status === 404) return "O client_id não foi encontrado na API facial.";
  if (status === 422) return "A lista de subject_id enviada para autorização é inválida.";
  return `A API facial respondeu com HTTP ${status} durante a autorização.`;
}

export async function autorizarSubjectsFaceApi(projetoId: string, subjects: string[]): Promise<void> {
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  if (!configuracao.clientId || !configuracao.adminKey) {
    throw new Error("Configure o client_id e a X-Admin-Key para autorizar este funcionário.");
  }
  const subjectIds = normalizarSubjects(subjects);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(
      `${configuracao.apiUrl}/v1/experimental/clients/${encodeURIComponent(configuracao.clientId)}/subjects`,
      {
        method: "PUT",
        headers: {
          "X-Admin-Key": configuracao.adminKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ subject_ids: subjectIds }),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(mensagemAdministrativa(response.status));
    await salvarConfiguracaoFaceApi(projetoId, { ...configuracao, authorizedSubjectIds: subjectIds });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("A API facial não respondeu durante a autorização do funcionário.");
    }
    if (error instanceof Error && error.message.startsWith("A API facial")) throw error;
    throw new Error("Não foi possível autorizar o funcionário. Verifique a URL, a rede e o CORS.");
  } finally {
    window.clearTimeout(timer);
  }
}

export async function autorizarSubjectFaceApi(projetoId: string, subjectId: string): Promise<void> {
  const id = subjectId.trim();
  if (!id) throw new Error("O funcionário não possui um subject_id válido.");
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  let autorizados = configuracao.authorizedSubjectIds;
  try {
    const { response, body } = await requestAdminJson(
      projetoId,
      `/v1/experimental/clients/${encodeURIComponent(configuracao.clientId)}/subjects`,
    );
    if (response.ok) {
      const itens = Array.isArray(body) ? body : Array.isArray(body["subject_ids"]) ? body["subject_ids"] : [];
      autorizados = normalizarSubjects(itens);
    }
  } catch {
    // A lista local continua sendo um fallback para APIs antigas sem GET de subjects.
  }
  await autorizarSubjectsFaceApi(projetoId, [...autorizados, id]);
}

export async function sincronizarFuncionarioComClienteFaceApi(
  projetoId: string,
  funcionarioId: string,
): Promise<void> {
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  if (!configuracao.clientId || !configuracao.adminKey) return;
  await autorizarSubjectsFaceApi(projetoId, [
    ...configuracao.authorizedSubjectIds,
    funcionarioId,
  ]);
}

async function jsonResponse(response: Response): Promise<Record<string, unknown>> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return {};
  const body = await response.json();
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

async function requestJson(
  projetoId: string,
  path: string,
  options: RequestInit = {},
  prazoMs = 12_000,
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), prazoMs);

  try {
    const response = await fetch(`${configuracao.apiUrl}${path}`, {
      ...options,
      headers: { ...headers(configuracao.apiKey), ...(options.headers ?? {}) },
      cache: "no-store",
      signal: controller.signal,
    });
    return { response, body: await jsonResponse(response) };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("A API facial não respondeu dentro do prazo configurado.");
    }
    throw new Error(
      "Não foi possível conectar à API facial. Verifique a URL, a rede e a configuração de CORS.",
    );
  } finally {
    window.clearTimeout(timer);
  }
}

function mensagemHttp(status: number): string {
  if (status === 401) {
    return "A chave da API facial é inválida ou não foi informada.";
  }
  if (status === 403) {
    return "A API facial recusou o acesso. Confira o escopo necessário e autorize o subject_id deste funcionário para o client_id.";
  }
  if (status === 404) return "O cadastro facial do funcionário não foi encontrado.";
  if (status === 413) return "A imagem excede o limite permitido pela API facial.";
  if (status === 422)
    return "A captura não pôde ser processada. Use uma imagem com apenas um rosto visível.";
  if (status === 503) return "A API facial está temporariamente indisponível.";
  return `A API facial respondeu com HTTP ${status}.`;
}

function numeroOuNulo(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

export async function testarConexaoFaceApi(projetoId: string): Promise<Record<string, unknown>> {
  const { response, body } = await requestJson(projetoId, "/health", {}, 5_000);
  if (!response.ok) throw new Error(mensagemHttp(response.status));
  return body;
}

async function abrirImagem(
  file: File,
): Promise<{ image: HTMLImageElement; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    if (typeof image.decode === "function") await image.decode();
    else {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("O navegador não conseguiu abrir a imagem."));
      });
    }
    return { image, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    throw new Error("Não foi possível abrir a imagem. Tente uma foto JPEG ou PNG menor.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("O navegador não conseguiu preparar a imagem.")),
      "image/jpeg",
      quality,
    );
  });
}

export async function prepararImagemFacial(file: File | undefined): Promise<FaceImagePreparation> {
  if (!file) throw new Error("Capture uma imagem antes de continuar.");
  if (!file.type.startsWith("image/")) throw new Error("Selecione uma imagem JPEG ou PNG.");

  const { image, width, height } = await abrirImagem(file);
  const escala = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  const precisaReduzir = escala < 1;
  const precisaComprimir = file.size > MAX_IMAGE_BYTES;
  const precisaConverter = !["image/jpeg", "image/png"].includes(file.type);

  if (!precisaReduzir && !precisaComprimir && !precisaConverter) {
    return {
      file,
      info: {
        originalName: file.name,
        originalDimensions: `${width}x${height}`,
        preparedDimensions: `${width}x${height}`,
        originalSizeBytes: file.size,
        preparedSizeBytes: file.size,
        changed: false,
      },
    };
  }

  const targetWidth = Math.max(1, Math.round(width * escala));
  const targetHeight = Math.max(1, Math.round(height * escala));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Este navegador não oferece suporte ao preparo da imagem.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, targetWidth, targetHeight);
  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  let blob = await canvasBlob(canvas, 0.9);
  if (blob.size > MAX_IMAGE_BYTES) blob = await canvasBlob(canvas, 0.8);
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error("A imagem ainda excede 10 MiB após a redução. Escolha uma foto menor.");
  }

  const nome = file.name.replace(/\.[^.]+$/, "") || "captura";
  const preparado = new File([blob], `${nome}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
  return {
    file: preparado,
    info: {
      originalName: file.name,
      originalDimensions: `${width}x${height}`,
      preparedDimensions: `${targetWidth}x${targetHeight}`,
      originalSizeBytes: file.size,
      preparedSizeBytes: blob.size,
      changed: true,
    },
  };
}

export async function verificarCapturaFacial(projetoId: string, file: File): Promise<Record<string, unknown>> {
  const data = new FormData();
  data.append("image", file);
  const { response, body } = await requestJson(projetoId, "/v1/experimental/validate-image", {
    method: "POST",
    body: data,
  });
  if (!response.ok) throw new Error(mensagemHttp(response.status));
  if (body["image_usable"] !== true || body["face_count"] !== 1) {
    throw new Error("A captura precisa conter exatamente um rosto utilizável.");
  }
  return body;
}

/**
 * Cadastra as referências faciais de um funcionário.
 *
 * O cadastro usa a URL e a chave de cliente configuradas no próprio PWA,
 * exatamente como a validação da captura e a verificação facial. A chave
 * administrativa da API nunca participa deste fluxo.
 */
export async function cadastrarBiometriaFacial(
  projetoId: string,
  subjectId: string,
  files: File[],
): Promise<FaceEnrollmentResult> {
  if (!subjectId.trim()) throw new Error("O funcionário não possui um identificador válido.");
  if (files.length < 2) throw new Error("Cadastre pelo menos 2 imagens do funcionário.");
  if (files.length > 5) throw new Error("Cadastre no máximo 5 imagens por funcionário.");

  const preparadas: File[] = [];
  for (const file of files) {
    preparadas.push((await prepararImagemFacial(file)).file);
  }

  const data = new FormData();
  data.append("subject_id", subjectId);
  preparadas.forEach((file) => data.append("reference_images", file));
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  const { response, body } = await requestJson(
    projetoId,
    `/v1/experimental/subjects/${encodeURIComponent(subjectId)}/enroll`,
    { method: "POST", body: data },
  );
  if (!response.ok) throw new Error(mensagemHttp(response.status));

  return {
    subjectId,
    enrolledImages:
      typeof body["enrolled_images"] === "number" ? body["enrolled_images"] : preparadas.length,
    apiUrl: configuracao.apiUrl,
  };
}

export async function verificarFuncionarioPorFace(
  projetoId: string,
  subjectId: string,
  file: File,
): Promise<FaceVerificationResult> {
  const captura = await verificarCapturaFacial(projetoId, file);
  const data = new FormData();
  data.append("probe_image", file);
  const configuracao = await obterConfiguracaoFaceApi(projetoId);
  const { response, body } = await requestJson(
    projetoId,
    `/v1/experimental/subjects/${encodeURIComponent(subjectId)}/verify`,
    { method: "POST", body: data },
  );
  if (!response.ok) throw new Error(mensagemHttp(response.status));

  return {
    subjectId,
    apiUrl: configuracao.apiUrl,
    httpStatus: response.status,
    captureValid: captura["image_usable"] === true && captura["face_count"] === 1,
    verificationReceived:
      typeof body["centroid_cosine_similarity"] === "number" ||
      typeof body["mean_reference_similarity"] === "number",
    meanReferenceSimilarity: numeroOuNulo(body["mean_reference_similarity"]),
    medianReferenceSimilarity: numeroOuNulo(body["median_reference_similarity"]),
    centroidCosineSimilarity: numeroOuNulo(body["centroid_cosine_similarity"]),
  };
}
