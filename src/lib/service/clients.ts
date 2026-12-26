import type { ServiceClient } from "./report";

const span = (open: number, close: number): [number, number] => [open * 60, close * 60];
const weekdays = (open: number, close: number) => ({ 1: span(open, close), 2: span(open, close), 3: span(open, close), 4: span(open, close), 5: span(open, close) });
const CHRISTMAS = { "2026-12-25": null, "2027-01-01": null };

/** Os projetos que têm conta no Tintim. Projeto fora desta lista não mostra a aba. */
export const SERVICE_CLIENTS: Record<string, ServiceClient> = {
  // Casa Caramelo. Horário da mensagem automática da loja; na véspera de Natal fechou às 17h.
  "48a143a3-b060-4089-b513-818cac40669f": {
    account: "69c3eb9b-9ee3-4e21-aa4f-117c73fd9d63",
    hours: { ...weekdays(7.5, 18), 6: span(7.5, 14), "2026-12-24": span(7.5, 17), ...CHRISTMAS },
    open: "segunda a sexta das 7h30 às 18h, sábado das 7h30 às 14h",
    sale: "conversa",
    names: { Fran: "Franciele" },
    ignore: ["110459958", "111275467", "110459885", "110459926", "110459953"],
  },
  // Mundo Criativo. Horário tirado de quando a loja costuma responder.
  "ea2a8957-2442-4f11-b69a-b69c58b19274": {
    account: "c0ec00e8-595d-45e2-a085-f49d1fb8d452",
    hours: { ...weekdays(8, 18), 6: span(8, 12), ...CHRISTMAS },
    open: "segunda a sexta das 8h às 18h, sábado das 8h às 12h",
    sale: "tintim",
  },
  // Sanfér Produções (no Tintim, Richard Sanfér). Responde todo dia, até tarde.
  "e59b0421-4981-4d54-b325-9176bc69d781": {
    account: "adb1194d-ac69-4812-ac60-ee199a2e804f",
    hours: { 0: span(8, 22), ...weekdays(8, 22), 6: span(8, 22) },
    open: "todos os dias das 8h às 22h",
    sale: "tintim",
  },
  // Target Informações. Escritório: segunda a sexta.
  "6c1e1b26-cb80-40b3-8493-3b4448c4d1b7": {
    account: "d9ac2603-4742-4db9-b56d-81e9671a88bb",
    hours: { ...weekdays(8, 18), ...CHRISTMAS },
    open: "segunda a sexta das 8h às 18h",
    sale: "tintim",
  },
};
