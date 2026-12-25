// Planos e tarefas da prévia valem para todas as abas. No sessionStorage, o que
// foi criado em uma aba não existia na outra, e parecia trabalho perdido.
const SHARED = /^(demo-tasks-|demo-plans-|os-packages-|demo-notices-|demo-whats-|demo-surveys-|demo-knowledge-|demo-crm-)/;

export function readDemo<T>(key: string, fallback: T): T {
  try {
    const text = SHARED.test(key)
      ? (localStorage.getItem(key) ?? sessionStorage.getItem(key))
      : sessionStorage.getItem(key);
    return JSON.parse(text || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeDemo(key: string, value: unknown) {
  const text = JSON.stringify(value);
  if (!SHARED.test(key)) return sessionStorage.setItem(key, text);
  try {
    localStorage.setItem(key, text);
  } catch {
    sessionStorage.setItem(key, text);
  }
}

/** A simulação é refeita a cada dia: a do dia anterior só ocuparia espaço. */
export function dropOldDemo(day: string) {
  for (const key of Object.keys(localStorage)) if (SHARED.test(key) && !key.includes(day)) localStorage.removeItem(key);
}
