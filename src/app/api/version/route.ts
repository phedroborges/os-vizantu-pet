import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// O nome que o Next dá a cada build. Não diz nada sobre o sistema: só muda.
let version = "";
export function GET() {
  if (!version) {
    try { version = readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim(); } catch { version = "local"; }
  }
  return NextResponse.json({ version }, { headers: { "Cache-Control": "no-store" } });
}
