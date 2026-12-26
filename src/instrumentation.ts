// O Next chama register() uma vez por processo de servidor, na subida. É o
// único gancho que roda tanto em `next start` quanto no standalone do Docker,
// que é como este app é servido.
export async function register(): Promise<void> {
  if (process.env.NODE_ENV === "development" && process.env.VIZANTU_PREVIEW === "1") return;
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Mensagem que alguém agendou no CRM. O sistema antigo não tem CRM, então vale
  // também em teste. Na máquina de quem programa, nunca: o número é o de verdade.
  if (process.env.NODE_ENV === "production") {
    (await import("./lib/crm/storage")).scheduleCrmMessages();
    // A agenda do CRM no Google de quem conectou.
    (await import("./lib/google/calendar")).scheduleCalendars();
    // As conversas dos clientes no Tintim, só leitura.
    (await import("./lib/service/tintim")).scheduleService();
  }
  // Em teste, quem cuida das rotinas é o sistema antigo, que usa o mesmo banco.
  const { inTest } = await import("./lib/launch");
  if (inTest()) return;
  const { agendarVarreduraDeAtrasos } = await import("./lib/overdue-scheduler");
  agendarVarreduraDeAtrasos();
  // Fila do WhatsApp, lembretes de aprovação e prazo. Sem as credenciais do
  // serviço, não faz nada.
  const { agendarWhatsapp } = await import("./lib/whatsapp/service");
  agendarWhatsapp();
}
