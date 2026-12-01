import type { ID } from "./common";

export type BiometriaFacialStatus = "ATIVA" | "REVOGADA";

/** Vínculo local entre um funcionário e o template facial cadastrado na API. */
export interface BiometriaFacialFuncionario {
  id: ID;
  projeto_id: ID;
  funcionario_id: ID;
  subject_id: string;
  client_id: string;
  status: BiometriaFacialStatus;
  cadastrada_em: string;
  atualizado_em: string;
}
