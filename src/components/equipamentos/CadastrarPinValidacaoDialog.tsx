import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDB } from "@/db/db";
import { criarHashPin } from "@/utils/seguranca";

type Props = {
  funcionario: { id: string; nome: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConcluido?: () => void;
};

/** Cadastro rápido de PIN exigido antes de uma transação protegida. */
export function CadastrarPinValidacaoDialog({ funcionario, open, onOpenChange, onConcluido }: Props) {
  const [pin, setPin] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) {
      setPin("");
      setConfirmacao("");
    }
  }, [open]);

  async function salvar() {
    if (!funcionario) return;
    if (!/^\d{4,8}$/.test(pin)) {
      toast.error("O PIN deve conter de 4 a 8 números.");
      return;
    }
    if (pin !== confirmacao) {
      toast.error("A confirmação do PIN não coincide.");
      return;
    }
    setSalvando(true);
    try {
      await getDB().funcionarios.update(funcionario.id, await criarHashPin(pin));
      toast.success(`PIN de ${funcionario.nome} cadastrado.`);
      onConcluido?.();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar o PIN.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !salvando && onOpenChange(value)}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" /> Cadastrar PIN de validação
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <p>
            <strong>{funcionario?.nome ?? "Funcionário"}</strong> ainda não possui PIN. Cadastre-o
            para liberar esta transação protegida.
          </p>
          <div className="space-y-2">
            <Label htmlFor="pin-validacao-novo">Novo PIN</Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground" />
              <Input
                id="pin-validacao-novo"
                className="pl-9"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
                placeholder="4 a 8 números"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pin-validacao-confirmacao">Confirmar PIN</Label>
            <Input
              id="pin-validacao-confirmacao"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={confirmacao}
              onChange={(event) => setConfirmacao(event.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="Repita o PIN"
            />
          </div>
          <p className="text-xs text-foreground">O PIN é armazenado somente como hash local.</p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? "Salvando…" : "Cadastrar PIN"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
