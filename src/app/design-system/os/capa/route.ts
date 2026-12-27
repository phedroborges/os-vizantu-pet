import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { coverInput } from "@/lib/results/cover-input";
import { localPreviews, readLocalMonth, savedCoverPath } from "../local-month";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || request.headers.get("origin") !== url.origin)
    return new Response(null, { status: 403 });
  const month = await readLocalMonth();
  if (!month?.traffic) return new Response(null, { status: 404 });
  const data = await coverInput(request, localPreviews(month));
  if (!data) return new Response(null, { status: 400 });
  const file = savedCoverPath(month.name, data.key);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, Buffer.from(data.poster.split(",")[1], "base64"), { mode: 0o600 });
  return new Response(null, { status: 204 });
}
