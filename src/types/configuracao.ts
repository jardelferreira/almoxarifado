import { DocumentoTipo } from "./documento";
import type { MetodoValidacaoTransacao } from "./validacao-transacao";
export type ConfiguracaoModulos = {
  materiais: boolean;
  equipamentos: boolean;
  documentos: boolean;
  /** Camada financeira/analítica de equipamentos; desativada por padrão. */
  financeiro_equipamentos: boolean;
  /** Detalhamento opcional das ocorrências de manutenção; o ciclo operacional continua pelas movimentações. */
  manutencao_equipamentos: boolean;
};

export type ConfiguracaoDocumentos = {
  habilitado: boolean;
  exigir_na_entrada: boolean;
  exigir_na_saida: boolean;
  exigir_na_transferencia: boolean;
  exigir_na_devolucao: boolean;
  exigir_no_ajuste: boolean;
  tipos_permitidos: DocumentoTipo[];
  tipo_padrao: DocumentoTipo;
};

export type ConfiguracaoEstoque = {
  permitir_estoque_negativo: boolean;
  permitir_ajustes: boolean;
  exigir_justificativa_ajuste: boolean;
};

export type ConfiguracaoInventario = {
  habilitado: boolean;
  permitir_inventario_parcial: boolean;
  exigir_responsavel: boolean;
  ajustar_automaticamente: boolean;
};

export type ConfiguracaoSeguranca = {
  /** Exige validação dos participantes nas movimentações de equipamentos. */
  exigir_validacao_transacoes_equipamentos: boolean;
  /** Método escolhido para a validação quando novos módulos estiverem disponíveis. */
  metodo_validacao_transacoes_equipamentos: MetodoValidacaoTransacao;
  /** Similaridade mínima exigida pelo fluxo facial. */
  limiar_reconhecimento_facial: number;
};

export type ConfiguracaoFaceApiCliente = {
  client_id: string;
  display_name: string;
  api_key: string;
  scopes: string[];
  revoked: boolean;
  created_at?: string | undefined;
};

/** Configuração operacional compartilhável do provedor facial.
 * A chave administrativa nunca pertence a este objeto. */
export type ConfiguracaoFaceApi = {
  api_url: string;
  client_id_ativo: string;
  clientes: ConfiguracaoFaceApiCliente[];
  subject_ids_autorizados: string[];
};

export interface Configuracao {
  id: string;
  projeto_id: string;
  modulos: ConfiguracaoModulos;
  documentos: ConfiguracaoDocumentos;
  estoque: ConfiguracaoEstoque;
  inventario: ConfiguracaoInventario;
  seguranca: ConfiguracaoSeguranca;
  face_api: ConfiguracaoFaceApi;
  casas_decimais: number;
  criado_em: string;
  atualizado_em: string;
}

export function criarConfiguracaoPadrao(
  projetoId: string,
  criadoEm = new Date().toISOString(),
): Configuracao {
  return {
    id: crypto.randomUUID(),
    projeto_id: projetoId,
    modulos: {
      materiais: true,
      equipamentos: true,
      documentos: false,
      financeiro_equipamentos: false,
      manutencao_equipamentos: false,
    },
    documentos: {
      habilitado: false,
      exigir_na_entrada: false,
      exigir_na_saida: false,
      exigir_na_transferencia: false,
      exigir_na_devolucao: false,
      exigir_no_ajuste: false,
      tipos_permitidos: ["NOTA_FISCAL", "ROMANEIO", "PEDIDO", "DOCUMENTO_INTERNO"],
      tipo_padrao: "NOTA_FISCAL",
    },
    estoque: {
      permitir_estoque_negativo: false,
      permitir_ajustes: true,
      exigir_justificativa_ajuste: true,
    },
    inventario: {
      habilitado: true,
      permitir_inventario_parcial: true,
      exigir_responsavel: false,
      ajustar_automaticamente: false,
    },
    seguranca: {
      exigir_validacao_transacoes_equipamentos: false,
      metodo_validacao_transacoes_equipamentos: "PIN",
      limiar_reconhecimento_facial: 0.55,
    },
    face_api: {
      api_url: "http://127.0.0.1:8767",
      client_id_ativo: "",
      clientes: [],
      subject_ids_autorizados: [],
    },
    casas_decimais: 2,
    criado_em: criadoEm,
    atualizado_em: criadoEm,
  };
}
