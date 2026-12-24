import Image from "next/image";

// A porta de entrada. Quem trabalha aqui encontra a turma toda; quem é cliente e
// abriu um link que não vale mais encontra só o dálmata, que já o recebe no painel.
const TEAM = ["caramelo", "dalmata", "pitbull"];

export function AuthShell({ title, subtitle, client = false, children }: { title: string; subtitle: string; client?: boolean; children?: React.ReactNode }) {
  return (
    <div className="os-shell au-root" data-client={client || undefined}>
      <div className="au-stage">
        <Image src="/brand/vizantu-pdf-branca.png" width={1400} height={273} alt="Vizantu" className="au-logo" priority />
        {client ? null : <p className="au-line">A equipe já está te esperando.</p>}
        <div className="au-dogs" aria-hidden="true">
          {(client ? ["dalmata"] : TEAM).map((dog) => <Image key={dog} src={`/os/${dog}-p.webp`} width={440} height={630} alt="" priority unoptimized />)}
        </div>
      </div>
      <main className="au-side">
        <div className="au-box">
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
