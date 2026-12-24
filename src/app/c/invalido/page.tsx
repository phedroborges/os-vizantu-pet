import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Link inválido · Vizantu" };

export default async function InvalidTokenPage({ searchParams }: { searchParams: Promise<{ motivo?: string }> }) {
  return (await searchParams).motivo === "config" ? (
    <AuthShell
      client
      title="Não conseguimos abrir seu painel agora"
      subtitle="O problema é nosso, não seu. Tente de novo em alguns minutos."
    />
  ) : (
    <AuthShell
      client
      title="Este link não vale mais"
      subtitle="Ele pode ter expirado ou sido trocado. Peça um novo link para a equipe da Vizantu."
    />
  );
}
