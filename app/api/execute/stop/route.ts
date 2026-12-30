import { stopSession } from "@/lib/executor";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || typeof body.id !== "string") {
    return Response.json({ ok: false, error: "Invalid session id." }, { status: 400 });
  }
  const ok = stopSession(body.id);
  return Response.json({ ok });
}
