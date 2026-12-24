"use client";

import { useCallback, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type ConfirmOptions = { title?: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean };
type PendingConfirm = ConfirmOptions & { resolve: (value: boolean) => void };

// Substitui window.confirm() por um modal do próprio app — mesma ergonomia
// (await confirm("mensagem") devolve true/false), só que sem o balão feio do
// Chrome. Um componente por tela: const { confirm, ConfirmDialog } =
// useConfirm(); depois {ConfirmDialog} em algum lugar do JSX.
export function useConfirm() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const opts = typeof options === "string" ? { message: options } : options;
    return new Promise<boolean>((resolve) => setPending({ ...opts, resolve }));
  }, []);

  function close(result: boolean) {
    pending?.resolve(result);
    setPending(null);
  }

  const ConfirmDialog = pending ? (
    <Dialog open onOpenChange={(open) => !open && close(false)}>
      <DialogContent showCloseButton={false} className="os-create pl-dialog os-confirm !max-w-[440px]">
        <DialogTitle>{pending.title || "Confirmar"}</DialogTitle>
        <p>{pending.message}</p>
        <footer>
          <button type="button" className="pc-manage" onClick={() => close(false)}>{pending.cancelLabel || "Cancelar"}</button>
          <button type="button" className="os-new" data-danger={pending.danger} onClick={() => close(true)}>{pending.confirmLabel || "Confirmar"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  ) : null;

  return { confirm, ConfirmDialog };
}
