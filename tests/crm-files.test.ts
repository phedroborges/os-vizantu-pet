import { expect, it } from "vitest";
import { opusSamples, readWebm, webmToOgg } from "@/lib/crm/ogg";
import { checkRows, matchColumns, parseTable, readXlsx, template, type Lists } from "@/lib/crm/sheet";

// Um décimo de segundo de som e uma planilha de duas linhas, feitos para o teste.
const bytes = (base64: string) => new Uint8Array(Buffer.from(base64, "base64"));
const WEBM = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAJxEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggE8TbuMU6uEHFO7a1OsggJb7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiEBgAAAAAAAAFlSua/GuAQAAAAAAAGjXgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhkFfT1BVU1aqg2MuoFa7hATEtACDgQIj44OEATEtAOGRn4EBtYhA53AAAAAAAGJkgRBV7oEAY6KTT3B1c0hlYWQBATgBgLsAAAAAABJUw2fRc3POY8CLY8WIAAAAAAAAAAFnyJlFo4dFTkNPREVSRIeMTGF2YyBsaWJvcHVzZ8ihRaOIRFVSQVRJT05Eh5MwMDowMDowMC4xMjgwMDAwMDAAH0O2dUDD54EAo5uBAACACILiNEVFWJq34IhhnqHo1ofp4QOyWqCjnoEAFYAIo0EefsD3p/PgTmmJHH+wDsemDr+qHPbVYKOYgQApgAidX678BkZDYwH0rjkh1ssagrQoo5aBAD2ACJ1fsHcyqlxL7hMpcSoUsTBYo5aBAFGACJ1fsHcyql5SkJihLuugiuDgo5WBAGWACJ1fsHcvR3q1UDI9Q+BQWD+goKGUgQB5AAgGaz5BTKub3Z/sER3eeECbgQd1ooQAzf5gHFO7a5G7j7OBALeK94EB8YIBkvCBAw==";
const XLSX = "UEsDBBQAAAAIAI80mV2Sl8hAOgAAAE8AAAAPAAAAeGwvd29ya2Jvb2sueG1ssynPL8pOys/PtrMpzkhNLSmG0gp5ibmptkqOSgpgrmeKrZKhkkKRVSaQUeSZYqykb2ejD9OhDzcEAFBLAwQUAAAACACPNJldhMUyyUcAAABgAAAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzswlKzUksyczPK87ILCi2s0HmKnim2CoVeaYYKymEVBak2ipVABmJRempJbZK5flF2cUZqaklxfpgykivIjdHSd/ORh/VQABQSwMEFAAAAAgAjzSZXfjx2yo/AAAAaAAAABQAAAB4bC9zaGFyZWRTdHJpbmdzLnhtbLMpLi6xsynOtLMpsfPLz0210Qdy9UF8iJhzak5pTmIRqnARSMYpM1FBLTG3wFoBIlkEFXfOTIQLgHXog6wAAFBLAwQUAAAACACPNJldfKvLSz8AAABbAAAADQAAAHhsL3N0eWxlcy54bWyzKS6pzEkNzkhNLbGzSU7NyYlIK1ZIzi/NK7FVMlKys6lIU8grzXXLLfFMsVUyUNJHEzE0AQnpQzUCWUjGAQBQSwMEFAAAAAgAjzSZXVe4oAE6AAAAVQAAABgAAAB4bC93b3Jrc2hlZXRzL3NoZWV0MS54bWyzKc8vyi7OSE0tsbMBUy6JJYl2NkX55QpFtkqGSnY2ySCGI4hVZmdpo19mZ6OfDMRAFUASSYs+wiQAUEsDBBQAAAAIAI80mV1LEQj3kwAAABoBAAAYAAAAeGwvd29ya3NoZWV0cy9zaGVldDIueG1sXZBhCsMgDIWvUjzAoq7tGKSBDXuCnaAUYbLRgoq9/rSW1jV/THyP9xlxme3HvbX2hOuhBj8Q2nmpbMcEIxxT8xCs8h1zcQ7EEQIhjJv2LDXxr6msmelrJv3yNnqMI/SUMAgRCmlOfojMHSx3sCzC5Qks19vm0rT1PRXnXPTi5FIxweVVAtXt9XY8MSOh2BuO7/gBUEsBAhQDFAAAAAgAjzSZXZKXyEA6AAAATwAAAA8AAAAAAAAAAAAAAIABAAAAAHhsL3dvcmtib29rLnhtbFBLAQIUAxQAAAAIAI80mV2ExTLJRwAAAGAAAAAaAAAAAAAAAAAAAACAAWcAAAB4bC9fcmVscy93b3JrYm9vay54bWwucmVsc1BLAQIUAxQAAAAIAI80mV348dsqPwAAAGgAAAAUAAAAAAAAAAAAAACAAeYAAAB4bC9zaGFyZWRTdHJpbmdzLnhtbFBLAQIUAxQAAAAIAI80mV18q8tLPwAAAFsAAAANAAAAAAAAAAAAAACAAVcBAAB4bC9zdHlsZXMueG1sUEsBAhQDFAAAAAgAjzSZXVe4oAE6AAAAVQAAABgAAAAAAAAAAAAAAIABwQEAAHhsL3dvcmtzaGVldHMvc2hlZXQxLnhtbFBLAQIUAxQAAAAIAI80mV1LEQj3kwAAABoBAAAYAAAAAAAAAAAAAACAATECAAB4bC93b3Jrc2hlZXRzL3NoZWV0Mi54bWxQSwUGAAAAAAYABgCOAQAA+gIAAAAA";

