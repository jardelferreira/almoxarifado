import type { ID } from "./common";

export type PainelEquipamentoStatus =
  | "ALMOXARIFADO"
  | "EM_USO"
  | "MANUTENCAO"
  | "SEM_SALDO"
  | "OUTRO";

export interface PainelEquipamentoItem {
  id: ID;
  equipamento_id: ID;
  nome: string;
  categoria: string | null;
  marca: string | null;
  modelo: string | null;
  descricao: string | null;
  controle: string;
  proprietario: string | null;
  equipe_proprietaria: string | null;
  vinculo: string;
  identificacao: string | null;
  serial: string | null;
  patrimonio: string | null;
  quantidade: number;
  saldo: number;
  almoxarifado: number;
  em_uso: number;
  manutencao: number;
  status: PainelEquipamentoStatus;
  responsaveis: string[];
  localizacao: string[];
  ultima_movimentacao: {
    tipo: string;
    data: string;
    observacoes: string | null;
  } | null;
}

export interface PainelEquipamentosDados {
  formato: "ALMOXARIFADO_PAINEL_EQUIPAMENTOS";
  versao: 1;
  projeto_id: ID;
  projeto_nome: string;
  atualizado_em: string;
  itens: PainelEquipamentoItem[];
}
