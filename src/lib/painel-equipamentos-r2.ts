import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import type { PainelEquipamentosDados } from "@/types";
import { autorizarEObterTokenPainelEstoque } from "@/lib/projeto-auth-r2";

const PREFIXO = "painel-equipamentos";
function validarProjetoId(valor: string): string { const id = valor.trim(); if (!/^[a-zA-Z0-9_-]{8,160}$/.test(id)) throw new Error("Identificador de projeto inválido."); return id; }
function validarToken(valor: string): string { const token = valor.trim(); if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error("Acesso do painel inválido."); return token; }
function chave(projetoId: string, token: string): string { return `${PREFIXO}/${encodeURIComponent(projetoId)}/${token}.json`; }
function validarPublicacao(publicacao: PainelEquipamentosDados): PainelEquipamentosDados {
  if (publicacao?.formato !== "ALMOXARIFADO_PAINEL_EQUIPAMENTOS" || publicacao.versao !== 1 || !Array.isArray(publicacao.itens) || JSON.stringify(publicacao).length > 10 * 1024 * 1024) throw new Error("A publicação de equipamentos é inválida ou excede o limite permitido.");
  return publicacao;
}

export const publicarPainelEquipamentosNuvem = createServerFn({ method: "POST" })
  .validator((data: { projetoId: string; senha: string; publicacao: PainelEquipamentosDados }) => ({ projetoId: validarProjetoId(data.projetoId), senha: data.senha, publicacao: validarPublicacao(data.publicacao) }))
  .handler(async ({ data }) => {
    const token = await autorizarEObterTokenPainelEstoque(data.projetoId, data.senha);
    if (data.publicacao.projeto_id !== data.projetoId) throw new Error("A publicação não pertence ao projeto informado.");
    await env.ALMOXARIFADO_BUCKET.put(chave(data.projetoId, token), JSON.stringify(data.publicacao), { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: "no-store" }, customMetadata: { projetoId: data.projetoId, atualizadoEm: data.publicacao.atualizado_em } });
    return { token, publicadoEm: data.publicacao.atualizado_em, itensPublicados: data.publicacao.itens.length };
  });

export const consultarPainelEquipamentosNuvem = createServerFn({ method: "GET" })
  .validator((data: { projetoId: string; token: string }) => ({ projetoId: validarProjetoId(data.projetoId), token: validarToken(data.token) }))
  .handler(async ({ data }) => {
    const objeto = await env.ALMOXARIFADO_BUCKET.get(chave(data.projetoId, data.token));
    if (!objeto) throw new Error("Painel de equipamentos não localizado ou desatualizado.");
    return (await objeto.json()) as PainelEquipamentosDados;
  });
