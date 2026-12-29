// Equipe, formatos e canais fictícios que todas as telas da prévia compartilham.
import type { Member, StatusColor, Tag } from "@/lib/types";
import { DEFAULT_STATUS_COLORS, TASK_STATUSES } from "@/lib/types";

const AGORA = "2026-09-04T12:00:00.000Z";

export const MEMBROS: Member[] = [
  { id: "m1", name: "Cynthia Almeida", email: "cynthia@vizantu.com.br", role: "social_media", aiEnabled: true, active: true, avatarUrl: "/demo/avatares/cynthia.svg", createdAt: AGORA, updatedAt: AGORA },
  { id: "m2", name: "Erika Iorrana", email: "erika@vizantu.com.br", role: "diretor_criativo", aiEnabled: true, active: true, avatarUrl: "/demo/avatares/erika.svg", createdAt: AGORA, updatedAt: AGORA },
  { id: "m5", name: "Davi Moreira", email: "davi@vizantu.example", role: "diretor_criativo", aiEnabled: false, active: true, createdAt: AGORA, updatedAt: AGORA },
  { id: "m3", name: "Luis Fontes", email: "luis@vizantu.com.br", role: "gestor", aiEnabled: false, active: true, avatarUrl: "/demo/avatares/luis.svg", createdAt: AGORA, updatedAt: AGORA },
  { id: "m4", name: "Phedro Borges", email: "phedro@vizantu.com.br", role: "dono", aiEnabled: true, active: true, avatarUrl: "/demo/avatares/phedro.svg", createdAt: AGORA, updatedAt: AGORA },
];

export const FORMATOS: Tag[] = [
  { id: "f1", kind: "formato", label: "Reels", createdAt: AGORA },
  { id: "f5", kind: "formato", label: "Vídeo longo", createdAt: AGORA },
  { id: "f2", kind: "formato", label: "Carrossel", createdAt: AGORA },
  { id: "f4", kind: "formato", label: "Stories", createdAt: AGORA },
  { id: "f3", kind: "formato", label: "Estático", createdAt: AGORA },
  { id: "f6", kind: "formato", label: "Impresso", createdAt: AGORA },
  { id: "f7", kind: "formato", label: "Apresentação", createdAt: AGORA },
];

export const CANAIS: Tag[] = [
  { id: "c1", kind: "canal", label: "Instagram", createdAt: AGORA },
  { id: "c2", kind: "canal", label: "TikTok", createdAt: AGORA },
];

export const CATEGORIAS: Tag[] = ["Educativo", "Bastidores", "Oferta", "Prova social"].map((label, i) => ({ id: `cat${i + 1}`, kind: "categoria", label, createdAt: AGORA }));

export const CORES_STATUS: StatusColor[] = TASK_STATUSES.map((s) => ({ status: s.value, color: DEFAULT_STATUS_COLORS[s.value] }));

export const USUARIO = {
  id: "m4", name: "Phedro Borges", email: "phedro@vizantu.com.br", avatarUrl: "/demo/avatares/phedro.svg",
  role: "dono" as const, aiEnabled: false, active: true,
  accessibleProjectIds: "all" as const, accessibleListKinds: "all" as const,
};
