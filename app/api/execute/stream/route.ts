import { createInteractiveSession } from "@/lib/executor";

export const maxDuration = 300;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return createInteractiveSession(body);
}
