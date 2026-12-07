import { getDB } from "@/db/db";
import { configuracoesRepo } from "@/services/configuracoes-repo";
import { verificarPin } from "@/utils/seguranca";
import { biometriaFacialRepo } from "@/services/biometria-facial-repo";
import type {
  MovimentacaoEquipamentoTipo,
  MovimentacaoEquipamentoParte,
  Funcionario,
} from "@/types";
import type {
  MetodoValidacaoDisponivel,
  PapelValidacaoTransacao,
  ValidacaoTransacaoEntrada,
  ValidacaoTransacaoRegistro,
} from "@/types/validacao-transacao";

export type RascunhoMovimentacaoValidavel = {
  projeto_id: string;
  tipo: MovimentacaoEquipamentoTipo;
  tipo_origem: MovimentacaoEquipamentoParte;
  origem_id: string;
  tipo_destino: MovimentacaoEquipamentoParte;
  destino_id: string;
};

export type RequisitoValidacaoTransacao = {
  funcionario_id: string;
  funcionario_nome: string;
  papel: PapelValidacaoTransacao;
  possui_validacao: boolean;
};

export async function obterMetodoValidacaoTransacao(
  projetoId: string,
): Promise<MetodoValidacaoDisponivel["id"] | null> {
  const configuracao = await configuracoesRepo.obter(projetoId);
  if (!configuracao.seguranca.exigir_validacao_transacoes_equipamentos) return null;
  return configuracao.seguranca.metodo_validacao_transacoes_equipamentos;
}

/**
 * Catálogo extensível. Digital e facial ficam explicitamente registrados como
 * métodos futuros, sem fingir que estão disponíveis no ambiente atual.
 */
export function listarMetodosValidacaoTransacao(): MetodoValidacaoDisponivel[] {
  return [
    {
      id: "PIN",
      nome: "PIN de segurança",
      disponivel: true,
      descricao: "Confirmação local usando o PIN cadastrado do funcionário.",
    },
    {
      id: "DIGITAL",
      nome: "Biometria digital",
      disponivel: false,
      descricao: "Preparado para integração com o serviço local de biometria.",
    },
    {
      id: "FACIAL",
      nome: "Reconhecimento facial",
      disponivel: true,
      descricao: "Verificação assistida pela Face Verification API configurada pelo operador.",
    },
  ];
}

async function adicionarRequisito(
  requisitos: RequisitoValidacaoTransacao[],
  funcionario: Pick<
    Funcionario,
    | "id"
    | "nome"
    | "pin_hash"
    | "pin_salt"
    | "pin_iteracoes"
    | "biometria_facial_cadastrada"
  >,
  papel: PapelValidacaoTransacao,
  metodo: MetodoValidacaoDisponivel["id"],
  projetoId: string,
) {
  if (metodo === "DIGITAL") return;
  const possuiPin = Boolean(funcionario.pin_hash && funcionario.pin_salt && funcionario.pin_iteracoes);
  const possuiFacial = metodo === "FACIAL"
    ? await biometriaFacialRepo.possui(projetoId, funcionario.id)
    : false;
  requisitos.push({
    funcionario_id: funcionario.id,
    funcionario_nome: funcionario.nome,
    papel,
    possui_validacao:
      metodo === "PIN" ? possuiPin : possuiFacial,
  });
}

/**
 * A validação é exigida para todo participante quando a regra está ativa. Se
 * a credencial estiver ausente, a tela operacional deve oferecer seu cadastro.
 */
export async function obterRequisitosValidacaoTransacao(
  movimento: RascunhoMovimentacaoValidavel,
): Promise<RequisitoValidacaoTransacao[]> {
  // Baixas, devoluções ao fornecedor, manutenção e demais operações entre
  // equipe/empresa não possuem funcionário como parte da transação. Além de
  // não haver PIN a solicitar, não devemos consultar a configuração de
  // validação nesse caminho; isso mantém operações legadas funcionando mesmo
  // enquanto um IndexedDB antigo termina sua migração.
  if (movimento.tipo_origem !== "FUNCIONARIO" && movimento.tipo_destino !== "FUNCIONARIO") {
    return [];
  }
  const configuracao = await configuracoesRepo.obter(movimento.projeto_id);
  if (!configuracao.seguranca.exigir_validacao_transacoes_equipamentos) {
    return [];
  }
  const metodo = configuracao.seguranca.metodo_validacao_transacoes_equipamentos;
  const db = getDB();
  const requisitos: RequisitoValidacaoTransacao[] = [];

  if (movimento.tipo_origem === "FUNCIONARIO") {
    const funcionario = await db.funcionarios.get(movimento.origem_id);
    if (funcionario && funcionario.projeto_id === movimento.projeto_id) {
      await adicionarRequisito(requisitos, funcionario, "ORIGEM", metodo, movimento.projeto_id);
    }
  }

  if (movimento.tipo_destino === "FUNCIONARIO") {
    const funcionario = await db.funcionarios.get(movimento.destino_id);
    if (funcionario && funcionario.projeto_id === movimento.projeto_id) {
      await adicionarRequisito(requisitos, funcionario, "DESTINO", metodo, movimento.projeto_id);
    }
  }

  return requisitos;
}

