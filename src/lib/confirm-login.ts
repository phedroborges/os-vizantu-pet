import { createClient } from "@supabase/supabase-js";

// Limite por conta e por processo, além dos limites do provedor.
const attempts = new Map<string, { until: number; count: number }>();
export async function confirmLogin(user: { id: string; email: string }, password: string) {
  const now = Date.now();
  for (const [id, entry] of attempts) if (entry.until <= now) attempts.delete(id);
  const bucket = attempts.get(user.id) ?? { until: now + 60000, count: 0 };
  if (bucket.count >= 5) return "limited";
  bucket.count++;
  attempts.set(user.id, bucket);
  // Cliente descartável. Nunca reutiliza os cookies da sessão do navegador.
  const verifier = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    },
  );
  const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (error?.status === 429) return "limited";
  if (error) return error.status === 400 || error.status === 401 ? "invalid" : "unavailable";
  if (!data.session) return "invalid";
  const { error: closeError } = await verifier.auth.signOut({ scope: "local" });
  if (closeError) return "unavailable";
  if (data.user?.id !== user.id) return "invalid";
  attempts.delete(user.id);
  return "confirmed";
}
