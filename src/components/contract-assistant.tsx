"use client";

import { ArrowUp, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { InlineNotes } from "@/components/project-controls";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";
import type { Contract } from "@/lib/types";

type Message = { id: string; role: "user" | "assistant"; text: string };

// Quem renderiza passa key={contract.id}: trocar de contrato REMONTA o painel
// e a conversa começa limpa. O histórico falava de um documento que não está
// mais na tela, e responder sobre o contrato errado é pior que recomeçar.

// O que mais se pede num contrato. A primeira pergunta é sempre a mais difícil
// de formular, então ela já vem escrita.
const IDEAS = [
  "Deixa esse contrato escalonado: 3 meses a 2 mil, 3 meses a 2500 e 6 meses a 3 mil",
  "Confere se tem alguma cláusula que me deixa exposto",
  "Aumenta o aviso prévio de rescisão para 60 dias",
  "Resume em 5 linhas o que esse contrato obriga a Vizantu a entregar",
];

export function ContractAssistant({ contract, request, before, onContractUpdated }: { contract: Contract; request: SendRequest; before: () => Promise<boolean>; onContractUpdated: (contract: Contract) => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  async function send(question: string) {
    const clean = question.trim();
    if (!clean || busy) return;
    const history: Message[] = [...messages, { id: crypto.randomUUID(), role: "user", text: clean }];
    setMessages(history);
    setText("");
    setBusy(true);
    setError("");
    try {
      // A IA lê o contrato gravado: o que ainda está na fila vai primeiro.
      if (!(await before())) throw new Error();
      const response = await request(`/api/contracts/${contract.id}/assistant`, jsonBody("POST", { messages: history.map((item) => ({ role: item.role, content: item.text })) }));
      if (!response.ok) return setError(await responseError(response, "falar com a IA do contrato"));
      const result = await response.json();
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: result.message || "" }]);
      if (result.contract) onContractUpdated(result.contract);
    } catch {
      setError(networkError("falar com a IA do contrato"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mg-paper ct-assistant">
      <header>
        <Sparkles size={19} />
        <div>
          <h2>Peça uma mudança</h2>
          <p>A IA lê este contrato inteiro e mexe direto nele. Confira o texto antes de mandar para o cliente.</p>
        </div>
      </header>
      {messages.length ? (
        <div className="ct-thread" role="log">
          {messages.map((message) => <p key={message.id} data-role={message.role}>{message.text}</p>)}
          {busy ? <p data-role="assistant">Lendo o contrato…</p> : null}
          <div ref={end} />
        </div>
      ) : (
        <div className="ct-ideas">
          {IDEAS.map((idea) => <button key={idea} type="button" onClick={() => send(idea)}>{idea}</button>)}
        </div>
      )}
      {error ? <p role="alert">{error}</p> : null}
      <form className="ct-ask" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <div className="mg-field">
          <InlineNotes
            aria-label="Pedido para a IA"
            placeholder="Escreva o que mudar ou o que quer saber"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
          />
        </div>
        <button type="submit" className="os-new" aria-label="Enviar pedido" disabled={busy || !text.trim()}><ArrowUp size={17} /></button>
      </form>
    </section>
  );
}
