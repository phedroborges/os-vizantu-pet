// O desenho de cada formato e canal. Vale igual na lista, na tarefa, nos
// menus, no filtro e no calendário.
import { Image as ImageIcon, Layers, Mail, Megaphone, MonitorPlay, Radio, Shapes, Smartphone, Tag, Video } from "lucide-react";
import { ChannelGlyph } from "@/components/crm-icons";
import type { Channel } from "@/lib/crm/origin";
import type { TagKind } from "@/lib/types";

export function formatMeta(label = "") {
  if (/carrossel/i.test(label)) return { label: "Carrossel", tone: "blue", Icon: Layers };
  if (/estát|estatic|imagem/i.test(label)) return { label: "Estático", tone: "green", Icon: ImageIcon };
  if (/stor/i.test(label)) return { label: "Stories", tone: "pink", Icon: Smartphone };
  if (/anún|anunc|ads?/i.test(label)) return { label: "Anúncio", tone: "amber", Icon: Megaphone };
  if (/reel|vídeo|video/i.test(label)) return { label: "Reels", tone: "violet", Icon: Video };
  return { label: label || "Conteúdo", tone: "slate", Icon: ImageIcon };
}

const CHANNELS: [RegExp, Channel][] = [
  [/insta/i, "instagram"],
  [/tik ?tok/i, "tiktok"],
  [/face/i, "facebook"],
  [/whats/i, "whatsapp"],
  [/google/i, "google"],
  [/site|blog/i, "site"],
];

export function TagGlyph({ kind, label = "", size = 14 }: { kind: TagKind; label?: string; size?: number }) {
  if (kind === "formato") {
    const { Icon, tone } = formatMeta(label);
    // Formato criado pela equipe, sem desenho próprio.
    return tone === "slate" ? <Shapes size={size} aria-hidden /> : <Icon size={size} aria-hidden />;
  }
  if (kind !== "canal") return <Tag size={size} aria-hidden />;
  const known = CHANNELS.find(([name]) => name.test(label));
  if (known) return <ChannelGlyph id={known[1]} size={size} />;
  const Icon = /you ?tube/i.test(label) ? MonitorPlay : /mail/i.test(label) ? Mail : Radio;
  return <Icon size={size} aria-hidden />;
}
