import { readFile } from "node:fs/promises";
import { dataFile, readMediaIndex } from "../../local-month";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const match = /^([a-z0-9_-]+)\.(jpg|mp4)$/.exec(file);
  const missing = () => new Response(null, { status: 404 });
  if (!match || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(request.url).hostname)) return missing();
  const index = await readMediaIndex();
  const video = match[2] === "mp4";
  if (!index?.items.some((item) => item.key === match[1] && (!video || item.video))) return missing();

  try {
    const bytes = new Uint8Array(await readFile(dataFile() + ".midias/" + file));
    const headers = new Headers({
      "Content-Type": video ? "video/mp4" : "image/jpeg",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Accept-Ranges": "bytes",
    });
    const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
    if (!range) return new Response(bytes, { headers });
    const start = Number(range[1]);
    const end = Math.min(Number(range[2] || bytes.length - 1), bytes.length - 1);
    if (start > end)
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + bytes.length } });
    headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
    return new Response(bytes.subarray(start, end + 1), { status: 206, headers });
  } catch {
    return missing();
  }
}
