import { googleReady } from "@/lib/google/oauth";
import { LoginForm } from "./form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <LoginForm google={googleReady()} next={next} error={error} />;
}
