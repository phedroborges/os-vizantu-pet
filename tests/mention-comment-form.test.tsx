// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commentDraftKey, MentionCommentForm, readCommentDraft } from "../src/components/mention-comment-form";
import type { Member } from "../src/lib/types";

const members: Member[] = [{ id: "erika", name: "Erika Iorrana", email: "erika@vizantu.com.br", role: "social_media", aiEnabled: false, active: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" }];
let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });

function Harness({ submit }: { submit: (ids: string[]) => void }) {
  const [value, setValue] = useState("@Eri");
  return <MentionCommentForm value={value} onChange={setValue} members={members} onSubmit={submit} />;
}

describe("menções no comentário", () => {
  it("seleciona com Enter, mantém o foco e não envia o comentário", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const submit = vi.fn();
    root = createRoot(host);
    await act(async () => root!.render(<Harness submit={submit} />));
    const textarea = host.querySelector("textarea")!;
    textarea.focus();
    await act(async () => textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(textarea.value).toBe("@Erika Iorrana ");
    expect(document.activeElement).toBe(textarea);
    expect(submit).not.toHaveBeenCalled();
  });
});

it("o que não foi enviado volta quando a tarefa é aberta de novo, e some depois de enviado", async () => {
  const key = commentDraftKey("t1", "erika");
  function Task() {
    const [value, setValue] = useState(() => readCommentDraft(key).text);
    return <MentionCommentForm draftKey={key} value={value} onChange={setValue} members={members} onSubmit={() => setValue("")} />;
  }
  const open = async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(<Task />));
    return host.querySelector("textarea")!;
  };
  const first = await open();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(first, "Falta a legenda");
    first.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => root!.unmount());
  const again = await open();
  expect(again.value).toBe("Falta a legenda");
  expect(readCommentDraft(commentDraftKey("t2", "erika")).text).toBe("");
  await act(async () => { again.closest("form")!.requestSubmit(); });
  act(() => root!.unmount());
  expect((await open()).value).toBe("");
});
