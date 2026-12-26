import { redirect } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "./current-user";
import { podeVer, telaInicial, type AppArea } from "./permissions";

// Esconder o item do menu não é proteger a tela — quem souber a URL entra do
// mesmo jeito. Cada página do app começa por aqui, e quem não deveria estar
// nela volta para a sua própria tela inicial, não para uma que ela também não
// pode ver.
export async function requirePageAccess(area: AppArea): Promise<CurrentUser> {
  const user = await getCurrentUser();
  // Chegou aqui com sessão aberta (o proxy já barrou quem não tem): a conta foi
  // desligada. O motivo no endereço faz o proxy encerrar a sessão, senão o login
  // e a página jogariam a pessoa de um lado para o outro.
  if (!user) redirect("/login?error=inativo");
  if (!podeVer(user.role, area)) redirect(telaInicial(user.role));
  return user;
}
