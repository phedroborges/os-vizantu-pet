import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Relatório indisponível · Vizantu" };

// Quem chega aqui é de fora: não há para onde mandar a pessoa, só o que fazer.
export default function NotFound() {
  return <AuthShell client title="Este relatório não está mais aqui" subtitle="O link pode ter expirado ou sido trocado. Peça um novo para a equipe da Vizantu." />;
}
