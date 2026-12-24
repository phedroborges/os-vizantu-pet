import { notFound } from "next/navigation";
import { DemoSurveyForm } from "../../../relationship";
export const metadata = { title: "Pesquisa · Vizantu" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoSurveyForm token={(await params).token} />;
}
