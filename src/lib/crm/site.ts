/** Quem chamou. O sistema fica atrás de um proxy, que acrescenta o endereço de
 * verdade no fim da lista: os do começo a própria pessoa pode inventar. */
export function callerIp(request: Request): string | undefined {
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || request.headers.get("x-real-ip")?.trim();
  return ip && /^[\da-f.:]{3,45}$/i.test(ip) ? ip : undefined;
}

/** O endereço público por onde a pessoa abriu o sistema. Só serve se for https:
 * o serviço de WhatsApp não alcança o computador de ninguém. */
export function publicOrigin(request: Request): string | null {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  const https = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
  return https && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) ? `https://${host}` : null;
}
