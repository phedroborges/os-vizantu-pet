// Os desenhos do CRM: um símbolo e uma cor para cada etapa, etiqueta, canal e
// tipo de atividade. O mesmo símbolo vale em todas as telas.
import {
  AtSign, BedDouble, CalendarCheck2, CheckSquare, CircleDollarSign, CircleHelp, Clock, ContactRound, Crown, FileText, Flag, Flame, Gift, Globe, Handshake, Heart, Hourglass, Inbox, Link2, type LucideIcon, Mail, MessagesSquare,
  PawPrint, Phone, QrCode, Repeat, Rocket, ScanSearch, Scissors, Signature, Snowflake, Star, Stethoscope, Store, Tag, Target, Telescope, TriangleAlert, Wallet, Zap,
} from "lucide-react";
import type { ReactNode, SVGProps } from "react";
import { ACTIVITIES, type Door } from "@/lib/crm/figures";
import type { LookColor, StageIconId, TagIconId } from "@/lib/crm/looks";
import { channelInfo, isChannel, type Channel } from "@/lib/crm/origin";
import type { ActivityKind, CrmStage, CrmTag } from "@/lib/crm/types";

const STAGE: Record<StageIconId, LucideIcon> = { entrada: Inbox, conversa: MessagesSquare, ligacao: Phone, reuniao: CalendarCheck2, diagnostico: ScanSearch, proposta: FileText, negociacao: Handshake, contrato: Signature, pagamento: Wallet, espera: Hourglass, foguete: Rocket, etapa: Flag };
const TAG: Record<TagIconId, LucideIcon> = { etiqueta: Tag, fogo: Flame, neve: Snowflake, estrela: Star, coroa: Crown, raio: Zap, relogio: Clock, alerta: TriangleAlert, dinheiro: CircleDollarSign, pata: PawPrint, loja: Store, saude: Stethoscope, tesoura: Scissors, hotel: BedDouble, presente: Gift, coracao: Heart, alvo: Target, maos: Handshake };

export function StageIcon({ icon, size = 15 }: { icon: StageIconId; size?: number }) { const Icon = STAGE[icon] ?? Flag; return <Icon size={size} aria-hidden />; }
export function TagIcon({ icon, size = 12 }: { icon: TagIconId; size?: number }) { const Icon = TAG[icon] ?? Tag; return <Icon size={size} aria-hidden />; }

