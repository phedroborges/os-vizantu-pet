import { parseAiRequest } from "@/lib/ai/chat";
import { answer, isLocalPreview, localStatus } from "@/lib/ai/claude-local";

export const dynamic = "force-dynamic";
const closed = () => new Response(null, { status: 404 });

export async function GET(request: Request) {
  return isLocalPreview(request) ? Response.json(await localStatus(), { headers: { "Cache-Control": "no-store" } }) : closed();
}

export async function POST(request: Request) {
  if (!isLocalPreview(request)) return closed();
  const input = parseAiRequest(await request.json().catch(() => null));
  if (typeof input === "string") return Response.json({ error: input }, { status: 400 });
  return new Response(answer(input, request.signal), { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
