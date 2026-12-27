import { exportEvidence, listEvidence } from "@/lib/service/evidence-route";
import { readEvidence } from "../local-month";

// Só no computador, com o arquivo local.
const local = async (req: Request) =>
  /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get("host") ?? "") &&
  req.headers.get("sec-fetch-site") === "same-origin" &&
  req.headers.get("x-vizantu") === "provas"
    ? readEvidence()
    : undefined;
export const GET = async (req: Request) => listEvidence(req, await local(req));
export const POST = async (req: Request) => exportEvidence(req, await local(req));
