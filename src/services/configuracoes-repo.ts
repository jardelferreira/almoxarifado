import { getDB } from "@/db/db";
import type {
  Configuracao,
  ConfiguracaoDocumentos,
  ConfiguracaoEstoque,
  ConfiguracaoInventario,
  ConfiguracaoModulos,
  ConfiguracaoSeguranca,
  ConfiguracaoFaceApi,
} from "@/types";
import { criarConfiguracaoPadrao } from "@/types/configuracao";

function obterObjetoConfiguracao<T extends object>(valor: unknown): Partial<T> {
  let normalizado = valor;
  if (typeof normalizado === "string") {
    try {
      normalizado = JSON.parse(normalizado);
    } catch {
      return {};
    }
  }
  return normalizado && typeof normalizado === "object" && !Array.isArray(normalizado)
    ? normalizado as Partial<T>
    : {};
}

const mesclarConfiguracao = (
  existente: Partial<Configuracao>,
  padrao: Configuracao,
): Configuracao => {
  const faceApi = obterObjetoConfiguracao<ConfiguracaoFaceApi>(existente.face_api);
  return {
    ...padrao,
    ...existente,
    modulos: {
      ...padrao.modulos,
      ...obterObjetoConfiguracao<ConfiguracaoModulos>(existente.modulos),
    } as ConfiguracaoModulos,
    documentos: {
      ...padrao.documentos,
      ...obterObjetoConfiguracao<ConfiguracaoDocumentos>(existente.documentos),
    } as ConfiguracaoDocumentos,
    estoque: {
      ...padrao.estoque,
      ...obterObjetoConfiguracao<ConfiguracaoEstoque>(existente.estoque),
    } as ConfiguracaoEstoque,
    inventario: {
      ...padrao.inventario,
      ...obterObjetoConfiguracao<ConfiguracaoInventario>(existente.inventario),
    } as ConfiguracaoInventario,
    seguranca: {
      ...padrao.seguranca,
      ...obterObjetoConfiguracao<ConfiguracaoSeguranca>(existente.seguranca),
    } as ConfiguracaoSeguranca,
    face_api: {
      ...padrao.face_api,
      ...faceApi,
      clientes: Array.isArray(faceApi.clientes) ? faceApi.clientes : padrao.face_api.clientes,
      subject_ids_autorizados: Array.isArray(faceApi.subject_ids_autorizados)
        ? faceApi.subject_ids_autorizados
        : padrao.face_api.subject_ids_autorizados,
    } as ConfiguracaoFaceApi,
  };
};

export const configuracoesRepo = {
  async obter(projetoId: string): Promise<Configuracao> {
    const db = getDB();
    let existente: Configuracao | undefined;
    try {
      existente = await db.configuracoes.where("projeto_id").equals(projetoId).first();
    } catch (error) {
      // Bancos legados podem chegar com a tabela de configurações ausente.
      // A validação de transações é opcional; nesse cenário, usar o padrão
      // desativado permite que as operações locais continuem funcionando até
      // a migração do IndexedDB ser concluída.
      if (!(error instanceof DOMException) && !(error instanceof Error && error.name === "NotFoundError")) {
        throw error;
      }
      return criarConfiguracaoPadrao(projetoId);
    }
    if (existente) {
      return mesclarConfiguracao(
        existente,
        criarConfiguracaoPadrao(projetoId, existente.criado_em),
      );
    }

    return criarConfiguracaoPadrao(projetoId);
  },

  async inicializar(projetoId: string): Promise<Configuracao> {
    const db = getDB();
    const existente = await db.configuracoes.where("projeto_id").equals(projetoId).first();

    if (existente) {
      const normalizada = mesclarConfiguracao(
        existente,
        criarConfiguracaoPadrao(projetoId, existente.criado_em),
      );

      const precisaAtualizar = JSON.stringify(normalizada) !== JSON.stringify(existente);

      if (precisaAtualizar) {
        await db.configuracoes.put(normalizada);
      }

      return normalizada;
    }

    const nova = criarConfiguracaoPadrao(projetoId);
    await db.configuracoes.put(nova);
    return nova;
  },

  async salvar(
    projetoId: string,
    dados: Partial<Omit<Configuracao, "id" | "projeto_id" | "criado_em" | "atualizado_em">>,
  ): Promise<Configuracao> {
    const atual = await this.obter(projetoId);
    const nova: Configuracao = {
      ...atual,
      ...dados,
      id: atual.id,
      projeto_id: projetoId,
      criado_em: atual.criado_em,
      atualizado_em: new Date().toISOString(),
    };

    await getDB().configuracoes.put(nova);
    return nova;
  },
};
