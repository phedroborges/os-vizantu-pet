"use client";
export default function PlanError({ reset }: { reset: () => void }) {
  return (
    <main className="pl-empty" role="alert">
      <h1>Não foi possível abrir os planos.</h1>
      <button type="button" className="os-new" onClick={reset}>Tentar novamente</button>
    </main>
  );
}
