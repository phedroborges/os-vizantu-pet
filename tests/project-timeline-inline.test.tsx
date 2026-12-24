// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { ProjectTimelinePanel } from "@/components/project-timeline-panel";
import { historySample } from "@/app/design-system/os/client-sample";

let host: HTMLDivElement, root: Root;
const initial = { hoje: "2026-12-23", itens: historySample("p1") };
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
function show(canEdit = true, preview = true) {
  act(() =>
    root.render(
      <ProjectTimelinePanel
        canEdit={canEdit}
        canDelete={canEdit}
        preview={preview}
        initial={initial}
        projectId="p1"
        projectName="Clínica"
      />,
    ),
  );
}
async function fill(input: HTMLTextAreaElement, text: string) {
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.blur();
  });
}
it("edita no registro sem trocar o nó de texto, a data original ou o tipo", async () => {
  show();
  const input = host.querySelector<HTMLTextAreaElement>(".hist-detail textarea")!;
  await fill(input, "Reunião\nNovo detalhe");
  expect(host.querySelector(".hist-detail textarea")).toBe(input);
  expect(host.querySelector(".timeline-form")).toBeNull();
  const first = JSON.parse(sessionStorage.getItem("demo-history-p1")!)[0];
  expect(first).toMatchObject({
    detail: "Reunião\nNovo detalhe",
    kind: "marco",
    startsOn: "2023-06-02",
    saidOn: "2023-06-02",
  });
});
it("salva apenas o trecho alterado na rota autenticada", async () => {
  const request = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ item: { ...initial.itens[0], title: "Primeiro dia" } }) });
  vi.stubGlobal("fetch", request);
  show(true, false);
  await fill(host.querySelector(".hist-title textarea")!, "Primeiro dia");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1].method).toBe("PATCH");
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ title: "Primeiro dia" });
});
it("mantém o histórico somente para leitura sem permissão", () => {
  show(false);
  expect(host.querySelector("textarea")).toBeNull();
  expect(host.textContent).toContain(initial.itens[0].title);
  expect(host.querySelector(".mg-history-trigger")).toBeNull();
});
