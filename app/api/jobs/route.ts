import { GET as getData } from "../data/route";

export const maxDuration = 300;

// The backlog shares the same refresh, fallback and freshness headers as reports.
export async function GET(req: Request) {
  const url = new URL(req.url);
  url.searchParams.set("company", "1");
  url.searchParams.set("stage", "Pending");
  return getData(new Request(url, { headers: req.headers }));
}
