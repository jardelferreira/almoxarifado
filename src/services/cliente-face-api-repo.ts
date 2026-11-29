import { getDB, uid } from "@/db/db";
import type { ClienteFaceApi } from "@/types";

export const clienteFaceApiRepo = {
  async obter(projetoId: string): Promise<ClienteFaceApi | undefined> {
    return getDB()
      .clientes_face_api.where("projeto_id")
      .equals(projetoId)
      .filter((item) => item.ativo)
      .first();
  },

  async listar(projetoId: string): Promise<ClienteFaceApi[]> {
    return getDB().clientes_face_api.where("projeto_id").equals(projetoId).toArray();
  },

  async salvar(
    projetoId: string,
    dados: Omit<ClienteFaceApi, "id" | "projeto_id" | "criado_em" | "atualizado_em">,
  ): Promise<ClienteFaceApi> {
    const existentes = await this.listar(projetoId);
    const atual = existentes.find((item) => item.client_id === dados.client_id);
    const agora = new Date().toISOString();
    const cliente: ClienteFaceApi = {
      ...dados,
      id: atual?.id ?? uid(),
      projeto_id: projetoId,
      criado_em: atual?.criado_em ?? agora,
      atualizado_em: agora,
    };
    await getDB().transaction("rw", getDB().clientes_face_api, async () => {
      if (cliente.ativo) {
        await getDB()
          .clientes_face_api.where("projeto_id")
          .equals(projetoId)
          .modify({ ativo: false, atualizado_em: agora });
      }
      await getDB().clientes_face_api.put(cliente);
    });
    return cliente;
  },

  async ativar(projetoId: string, clientId: string, apiKey: string): Promise<ClienteFaceApi> {
    const cliente = (await this.listar(projetoId)).find((item) => item.client_id === clientId);
    if (!cliente) throw new Error("Client facial não encontrado neste navegador.");
    return this.salvar(projetoId, { ...cliente, api_key: apiKey.trim(), ativo: true });
  },

  async inativar(projetoId: string, clientId: string): Promise<void> {
    const cliente = (await this.listar(projetoId)).find((item) => item.client_id === clientId);
    if (!cliente) return;
    await this.salvar(projetoId, { ...cliente, api_key: "", ativo: false });
  },
};
