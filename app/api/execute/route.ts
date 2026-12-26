import { executeRequest } from "@/lib/executor";

export const maxDuration = 30;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return executeRequest(body);
}
