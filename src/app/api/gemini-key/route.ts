// Tells Settings whether a Gemini key works. Reads the model's description,
// which needs a valid key but draws on no generation quota.

import { NextResponse } from "next/server";
import { auth, isAllowedEmail } from "@/auth";
import { GEMINI_API, GEMINI_MODEL, isKeyRefusal, looksLikeKey } from "@/lib/geminiApi";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const session = await auth();
  if (!isAllowedEmail(session?.user?.email)) {
    return NextResponse.json({ error: "signed-out" }, { status: 401 });
  }
  const key = req.headers.get("x-gemini-key") ?? "";
  if (!looksLikeKey(key)) return NextResponse.json({ result: "rejected" });
  try {
    const res = await fetch(`${GEMINI_API}/${GEMINI_MODEL}`, {
      headers: { "x-goog-api-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    // 429 means the key is real and merely busy
    if (res.ok || res.status === 429) return NextResponse.json({ result: "ok" });
    const refused = isKeyRefusal(res.status, await res.text().catch(() => ""));
    return NextResponse.json({ result: refused ? "rejected" : "unknown" });
  } catch {
    return NextResponse.json({ result: "unknown" });
  }
}
