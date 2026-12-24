/** O fetch que as telas usam. A prévia local passa um simulado no lugar. */
export type SendRequest = (url: string, init?: RequestInit) => Promise<Response>;
export const sendRequest: SendRequest = (url, init) => fetch(url, init);

export const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
