"use client";

import { Check, Megaphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { InlineNotes } from "@/components/project-controls";
import { ProjectSelect } from "@/components/project-choice";
import { memberOptions, SingleChoice } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { ANNOUNCEMENT_SCOPES, USER_ROLES } from "@/lib/types";
import type { AnnouncementScope, Member, UserRole } from "@/lib/types";

const SCOPE_LABEL: Record<AnnouncementScope, string> = { all: "Toda a equipe", role: "Uma função", member: "Uma pessoa" };

// Enviar um aviso não pertence a nenhuma página — é uma ação do time, de
// qualquer lugar. Por isso vive como botão no canto superior direito do
// AdminShell, e não enfiado no fim de alguma tela.
export function AnnouncementComposer({ currentUserRole, request = sendRequest }: { currentUserRole: UserRole; request?: SendRequest }) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState<AnnouncementScope>(currentUserRole === "dono" ? "all" : "role");
  const [scopeRole, setScopeRole] = useState<UserRole>("social_media");
  const [scopeMemberId, setScopeMemberId] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  // Só busca a lista de gente quando o modal abre — a maioria das sessões
  // nunca envia aviso nenhum.
  useEffect(() => {
    if (!open || members.length) return;
    request("/api/members")
      .then((r) => r.json())
      .then((data) => {
        const active = (data.members || []).filter((m: Member) => m.active);
        setMembers(active);
        setScopeMemberId((current) => current || active[0]?.id || "");
      })
      .catch(() => {});
  }, [open, members.length, request]);

  const scopeOptions = ANNOUNCEMENT_SCOPES.filter((s) => s.value !== "all" || currentUserRole === "dono").map((s) => ({ ...s, label: SCOPE_LABEL[s.value] }));
  const person = members.find((m) => m.id === scopeMemberId);

  // Fechar sem enviar guarda o texto; só o envio limpa.
  function close() {
    setOpen(false);
    setError("");
    if (!sent) return;
    setTitle("");
    setBody("");
    setSent(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) return setError("Escreva o texto do aviso.");
    setError("");
    setIsSending(true);
    try {
      const response = await request("/api/announcements", jsonBody("POST", {
        title,
        body,
        scope,
        scopeRole: scope === "role" ? scopeRole : undefined,
        scopeMemberId: scope === "member" ? scopeMemberId : undefined,
      }));
      if (!response.ok) return setError(await responseError(response, "enviar o aviso"));
      setSent(true);
    } catch {
      setError(networkError("enviar o aviso"));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="announcement-trigger"
        onClick={() => setOpen(true)}
        title="Enviar um aviso para a equipe"
        aria-label="Enviar um aviso para a equipe"
      >
        <Megaphone size={16} />
      </button>

      {open ? (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen && !isSending) close(); }}>
          <DialogContent className="os-create pl-dialog rl-dialog !max-w-[500px]">
            <DialogTitle>{sent ? "Aviso enviado" : "Aviso para a equipe"}</DialogTitle>
            {sent ? (
              <>
                <p className="rl-ok"><Check size={17} /> Vai aparecer na tela de quem você escolheu, até a pessoa confirmar que leu.</p>
                <footer><span /><button type="button" className="os-new" onClick={close}>Fechar</button></footer>
              </>
            ) : (
              <form onSubmit={submit}>
                <div className="mg-field rl-headline">
                  <InlineNotes aria-label="Título do aviso" placeholder="Título (opcional)" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} />
                </div>
                <div className="mg-field">
                  <InlineNotes aria-label="Mensagem" placeholder="Escreva a mensagem" value={body} maxLength={1000} autoFocus onChange={(e) => setBody(e.target.value)} />
                </div>
                <div className="pl-fields">
                  <div>
                    Para quem
                    <ProjectSelect label="Para quem" value={scope} options={scopeOptions} change={(value) => setScope(value as AnnouncementScope)} />
                  </div>
                  {scope === "role" ? (
                    <div>
                      Função
                      <ProjectSelect label="Função" value={scopeRole} options={USER_ROLES} change={(value) => setScopeRole(value as UserRole)} />
                    </div>
                  ) : null}
                  {scope === "member" ? (
                    <div>
                      Pessoa
                      <SingleChoice title="Pessoa" value={scopeMemberId} choose={setScopeMemberId} options={() => memberOptions(members)} buttonClass="pc-select">
                        {person ? <><Avatar name={person.name} imageUrl={person.avatarUrl} size={22} />{person.name}</> : "Escolher pessoa"}
                      </SingleChoice>
                    </div>
                  ) : null}
                </div>
                <p>A mensagem cobre a tela até a pessoa clicar em “Ok, entendi”.</p>
                {error ? <p role="alert">{error}</p> : null}
                <footer>
                  <button type="button" className="pc-manage" onClick={close} disabled={isSending}>Cancelar</button>
                  <button className="os-new" type="submit" disabled={isSending || !body.trim() || (scope === "member" && !scopeMemberId)}>
                    {isSending ? "Enviando…" : "Enviar aviso"}
                  </button>
                </footer>
              </form>
            )}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
