import { notFound } from "next/navigation";
import { listDriveMedia } from "@/lib/drive-media";
import { DemoPortal, type PreviewMaterial } from "../../demo";

// Só na prévia local: pastas reais do Drive para ver o portal com arte e vídeo de
// verdade. Os endereços ficam no .env.local; sem eles, valem as artes de exemplo.
async function previewMaterial(link?: string): Promise<PreviewMaterial | undefined> {
  const files = (link ? await listDriveMedia(link) : []).map((file) =>
    file.kind === "video" ? { ...file, stream: `/design-system/os/planos/video?id=${file.id}` } : file,
  );
  return link && files.length ? { link, files } : undefined;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const [carousel, video, art] = await Promise.all([
    previewMaterial(process.env.PREVIEW_DRIVE_CARROSSEL),
    previewMaterial(process.env.PREVIEW_DRIVE_VIDEO),
    previewMaterial(process.env.PREVIEW_DRIVE_ARTE),
  ]);
  return <DemoPortal id={(await params).id} material={{ carousel, video, art }} />;
}
