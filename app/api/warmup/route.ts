import { getWarmupStatus, warmup } from "@/lib/executor";

export const maxDuration = 30;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const wait = searchParams.get("wait") !== "0";

  const pending = warmup();
  const status = wait ? await pending : getWarmupStatus();

  return Response.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
