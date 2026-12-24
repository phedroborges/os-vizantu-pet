import { notFound } from "next/navigation";
import { DemoWorkspace } from "../workspace";
export const metadata = { title: "Projetos · Vizantu OS" };
export default function Projects() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoWorkspace area="projetos" />;
}
