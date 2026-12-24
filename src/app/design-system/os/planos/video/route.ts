import { streamDriveVideo } from "@/lib/drive-media";

// Só na prévia local: toca o vídeo da pasta escolhida no .env.local.
export async function GET(request: Request) {
  const link = process.env.PREVIEW_DRIVE_VIDEO;
  if (process.env.NODE_ENV !== "development" || !link) return new Response(null, { status: 404 });
  return streamDriveVideo(link, new URL(request.url).searchParams.get("id") || "", request);
}