it("a voz troca de embalagem sem perder nenhum pacote", () => {
  const { head, packets } = readWebm(bytes(WEBM));
  const ogg = webmToOgg(bytes(WEBM))!;
  const text = Buffer.from(ogg).toString("latin1");
  expect(text.startsWith("OggS")).toBe(true);
  expect(text.split("OggS")).toHaveLength(4);
  expect([text.includes("OpusHead"), text.includes("OpusTags")]).toEqual([true, true]);
  // A última página marca o fim e onde o som termina.
  const last = text.lastIndexOf("OggS");
  expect(ogg[last + 5]).toBe(4);
  const total = packets.reduce((sum, packet) => sum + opusSamples(packet), 0);
  expect(Number(new DataView(ogg.buffer).getBigUint64(last + 6, true))).toBe(total + (head![10] | (head![11] << 8)));
  expect(text.endsWith(Buffer.from(packets.at(-1)!).toString("latin1"))).toBe(true);
  expect(webmToOgg(new Uint8Array([1, 2, 3]))).toBeNull();
  expect(webmToOgg(bytes(WEBM).slice(0, 60))).toBeNull();
});

const lists: Lists = { stages: [{ id: "e2", name: "Em conversa" }], tags: [{ id: "t1", name: "Quente" }], members: [{ id: "m1", name: "Bia Teste" }] };
const check = (text: string) => { const [header, ...rows] = parseTable(text); return checkRows(rows, matchColumns(header), lists, "2026-12-26"); };

it("lê a aba certa do Excel, com data, telefone em número e texto partido", async () => {
  expect(await readXlsx(bytes(XLSX))).toEqual([["Nome", "Celular", "", "Data"], ["Bia & Cia", "5564999990001", "", "2026-12-15"]]);
  await expect(readXlsx(new Uint8Array(40))).rejects.toThrow(/xlsx ou .csv/);
});
it("o modelo é lido por inteiro, e a linha de exemplo não entra", () => {
  const [header, ...rows] = parseTable(template());
  expect(matchColumns(header)).not.toContain(null);
  expect(checkRows(rows, matchColumns(header), lists, "2026-12-26")[0].problems).toEqual(["É a linha de exemplo do modelo."]);
});
it("entende planilha de outro sistema e aponta o que falta", () => {
  const rows = check('Nome completo;Telefone;Empresa;Fonte;Mensalidade;Tags;Fase;Dono;Resultado;Criado em\n"Ana; Silva";(64) 99999-0001;"Pet\nBom";Meta Ads;1.990,00;Quente, Nova;em conversa;bia;Fechado;1/12/2026\nBeto;64 9999-0001;;;;;;;;\n;12;;;abc;;;;;31/02/2026');
  expect(rows[0]).toMatchObject({ line: 2, problems: [], notes: ["Etiqueta que não existe: Nova."], row: { contact: { name: "Ana; Silva", phone: "+5564999990001", business: "Pet\nBom" }, channel: "meta_ads", monthCents: 199000, tagIds: ["t1"], stageId: "e2", ownerId: "m1", status: "ganho", createdOn: "2026-12-01" } });
  expect(rows[1].problems).toEqual(["Repete a linha 2."]);
  expect(rows[2].problems).toHaveLength(4);
  expect(rows[2].row).toBeNull();
});
