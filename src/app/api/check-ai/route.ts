// Second opinion: a different model compares a finished answer with the chart
// data it was written from.

import { NextResponse } from "next/server";
import type { z } from "zod";
import { auth, isAllowedEmail } from "@/auth";
import { CheckSchema } from "@/lib/aiSchema";
import { CHECK_PROMPT, CHECK_SCHEMA, readCheck } from "@/lib/answerCheck";
import { chartBlock } from "@/lib/chartBlock";
import { CHECK_ATTEMPTS, firstResponding, GEMINI_API, geminiKeysFor } from "@/lib/geminiApi";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await auth();
  if (!isAllowedEmail(session?.user?.email)) {
    return NextResponse.json({ error: "signed-out" }, { status: 401 });
  }
  let body: z.infer<typeof CheckSchema>;
  try {
    body = CheckSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "invalid-request" }, { status: 400 });
  }

  const source = [
    chartBlock(body.kundli, body.partner ? "PERSON A (the user)" : "NATIVE"),
    ...(body.partner ? ["", chartBlock(body.partner, "PERSON B (the partner)")] : []),
    "",
    "=== QUESTION AND PRE-COMPUTED TABLES ===",
    body.question,
  ].join("\n");
  const payload = JSON.stringify({
    system_instruction: { parts: [{ text: CHECK_PROMPT(body.lang) }] },
    contents: [{ parts: [{ text: `=== SOURCE ===\n${source}\n\n=== READING ===\n${body.answer}` }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: CHECK_SCHEMA,
    },
  });

  // Never let a model mark its own work
  let attempts = CHECK_ATTEMPTS.filter((a) => a.model !== body.model);
  const deadline = Date.now() + 52_000;
  for (const { key } of geminiKeysFor(req)) {
    while (attempts.length) {
      const hit = await firstResponding(attempts, req.signal, deadline, (model, signal) =>
        fetch(`${GEMINI_API}/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: payload,
          signal,
        })
      );
      if (!hit?.res.ok) break; // this key is refused or spent, or nothing answers
      const reply = await hit.res.json().catch(() => null);
      const parts: { text?: string; thought?: boolean }[] = reply?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      const check = readCheck(text, body.answer, source, hit.model, body.lang);
      if (check) return NextResponse.json(check);
      attempts = attempts.filter((a) => a.model !== hit.model); // garbled: ask another
    }
  }
  return NextResponse.json({ error: "check-unavailable" }, { status: 503 });
}
