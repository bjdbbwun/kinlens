import type { VercelRequest, VercelResponse } from "@vercel/node";
// The Vite preset compiles this file as ESM, so relative imports carry the
// .js extension; without it Node cannot resolve them and every call fails
// with FUNCTION_INVOCATION_FAILED.
import { createApiApp } from "../app.js";

// One Express app per instance, built once and reused by the invocations that
// land on it. Vercel parses the JSON body before the function runs, so the app
// is created with parseJson: false; parsing twice would hang the request.
const app = createApiApp({ parseJson: false });

export default function handler(req: VercelRequest, res: VercelResponse) {
  // Express is itself a (req, res) handler, and the routes only use the parts of
  // the request and response that Vercel's objects provide: body, query,
  // headers, status(), json(), setHeader() and sendStatus().
  return (app as unknown as (request: VercelRequest, response: VercelResponse) => void)(req, res);
}
