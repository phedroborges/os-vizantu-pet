import { afterEach, expect, it, vi } from "vitest";
import { canEnter, inTest } from "../src/lib/launch";
import { whatsappConfigured } from "../src/lib/whatsapp/provider";

afterEach(() => vi.unstubAllEnvs());
const live = (value: string) => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VIZANTU_ACESSO", value); };

it("em teste, só entra quem está na lista", () => {
  live(" Dono@empresa.com, outra@empresa.com ");
  expect(canEnter("dono@EMPRESA.com")).toBe(true);
  for (const email of ["equipe@empresa.com", "xdono@empresa.com", "", undefined, null]) expect(canEnter(email)).toBe(false);
});
it("esquecer a configuração fecha, não abre", () => {
  live("");
  expect(canEnter("dono@empresa.com")).toBe(false);
  expect(inTest()).toBe(true);
});
it("em teste o WhatsApp não sai nem com a chave configurada; liberado, sai", () => {
  vi.stubEnv("STEVO_API_URL", "https://exemplo.invalid"); vi.stubEnv("STEVO_API_KEY", "x");
  live("dono@empresa.com");
  expect(whatsappConfigured()).toBe(false);
  live("todos");
  expect(whatsappConfigured()).toBe(true);
  expect(canEnter("equipe@empresa.com")).toBe(true);
});
