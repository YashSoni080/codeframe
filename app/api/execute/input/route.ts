import { sendSessionInput } from "@/lib/executor";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; data?: unknown } | null;
  if (!body || typeof body.id !== "string" || typeof body.data !== "string") {
    return Response.json({ ok: false, error: "Invalid input payload." }, { status: 400 });
  }
  const ok = sendSessionInput(body.id, body.data);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
