"use client";

// Kundli Milan: pick two saved profiles. The score and a plain verdict come
// first, then the checks behind it, the AI reading of both full charts, and
// the 36-guna Ashtakoota table.

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/AppShell";
import { Notice, PageHeader, PageLoading, SectionTitle } from "@/components/ui";
import { AiReading } from "@/components/ai/AiReading";
import { useL } from "@/components/ai/useL";
import { useQuery } from "@/components/ai/useQuery";
import type { StreamIo } from "@/components/ai/useStream";
import { db } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { getKundli } from "@/lib/kundliCache";
import { readingKey, readingVersion } from "@/lib/readings";
import { matchKundlis, KOOTA_INFO, moonInput, type MatchResult } from "@/lib/astro/matching";
import type { Kundli, StoredProfile } from "@/lib/astro/types";
import { callAi, type AiConfig } from "@/lib/aiClient";
import { nakshatraName, signName } from "@/lib/format";

export default function MatchPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoading />}>
        <Match />
      </Suspense>
    </AppShell>
  );
}

function safeKundli(p: StoredProfile | undefined): Kundli | null {
  if (!p) return null;
  try {
    return getKundli(p);
  } catch {
    return null;
  }
}

function Match() {
  const L = useL();
  const [params, setQuery] = useQuery();
  const profiles = useLiveQuery(() => db.profiles.orderBy("name").toArray(), []);

  if (!profiles) return <PageLoading />;

  // Only ids that exist, and never the same person twice
  const groom = profiles.find((p) => p.id === Number(params.get("groom")));
  const bride = profiles.find((p) => p.id === Number(params.get("bride")) && p.id !== groom?.id);

  const select = (key: "groom" | "bride", label: string, value?: number, other?: number) => (
    <label className="block flex-1">
      <span className="mb-1 block text-xs text-(--color-ink-soft)">{label}</span>
      <select className="field" value={value ?? ""} onChange={(e) => setQuery({ [key]: e.target.value || null })}>
        <option value="">{L("Choose a profile", "प्रोफ़ाइल चुनें")}</option>
        {profiles.map((p) => (
          <option key={p.id} value={p.id} disabled={p.id === other}>
            {p.name} · {p.localDateTime.slice(0, 10)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title={L("Kundli Milan", "कुंडली मिलान")}
        sub={L("How well two charts suit each other for marriage.", "विवाह के लिए दो कुंडलियों का मेल।")}
      />

      {profiles.length < 2 ? (
        <div className="card p-6 text-center">
          <p className="text-sm">
            {L("Matching needs two saved kundlis.", "मिलान के लिए दो सहेजी कुंडलियाँ चाहिए।")}
          </p>
          <Link href="/new" className="btn btn-primary mt-4 min-h-11!">
            {L("Create a kundli", "कुंडली बनाएँ")}
          </Link>
        </div>
      ) : (
        <div className="no-print flex flex-col gap-3 sm:flex-row">
          {select("groom", L("Groom", "वर"), groom?.id, bride?.id)}
          {select("bride", L("Bride", "वधू"), bride?.id, groom?.id)}
        </div>
      )}

      {groom && bride && <Result groom={groom} bride={bride} />}
    </div>
  );
}

function Result({ groom, bride }: { groom: StoredProfile; bride: StoredProfile }) {
  const { lang } = useI18n();
  const L = useL();
  const g = useMemo(() => safeKundli(groom), [groom]);
  const b = useMemo(() => safeKundli(bride), [bride]);
  const result = useMemo(() => (g && b ? matchKundlis(g, b) : null), [g, b]);

  if (!g || !b || !result) {
    return (
      <Notice tone="error">
        {L(
          "A chart could not be calculated. Check the birth details of both profiles.",
          "कुंडली की गणना नहीं हो सकी। दोनों प्रोफ़ाइल का जन्म विवरण जाँचें।"
        )}
      </Notice>
    );
  }

  const verdict = {
    excellent: { text: L("Excellent match", "उत्तम मिलान"), tone: "text-(--color-good)" },
    good: { text: L("Good match", "अच्छा मिलान"), tone: "text-(--color-good)" },
    average: { text: L("Acceptable, but check the doshas", "सामान्य, पर दोष देखें"), tone: "text-(--color-mixed)" },
    poor: { text: L("Weak match by gunas", "गुणों से कमज़ोर मिलान"), tone: "text-(--color-caution)" },
  }[result.verdict];

  const moonLine = (k: Kundli) => {
    const m = moonInput(k);
    return `${signName(m.sign, lang)} · ${nakshatraName(m.nakshatra, lang)} ${m.pada}`;
  };

  const request = (cfg: AiConfig, io: StreamIo) =>
    callAi(matchQuestion(result, g, b), g, lang, cfg, "match", { ...io, partner: b });

  return (
    <>
      <section className="card p-5 text-center">
        <p className="text-6xl font-semibold tabular-nums">
          {result.total}
          <span className="text-2xl text-(--color-ink-soft)">/36</span>
        </p>
        <p className={`mt-1 text-lg font-semibold ${verdict.tone}`}>{verdict.text}</p>
        <p className="mt-2 text-sm text-(--color-ink-soft)">
          {g.birth.name}: {moonLine(g)}
          <br />
          {b.birth.name}: {moonLine(b)}
        </p>
      </section>

      <Checks result={result} />

      <AiReading
        subject={readingKey("match", [groom.id!, bride.id!], lang)}
        version={readingVersion([groom, bride])}
        profileIds={[groom.id!, bride.id!]}
        title={L("Full compatibility reading", "संपूर्ण अनुकूलता विश्लेषण")}
        buttonLabel={L("Get AI reading", "AI विश्लेषण लें")}
        request={request}
      />

      <KootaTable result={result} />
    </>
  );
}

function matchQuestion(result: MatchResult, g: Kundli, b: Kundli): string {
  const table = result.kootas
    .map((k) => `${KOOTA_INFO[k.key].name.en}: ${k.score}/${k.max} (${k.detail})${k.cancelledBy ? ` — dosha cancelled: ${k.cancelledBy}` : ""}`)
    .join("\n");
  return (
    `Assess marriage compatibility of Person A (groom, ${g.birth.name}) and Person B (bride, ${b.birth.name}).\n\n` +
    `ASHTAKOOTA (computed): total ${result.total}/36 (${result.verdict})\n${table}\n` +
    `Manglik (active, after cancellations): groom ${result.manglik.groom ? "yes" : "no"}, bride ${result.manglik.bride ? "yes" : "no"}.\n` +
    `Rajju: ${result.rajju.same ? `SAME (${result.rajju.part}) — rajju dosha` : "different — fine"}. Vedha: ${result.vedha ? "present" : "none"}.\n` +
    `Active doshas: ${result.activeDoshas.join(", ") || "none"}.`
  );
}

/** Manglik, Rajju and Vedha in plain words */
function Checks({ result }: { result: MatchResult }) {
  const L = useL();
  const yn = (v: boolean) => (v ? L("yes", "हाँ") : L("no", "नहीं"));
  const rows = [
    {
      name: L("Manglik", "मांगलिक"),
      ok: result.manglik.balanced,
      text: `${result.manglik.balanced ? L("Balanced", "संतुलित") : L("Mismatch, needs a closer look", "असंतुलित, विस्तृत जाँच आवश्यक")} (${L("groom", "वर")}: ${yn(result.manglik.groom)}, ${L("bride", "वधू")}: ${yn(result.manglik.bride)})`,
    },
    {
      name: L("Rajju", "रज्जु"),
      ok: !result.rajju.same,
      text: result.rajju.same ? `${L("Same rajju", "समान रज्जु")}: ${result.rajju.part}` : L("Different, which is fine", "भिन्न, जो ठीक है"),
    },
    {
      name: L("Vedha", "वेध"),
      ok: !result.vedha,
      text: result.vedha ? L("The two birth stars obstruct each other", "दोनों जन्म नक्षत्रों में परस्पर वेध") : L("None", "कोई नहीं"),
    },
  ];
  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{L("Other checks", "अन्य जाँच")}</SectionTitle>
      <dl className="divide-y divide-(--color-line) text-sm">
        {rows.map((r) => (
          <div key={r.name} className="py-2">
            <dt className="font-medium">{r.name}</dt>
            <dd className={r.ok ? "text-(--color-good)" : "text-(--color-caution)"}>{r.text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-(--color-ink-soft)">
        {L(
          "Gunas compare only the two Moons. A sound decision also weighs each person's 7th house, Venus, navamsa and dashas, which the AI reading covers.",
          "गुण केवल दोनों चंद्रमाओं की तुलना करते हैं। सही निर्णय हेतु दोनों के सप्तम भाव, शुक्र, नवांश और दशा भी देखें, जो AI विश्लेषण में शामिल हैं।"
        )}
      </p>
    </section>
  );
}

function KootaTable({ result }: { result: MatchResult }) {
  const { lang } = useI18n();
  const L = useL();
  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{L("Guna table", "गुण तालिका")}</SectionTitle>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-(--color-ink-soft)">
          <tr>
            <th scope="col" className="py-1">{L("Koota", "कूट")}</th>
            <th scope="col" className="text-right">{L("Points", "अंक")}</th>
          </tr>
        </thead>
        <tbody>
          {result.kootas.map((k) => (
            <tr key={k.key} className="border-t border-(--color-line) align-top">
              <th scope="row" className="py-2 pr-3 text-left font-normal break-words">
                <span className="font-medium">{lang === "hi" ? KOOTA_INFO[k.key].name.hi : KOOTA_INFO[k.key].name.en}</span>
                <span className="block text-xs text-(--color-ink-soft)">{k.detail}</span>
                {k.cancelledBy && (
                  <span className="block text-xs text-(--color-good)">
                    {L("Dosha cancelled", "दोष निरस्त")}: {k.cancelledBy}
                  </span>
                )}
              </th>
              <td
                className={`py-2 text-right whitespace-nowrap tabular-nums ${
                  k.score === 0 ? "text-(--color-caution)" : k.score === k.max ? "text-(--color-good)" : ""
                }`}
              >
                {k.score}/{k.max}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm">
          {L("What each koota measures", "हर कूट क्या मापता है")}
        </summary>
        <dl className="space-y-2 text-sm">
          {result.kootas.map((k) => (
            <div key={k.key}>
              <dt className="font-medium">{lang === "hi" ? KOOTA_INFO[k.key].name.hi : KOOTA_INFO[k.key].name.en}</dt>
              <dd className="text-(--color-ink-soft)">{lang === "hi" ? KOOTA_INFO[k.key].about.hi : KOOTA_INFO[k.key].about.en}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
