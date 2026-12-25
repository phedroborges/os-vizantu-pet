import { canEnter } from "../launch";
import { createClient } from "../supabase/server-client";
import { getSupabase } from "../supabase-client";

/** Entra com a conta do Google de um membro que já existe. Nunca cria conta: quem
 * não está na lista de membros, ativo e com o mesmo e-mail, fica de fora. */
export async function signInWithGoogle(email: string): Promise<boolean> {
  const wanted = email.trim().toLowerCase();
  if (!wanted || !canEnter(wanted)) return false;
  const db = getSupabase();
  const { data: members, error } = await db.from("members").select("id, email").eq("active", true);
  if (error) throw new Error(error.message);
  const member = members.find((item) => item.email?.trim().toLowerCase() === wanted);
  if (!member) return false;
  // O login é outro cadastro. Pedir o acesso de um e-mail que não existe lá criaria um novo.
  const { data: login, error: unread } = await db.auth.admin.getUserById(member.id);
  if (unread && unread.status !== 404) throw new Error(unread.message);
  if (login.user?.email?.toLowerCase() !== wanted) return false;
  const { data: pass, error: refused } = await db.auth.admin.generateLink({ type: "magiclink", email: login.user.email! });
  if (refused) throw new Error(refused.message);
  // Grava a sessão nos cookies, como o login por senha.
  const { error: failed } = await (await createClient()).auth.verifyOtp({ type: "magiclink", token_hash: pass.properties.hashed_token });
  if (failed) throw new Error(failed.message);
  return true;
}
