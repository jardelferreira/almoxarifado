import { getDB, uid } from "@/db/db";
import type { BiometriaFacialFuncionario } from "@/types";

export const biometriaFacialRepo = {
  async listar(projetoId: string): Promise<BiometriaFacialFuncionario[]> {
    return getDB().biometrias_faciais.where("projeto_id").equals(projetoId).toArray();
  },

  async obter(projetoId: string, funcionarioId: string): Promise<BiometriaFacialFuncionario | undefined> {
    return getDB().biometrias_faciais
      .where("[projeto_id+funcionario_id]")
      .equals([projetoId, funcionarioId])
      .first();
  },

  async possui(projetoId: string, funcionarioId: string): Promise<boolean> {
    const registro = await this.obter(projetoId, funcionarioId);
    if (registro?.status === "ATIVA") return true;
    // Compatibilidade com projetos antigos que ainda só possuem o campo no funcionário.
    const funcionario = await getDB().funcionarios.get(funcionarioId);
    return Boolean(funcionario?.projeto_id === projetoId && funcionario.biometria_facial_cadastrada);
  },

  async registrar(
    projetoId: string,
    funcionarioId: string,
    clientId: string,
    cadastradaEm = new Date().toISOString(),
  ): Promise<BiometriaFacialFuncionario> {
    const atual = await this.obter(projetoId, funcionarioId);
    const registro: BiometriaFacialFuncionario = {
      id: atual?.id ?? uid(),
      projeto_id: projetoId,
      funcionario_id: funcionarioId,
      subject_id: funcionarioId,
      client_id: clientId,
      status: "ATIVA",
      cadastrada_em: atual?.cadastrada_em ?? cadastradaEm,
      atualizado_em: cadastradaEm,
    };
    await getDB().transaction("rw", getDB().biometrias_faciais, getDB().funcionarios, async () => {
      await getDB().biometrias_faciais.put(registro);
      await getDB().funcionarios.update(funcionarioId, { biometria_facial_cadastrada: true });
    });
    return registro;
  },
};
