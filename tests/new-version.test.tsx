// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

let server = "a";
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function open() {
  const version = await import("../src/lib/new-version");
  const stop = version.watchVersion();
  await later(0);
  return { ...version, stop };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  server = "a";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ version: server })));
});
afterEach(() => { document.body.innerHTML = ""; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("versão nova", () => {
  it("só recarrega quando a versão do servidor muda", async () => {
    const { shouldReload } = await open();
    expect(await shouldReload()).toBe(false);
    server = "b";
    expect(await shouldReload()).toBe(true);
  });

  it("servidor reiniciando não recarrega nada", async () => {
    const { shouldReload } = await open();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("fora do ar"); }));
    expect(await shouldReload()).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 502 })));
    expect(await shouldReload()).toBe(false);
  });

  it("espera a pessoa parar de mexer", async () => {
    const { shouldReload } = await open();
    server = "b";
    window.dispatchEvent(new Event("pointerdown"));
    await later(20_000);
    expect(await shouldReload()).toBe(false);
    await later(11_000);
    expect(await shouldReload()).toBe(true);
  });

  it.each([
    ["texto escrito", '<textarea></textarea>'],
    ["busca feita", '<input type="search">'],
    ["janela aberta", '<div role="dialog"></div>'],
    ["lista de opções aberta", '<div data-slot="popover-content"></div>'],
    ["áudio sendo gravado", '<div data-recording></div>'],
    ["tarefas selecionadas", '<section class="bulk-bar"></section>'],
  ])("não recarrega com %s", async (_name, html) => {
    const { shouldReload } = await open();
    server = "b";
    document.body.innerHTML = html;
    const field = document.querySelector<HTMLInputElement>("textarea, input");
    if (field) { expect(await shouldReload()).toBe(true); field.value = "oi"; }
    expect(await shouldReload()).toBe(false);
  });

  it("respeita rascunho de outra conversa e envio no meio", async () => {
    const { shouldReload, holdVersion } = await open();
    server = "b";
    holdVersion("rascunho:1", true);
    expect(await shouldReload()).toBe(false);
    holdVersion("rascunho:1", false);
    expect(await shouldReload()).toBe(true);
  });

  it("a tela que busca os próprios dados recarrega sozinha; as outras ficam com o Next", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const { useLiveRefresh, useScreenRefresh } = await import("../src/lib/use-live-refresh");
    const own = async () => undefined;
    function Screen({ custom }: { custom: boolean }) { useScreenRefresh(custom ? own : null); useLiveRefresh(); return null; }
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(<Screen custom={false} />));
    await act(() => later(1));
    server = "b";
    await act(() => later(21_000));
    expect(reload).not.toHaveBeenCalled();
    await act(async () => root.render(<Screen custom />));
    await act(() => later(21_000));
    expect(reload).toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
