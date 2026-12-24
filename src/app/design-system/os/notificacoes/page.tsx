import { notFound } from "next/navigation";
import { DemoRelationship } from "../relationship";
export const metadata = { title: "Notificações · Vizantu OS" };
export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoRelationship area="notificacoes" />;
}
