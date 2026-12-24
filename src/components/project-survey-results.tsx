"use client";

import { FileQuestion } from "lucide-react";
import { useState } from "react";
import { ManagementTitle, ManagementEmpty } from "./project-management";
import { SurveyAnswers } from "./survey-answers";
import type { Survey } from "@/lib/types";

export function ProjectSurveyResults({
  surveys,
  nps = null,
  count = 0,
}: {
  surveys: Survey[];
  nps?: number | null;
  count?: number;
}) {
  const [selectedId, setSelectedId] = useState(surveys[0]?.id || "");
  const selected = surveys.find((survey) => survey.id === selectedId);

  return (
    <section className="mg-paper">
      <ManagementTitle title="Pesquisas" description="Formulários e respostas deste cliente.">
        {nps !== null && (
          <span className="mg-badge">
            NPS {nps} · {count} {count === 1 ? "resposta" : "respostas"}
          </span>
        )}
      </ManagementTitle>
      {selected ? (
        <div className="mg-library">
          <nav aria-label="Formulários">
            {surveys.map((s) => (
              <button
                aria-current={s.id === selectedId ? "true" : undefined}
                key={s.id}
                onClick={() => setSelectedId(s.id)}
              >
                <FileQuestion size={18} />
                <strong>{s.title}</strong>
                <small>
                  {s.questions.length} perguntas · {s.responses.length}{" "}
                  {s.responses.length === 1 ? "resposta" : "respostas"}
                </small>
                <span className="mg-badge" data-good={s.status === "published"}>
                  {s.status === "published" ? "Aberta" : s.status === "closed" ? "Encerrada" : "Rascunho"}
                </span>
              </button>
            ))}
          </nav>
          <div className="mg-answers">
            <h3>{selected.title}</h3>
            <p>{selected.description}</p>
            <SurveyAnswers key={selected.id} survey={selected} />
          </div>
        </div>
      ) : (
        <ManagementEmpty
          icon={FileQuestion}
          title="Nenhuma pesquisa vinculada"
          detail="No módulo Pesquisas, selecione o projeto ao criar o formulário."
        />
      )}
    </section>
  );
}
