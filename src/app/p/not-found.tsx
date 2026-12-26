import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Pesquisa indisponível · Vizantu" };

// Quem chega aqui é de fora: não há para onde mandar a pessoa, só o que fazer.
export default function NotFound() {
  return <AuthShell client title="Esta pesquisa não está disponível" subtitle="O link pode ter mudado. Peça um novo para a equipe da Vizantu." />;
}