// ---------- Marcas que o Lucide não desenha ----------
type Glyph = SVGProps<SVGSVGElement> & { size?: number };
const svg = ({ size = 16, ...rest }: Glyph, children: ReactNode) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden {...rest}>{children}</svg>;
export const WhatsappGlyph = (props: Glyph) => svg(props, <path fill="currentColor" d="M12.04 2C6.6 2 2.17 6.42 2.17 11.86c0 1.74.46 3.44 1.32 4.93L2 22l5.35-1.4a9.86 9.86 0 0 0 4.69 1.2c5.44 0 9.87-4.43 9.87-9.87A9.87 9.87 0 0 0 12.04 2Zm0 18.13c-1.5 0-2.97-.4-4.25-1.16l-.3-.18-3.17.83.85-3.09-.2-.32a8.17 8.17 0 0 1-1.26-4.35 8.2 8.2 0 1 1 8.33 8.27Zm4.5-6.14c-.25-.12-1.46-.72-1.68-.8-.23-.08-.4-.12-.56.13-.16.24-.64.8-.78.96-.14.17-.29.19-.53.06-.25-.12-1.04-.38-1.98-1.22a7.4 7.4 0 0 1-1.37-1.7c-.14-.25-.01-.38.11-.5.11-.12.25-.3.37-.44.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.57.13.16 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.53.6.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />);
const Instagram = (props: Glyph) => svg(props, <g stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5.4" /><circle cx="12" cy="12" r="4.1" /><circle cx="17.3" cy="6.7" r=".6" fill="currentColor" /></g>);
const Facebook = (props: Glyph) => svg(props, <path fill="currentColor" d="M13.6 21v-7.6h2.6l.4-3h-3V8.5c0-.87.24-1.46 1.5-1.46h1.6V4.36A21 21 0 0 0 14.4 4.2c-2.3 0-3.88 1.4-3.88 3.98v2.22H7.9v3h2.62V21h3.08Z" />);
const Meta = (props: Glyph) => svg(props, <path stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round" d="M12 9.6C10.5 7.3 9.2 6 7.4 6 4.7 6 2.6 9.8 2.6 13.8c0 2.5 1.1 4 2.9 4 1.9 0 3-1.7 4.7-4.6L12 10c1.5-2.4 2.9-4 4.7-4 2.7 0 4.7 3.9 4.7 7.8 0 2.5-1.1 4-2.9 4-1.9 0-3-1.6-4.7-4.5L12 9.6Z" />);
const Google = (props: Glyph) => svg(props, <path stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" d="M19.4 7A8.6 8.6 0 1 0 20.6 12H12.4" />);
const Tiktok = (props: Glyph) => svg(props, <path stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" d="M10.6 11.2a4 4 0 1 0 3.2 3.9V3.6c.3 2.7 2 4.5 4.9 4.8" />);

const CHANNEL: Record<Channel, [(props: { size?: number }) => ReactNode, LookColor]> = {
  meta_ads: [Meta, "blue"], google_ads: [Google, "green"], tiktok_ads: [Tiktok, "gray"], outro_ads: [(props) => <Target {...props} aria-hidden />, "red"],
  instagram: [Instagram, "pink"], facebook: [Facebook, "blue"], tiktok: [Tiktok, "gray"], google: [Google, "green"],
  site: [(props) => <Globe {...props} aria-hidden />, "violet"], whatsapp: [WhatsappGlyph, "green"], email: [(props) => <Mail {...props} aria-hidden />, "amber"], indicacao: [(props) => <Handshake {...props} aria-hidden />, "orange"],
  prospeccao: [(props) => <Telescope {...props} aria-hidden />, "teal"], reativacao: [(props) => <Repeat {...props} aria-hidden />, "orange"], evento: [(props) => <QrCode {...props} aria-hidden />, "brown"], outro: [(props) => <Link2 {...props} aria-hidden />, "gray"], direto: [(props) => <CircleHelp {...props} aria-hidden />, "gray"],
};
const channelOf = (id: string) => CHANNEL[isChannel(id) ? id : "direto"];
/** Só o símbolo, na cor do texto. */
export function ChannelGlyph({ id, size = 14 }: { id: Channel; size?: number }) { const Icon = CHANNEL[id][0]; return <Icon size={size} />; }
/** O símbolo do canal em um quadradinho com a cor dele. */
export function ChannelMark({ id, size = 26 }: { id: string; size?: number }) {
  const [Icon, color] = channelOf(id);
  return <span className="crm-mark" data-look={color} style={{ width: size, height: size }}><Icon size={Math.round(size * 0.58)} /></span>;
}
/** O canal em uma linha: símbolo, nome e se foi anúncio. */
export const ChannelTag = ({ id }: { id: string }) => <span className="crm-channel"><ChannelMark id={id} size={20} />{channelInfo(id).short}</span>;

/** O canal como etiqueta pequena, igual às do cartão do calendário. */
export function ChannelMini({ id }: { id: string }) {
  const [Icon, color] = channelOf(id);
  return <span className="crm-mini" data-look={color} title={`Veio de: ${channelInfo(id).label}`}><Icon size={10} />{channelInfo(id).short.replace(/^Anúncio (.+)/, "$1 Ads").replace("Busca ", "")}</span>;
}

export const LINK_CHANNEL: Record<string, Channel> = { meta: "meta_ads", google: "google_ads", tiktok: "tiktok_ads", instagram: "instagram", "tiktok-bio": "tiktok", whatsapp: "whatsapp", email: "email", indicacao: "indicacao", evento: "evento" };

const DOORS: Record<Door, [(props: { size?: number }) => ReactNode, string, LookColor]> = {
  site: [(props) => <Globe {...props} aria-hidden />, "Formulário do site", "violet"], whatsapp: [WhatsappGlyph, "Direto no WhatsApp", "green"], manual: [(props) => <ContactRound {...props} aria-hidden />, "Cadastro da equipe", "gray"],
};
export const doorLabel = (id: Door) => DOORS[id][1];
export function DoorMark({ id, size = 30 }: { id: Door; size?: number }) { const [Icon, , color] = DOORS[id]; return <span className="crm-mark" data-look={color} style={{ width: size, height: size }}><Icon size={Math.round(size * 0.56)} /></span>; }

const KIND: Record<ActivityKind, [(props: { size?: number }) => ReactNode, LookColor]> = {
  whatsapp: [WhatsappGlyph, "green"], ligacao: [(props) => <Phone {...props} aria-hidden />, "blue"], reuniao: [(props) => <CalendarCheck2 {...props} aria-hidden />, "violet"], email: [(props) => <AtSign {...props} aria-hidden />, "amber"], tarefa: [(props) => <CheckSquare {...props} aria-hidden />, "gray"],
};
export const kindLabel = (kind: ActivityKind) => ACTIVITIES.find((item) => item.id === kind)?.label ?? "Tarefa";
export const kindColor = (kind: ActivityKind): LookColor => KIND[kind]?.[1] ?? "gray";
export function KindIcon({ kind, size = 16 }: { kind: ActivityKind; size?: number }) { const Icon = (KIND[kind] ?? KIND.tarefa)[0]; return <><Icon size={size} /><span className="sr-only">{kindLabel(kind)}: </span></>; }
export const KindMark = ({ kind, size = 30 }: { kind: ActivityKind; size?: number }) => <span className="crm-mark" data-look={kindColor(kind)} style={{ width: size, height: size }}><KindIcon kind={kind} size={Math.round(size * 0.52)} /></span>;

export const StagePill = ({ stage }: { stage: Pick<CrmStage, "name" | "color" | "icon"> }) => <span className="crm-pill" data-look={stage.color}><StageIcon icon={stage.icon} size={13} /><span>{stage.name}</span></span>;
export const TagPill = ({ tag }: { tag: Pick<CrmTag, "name" | "color" | "icon"> }) => <span className="crm-pill crm-tag" data-look={tag.color}><TagIcon icon={tag.icon} size={11} /><span>{tag.name}</span></span>;
