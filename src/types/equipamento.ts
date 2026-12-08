import type { ID } from "./common";
import type { EquipamentoMetodoDepreciacao } from "./financeiro-equipamento";
import type { ValidacaoTransacaoRegistro } from "./validacao-transacao";

export type EquipamentoTipoControle = "INDIVIDUAL" | "QUANTITATIVO";
export type EquipamentoVinculo = "PROPRIO" | "ALUGADO" | "EMPRESTIMO";
export type EquipamentoSituacaoCadastro = "ATIVO" | "PLANEJADO";
export type EquipamentoStatus = "ATIVO" | "ENCERRADO";

export type EquipamentoPeriodicidadeCusto = "HORA" | "DIA" | "SEMANA" | "MES" | "ANO";

export type EquipamentoFonteValor = "INFORMADO" | "DOCUMENTO" | "HISTORICO" | "IMPORTADO";

export interface CategoriaEquipamento {
  id: ID;
  projeto_id: ID;
  nome: string;
  ativo: boolean;
}

/**
 * Cadastro do equipamento/modelo controlável.
 * Representa o catálogo, não uma unidade física específica.
 */
export interface Equipamento {
  id: ID;
  projeto_id: ID;
  categoria_id: ID;
  nome: string;
  tipo_controle: EquipamentoTipoControle;
  modelo?: string | null | undefined;
  marca?: string | null | undefined;
  descricao?: string | null | undefined;

  /** Parâmetros financeiros padrão do modelo. */
  valor_referencia?: number | null | undefined;
  custo_recorrente?: number | null | undefined;
  periodicidade_custo?: EquipamentoPeriodicidadeCusto | null | undefined;
  fonte_valor?: EquipamentoFonteValor | null | undefined;

  /** Vida útil utilizada na projeção de depreciação linear, em meses. */
  vida_util_meses?: number | null | undefined;
  /** Método utilizado na projeção financeira. Atualmente somente LINEAR. */
  metodo_depreciacao?: EquipamentoMetodoDepreciacao | null | undefined;

  ativo: boolean;
  /** Cadastros legados sem situação são considerados ATIVO. */
  situacao?: EquipamentoSituacaoCadastro;
  criado_em: string;
  atualizado_em: string;
}

/**
 * Registro físico que efetivamente pertence ao estoque do projeto.
 *
 * ativo é um bloqueio administrativo independente do status operacional.
 * - ativo = true/undefined: pode participar de novas movimentações, desde
 *   que também tenha saldo e o Equipamento esteja ativo.
 * - ativo = false: permanece no histórico e no cadastro, mas fica bloqueado
 *   para novas movimentações.
 */
export interface EstoqueEquipamento {
  id: ID;
  projeto_id: ID;
  equipamento_id: ID;
  empresa_id: ID;
  vinculo: EquipamentoVinculo;
  equipe_id?: ID | null | undefined;
  patrimonio?: string | null | undefined;
  identificacao?: string | null | undefined;
  serial?: string | null | undefined;
  quantidade: number;
  devolvido: number;
  baixado?: number;
  status: EquipamentoStatus;
  ativo?: boolean;
  data_entrada: string;
  referencia_documento?: string | null | undefined;
  observacoes?: string | null | undefined;

  /** Sobrescreve os parâmetros do cadastro quando necessário para a unidade/lote. */
  valor_unitario?: number | null | undefined;
  custo_recorrente_unitario?: number | null | undefined;
  periodicidade_custo?: EquipamentoPeriodicidadeCusto | null | undefined;
  fonte_valor?: EquipamentoFonteValor | null | undefined;

  criado_em: string;
  atualizado_em: string;
  historico_edicoes?: EstoqueEquipamentoEdicao[];
}

export interface EstoqueEquipamentoEdicao {
  id: ID;
  em: string;
  campos: Array<"patrimonio" | "identificacao" | "serial" | "referencia_documento" | "observacoes">;
  antes: Partial<
    Pick<
      EstoqueEquipamento,
      "patrimonio" | "identificacao" | "serial" | "referencia_documento" | "observacoes"
    >
  >;
  depois: Partial<
    Pick<
      EstoqueEquipamento,
      "patrimonio" | "identificacao" | "serial" | "referencia_documento" | "observacoes"
    >
  >;
}

export interface Apropriacao {
  id: ID;
  estoque_equipamento_id: ID;
  funcionario_id: ID;
  quantidade: number;
  criado_em: string;
  atualizado_em: string;
}

export type MovimentacaoEquipamentoTipo =
  | "ENTRADA"
  | "SAIDA"
  | "DEVOLUCAO"
  | "TRANSFERENCIA"
  | "SINALIZAR_MANUTENCAO"
  | "ENVIO"
  | "RETORNO_MANUTENCAO"
  | "DEVOLUCAO_FORNECEDOR"
  | "BAIXA"
  | "REENTRADA"
  // Valores legados mantidos apenas para leitura de históricos antigos.
  | "MANUTENCAO"
  | "RETIRADA_MANUTENCAO";

export type MovimentacaoEquipamentoParte = "EMPRESA" | "EQUIPE" | "FUNCIONARIO";

export interface MovimentacaoEquipamento {
  id: ID;
  projeto_id: ID;
  /** Chave opcional para tornar reenvios da mesma operação idempotentes. */
  idempotencia_id?: ID | undefined;
  estoque_equipamento_id: ID;
  tipo: MovimentacaoEquipamentoTipo;
  quantidade: number;
  tipo_origem: MovimentacaoEquipamentoParte;
  origem_id: ID;
  tipo_destino: MovimentacaoEquipamentoParte;
  destino_id: ID;
  data: string;
  referencia_documento?: string | null | undefined;
  observacoes?: string | null | undefined;
  /** Evidência segura da autenticação; nunca contém PIN ou biometria bruta. */
  validacoes?: ValidacaoTransacaoRegistro[] | null | undefined;
  criado_em: string;
  atualizado_em: string;
}

/** Relação imutável entre o registro devolvido e o seu substituto. */
export interface SubstituicaoEquipamento {
  id: ID;
  projeto_id: ID;
  estoque_origem_id: ID;
  equipamento_origem_id: ID;
  estoque_substituto_id: ID;
  equipamento_substituto_id: ID;
  movimentacao_devolucao_id: ID;
  movimentacao_entrada_id: ID;
  quantidade: number;
  data: string;
  referencia_documento?: string | null | undefined;
  motivo?: string | null | undefined;
  observacoes?: string | null | undefined;
  regras_origem_ids: ID[];
  regras_substituto_ids: ID[];
  criado_em: string;
}