/** Valida os PINs e devolve apenas evidências não sensíveis para persistência. */
export async function validarTransacaoPorPin(
  movimento: RascunhoMovimentacaoValidavel,
  entradas: ValidacaoTransacaoEntrada[],
): Promise<ValidacaoTransacaoRegistro[]> {
  const requisitos = await obterRequisitosValidacaoTransacao(movimento);
  if (requisitos.length === 0) return [];

  const registros: ValidacaoTransacaoRegistro[] = [];
  for (const requisito of requisitos) {
    const entrada = entradas.find(
      (item) =>
        item.metodo === "PIN" &&
        item.funcionario_id === requisito.funcionario_id &&
        item.papel === requisito.papel,
    );
    if (!entrada) {
      throw new Error(`Informe o PIN de ${requisito.funcionario_nome}.`);
    }

    const funcionario = await getDB().funcionarios.get(requisito.funcionario_id);
    if (
      !funcionario?.pin_hash ||
      !funcionario.pin_salt ||
      !funcionario.pin_iteracoes ||
      !(await verificarPin(entrada.metodo === "PIN" ? entrada.pin : "", {
        pin_hash: funcionario.pin_hash,
        pin_salt: funcionario.pin_salt,
        pin_iteracoes: funcionario.pin_iteracoes,
      }))
    ) {
      throw new Error(`PIN inválido para ${requisito.funcionario_nome}.`);
    }

    registros.push({
      metodo: "PIN",
      funcionario_id: requisito.funcionario_id,
      papel: requisito.papel,
      validado_em: new Date().toISOString(),
    });
  }

  return registros;
}

/**
 * A Face API devolve medições experimentais. O operador revisa o resultado
 * no modal e confirma a continuidade; o PWA persiste apenas a evidência
 * mínima da validação, nunca a imagem nem os escores.
 */
export async function validarTransacaoPorFacial(
  movimento: RascunhoMovimentacaoValidavel,
  entradas: ValidacaoTransacaoEntrada[],
): Promise<ValidacaoTransacaoRegistro[]> {
  const requisitos = await obterRequisitosValidacaoTransacao(movimento);
  if (requisitos.length === 0) return [];

  const configuracao = await configuracoesRepo.obter(movimento.projeto_id);
  const limiar = Math.min(1, Math.max(0, configuracao.seguranca.limiar_reconhecimento_facial));

  return requisitos.map((requisito) => {
    const entrada = entradas.find(
      (item) =>
        item.metodo === "FACIAL" &&
        item.funcionario_id === requisito.funcionario_id &&
        item.papel === requisito.papel,
    );
    const verificacao = entrada?.metodo === "FACIAL" ? entrada.face_verificacao : undefined;
    if (
      !verificacao ||
      verificacao.subjectId !== requisito.funcionario_id ||
      verificacao.httpStatus < 200 ||
      verificacao.httpStatus >= 300 ||
      !verificacao.captureValid ||
      !verificacao.verificationReceived ||
      !verificacao.revisaoOperador ||
      !verificacao.limiarAtendido ||
      verificacao.limiar !== limiar ||
      verificacao.escore == null ||
      verificacao.escore < limiar
    ) {
      throw new Error(`Revise e confirme a verificação facial de ${requisito.funcionario_nome}.`);
    }

    return {
      metodo: "FACIAL",
      funcionario_id: requisito.funcionario_id,
      papel: requisito.papel,
      validado_em: new Date().toISOString(),
    };
  });
}

/** Despacho único usado pelo repositório para manter os métodos desacoplados. */
export async function validarTransacao(
  movimento: RascunhoMovimentacaoValidavel,
  entradas: ValidacaoTransacaoEntrada[],
): Promise<ValidacaoTransacaoRegistro[]> {
  // A devolução simples encerra a posse do funcionário e não exige PIN ou
  // reconhecimento facial. Quando ela fizer parte de uma operação protegida
  // (por exemplo, sinalização de manutenção), a tela envia as evidências em
  // `entradas` e a validação continua sendo executada normalmente.
  if (movimento.tipo === "DEVOLUCAO" && entradas.length === 0) return [];

  const metodo = await obterMetodoValidacaoTransacao(movimento.projeto_id);
  if (!metodo) return [];
  if (metodo === "PIN") return validarTransacaoPorPin(movimento, entradas);
  if (metodo === "FACIAL") return validarTransacaoPorFacial(movimento, entradas);
  throw new Error("O método de validação digital ainda não está disponível neste ambiente.");
}
