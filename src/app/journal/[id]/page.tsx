"use client";

// Prediction journal: what was predicted, whether it happened, and how often
// each kind of prediction comes true for this person.

import { use, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { PageHeader, PageLoading, ProfileMissing, SectionTitle } from "@/components/ui";
import { fmtYmd, isoDate, safeZone, ymdInZone } from "@/components/calendar/dates";
import { db } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { CATEGORIES } from "@/lib/interpret/categories";
import { MIN_FOR_SCORE, phaseOf, scoreOf, type Chance, type PredictionRecord, type Result } from "@/lib/journal";
import { useKundli } from "@/lib/useKundli";
import { useNow } from "@/lib/useNow";

export default function JournalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { profile, kundli, loading, error } = useKundli(Number(id));
  return (
    <AppShell>
      {loading ? (
        <PageLoading />
      ) : error || !profile || !kundli ? (
        <ProfileMissing message={error} />
      ) : (
        <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
          <Journal key={profile.id} profileId={profile.id!} name={profile.name} />
        </ProfileTheme>
      )}
    </AppShell>
  );
}

function useText() {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const day = (iso: string) => {
    const [year, m, d] = iso.split("-").map(Number);
    return fmtYmd({ year, month: m - 1, day: d }, lang, { day: "numeric", month: "short", year: "numeric" });
  };
  const chance: Record<Chance, string> = {
    high: L("High likelihood", "उच्च संभावना"),
    medium: L("Medium likelihood", "मध्यम संभावना"),
    low: L("Low likelihood", "कम संभावना"),
  };
  const result: Record<Result, string> = { yes: L("Happened", "हुआ"), partly: L("Partly", "आंशिक"), no: L("Did not happen", "नहीं हुआ") };
  const source: Record<PredictionRecord["source"], string> = {
    app: L("App's calculation", "ऐप की गणना"),
    ai: L("AI reading", "AI फलादेश"),
    own: L("Added by you", "आपने जोड़ा"),
  };
  const area = (key?: string) => CATEGORIES.find((c) => c.key === key)?.label[lang];
  return { lang, L, day, chance, result, source, area };
}

const TONE: Record<Result, string> = {
  yes: "text-(--color-good)",
  partly: "text-(--color-mixed)",
  no: "text-(--color-caution)",
};

function Journal({ profileId, name }: { profileId: number; name: string }) {
  const { L, chance, source } = useText();
  const today = isoDate(ymdInZone(useNow(), safeZone(undefined)));
  const all = useLiveQuery(() => db.predictions.where("profileId").equals(profileId).toArray(), [profileId]);
  if (!all) return <PageLoading />;

  const by = (phase: string) => all.filter((p) => phaseOf(p, today) === phase).sort((a, b) => a.end.localeCompare(b.end));
  const due = by("due");
  const open = [...by("running"), ...by("upcoming")];
  const judged = by("judged").sort((a, b) => b.judgedAt! - a.judgedAt!);
  const total = scoreOf(all);
  const left = MIN_FOR_SCORE - total.count;

  const rows = [
    ...(["high", "medium", "low"] as const).map((c) => ({ label: chance[c], s: scoreOf(all.filter((p) => p.chance === c)) })),
    ...(["app", "ai", "own"] as const).map((c) => ({ label: source[c], s: scoreOf(all.filter((p) => p.source === c)) })),
  ].filter((r) => r.s.count > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={L("Prediction journal", "भविष्यवाणी डायरी")}
        sub={`${name} · ${L("See how often predictions really come true for you", "देखें कि भविष्यवाणियाँ आपके लिए कितनी बार सच होती हैं")}`}
      />
      <div className="space-y-5">
        <section className="card p-4 sm:p-5">
          <SectionTitle>{L("How often they came true", "कितनी बार सच हुईं")}</SectionTitle>
          {total.percent === null ? (
            <p className="text-sm">
              {L(
                `Judge ${left} more ${left === 1 ? "prediction" : "predictions"} to see a score. Fewer than ${MIN_FOR_SCORE} results could be luck.`,
                `अंक देखने के लिए ${left} और भविष्यवाणियों का परिणाम दें। ${MIN_FOR_SCORE} से कम परिणाम संयोग हो सकते हैं।`
              )}
            </p>
          ) : (
            <>
              <p className="font-display text-5xl leading-none">{total.percent}%</p>
              <p className="mt-2 text-sm text-(--color-ink-soft)">
                {L(
                  `${total.yes} happened, ${total.partly} partly, ${total.no} did not. Partly counts as half.`,
                  `${total.yes} हुईं, ${total.partly} आंशिक, ${total.no} नहीं हुईं। आंशिक को आधा गिना जाता है।`
                )}
              </p>
              <table className="mt-4 w-full text-sm">
                <thead className="text-left text-(--color-ink-soft)">
                  <tr>
                    <th className="py-1 font-normal">{L("Kind", "प्रकार")}</th>
                    <th className="py-1 text-right font-normal">{L("Judged", "परिणाम")}</th>
                    <th className="py-1 text-right font-normal">{L("Came true", "सच हुईं")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-(--color-line)">
                      <td className="py-2">{r.label}</td>
                      <td className="py-2 text-right tabular-nums">{r.s.count}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">
                        {r.s.percent === null ? L("too few", "बहुत कम") : `${r.s.percent}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-sm text-(--color-ink-soft)">
                {L(
                  "If the likelihoods mean anything, high ones come true more often than low ones.",
                  "यदि संभावनाएँ सही हैं, तो उच्च वाली कम वाली से अधिक बार सच होंगी।"
                )}
              </p>
            </>
          )}
        </section>

        {due.length > 0 && (
          <List title={L("Did these happen?", "क्या ये हुआ?")} items={due}>
            {(p) => <Judge p={p} />}
          </List>
        )}
        <List
          title={L("Waiting", "प्रतीक्षा में")}
          items={open}
          empty={L(
            "Nothing saved yet. Open Rashi Reading, choose a life area and a month or year, then save its predictions here.",
            "अभी कुछ सहेजा नहीं। राशिफल खोलें, जीवन क्षेत्र और महीना या वर्ष चुनें, फिर भविष्यवाणियाँ यहाँ सहेजें।"
          )}
        >
          {(p) => <Remove p={p} />}
        </List>
        <AddOwn profileId={profileId} today={today} />
        {judged.length > 0 && (
          <List title={L("Results", "परिणाम")} items={judged}>
            {(p) => <Judged p={p} />}
          </List>
        )}
      </div>
    </div>
  );
}

function List({
  title,
  items,
  empty,
  children,
}: {
  title: string;
  items: PredictionRecord[];
  empty?: string;
  children: (p: PredictionRecord) => React.ReactNode;
}) {
  const { day, chance, source, area } = useText();
  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{title}</SectionTitle>
      {items.length === 0 && <p className="text-sm text-(--color-ink-soft)">{empty}</p>}
      <ul className="divide-y divide-(--color-line)">
        {items.map((p) => (
          <li key={p.id} className="py-3 text-sm">
            <p className="break-words">{p.text}</p>
            <p className="mt-1 text-(--color-ink-soft)">
              {day(p.start)} – {day(p.end)}
              {[area(p.area), p.chance && chance[p.chance], source[p.source]].filter(Boolean).map((x) => ` · ${x}`)}
            </p>
            {children(p)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Judge({ p }: { p: PredictionRecord }) {
  const { L, result } = useText();
  const [note, setNote] = useState("");
  const set = (r: Result) =>
    void db.predictions.update(p.id!, { result: r, note: note.trim() || undefined, judgedAt: Date.now() });
  return (
    <div className="mt-2 space-y-2">
      <label className="block">
        <span className="mb-1 block text-(--color-ink-soft)">{L("What happened (optional)", "क्या हुआ (वैकल्पिक)")}</span>
        <input className="field" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {(["yes", "partly", "no"] as const).map((r) => (
          <button key={r} type="button" className="btn min-h-11" onClick={() => set(r)}>
            {result[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Judged({ p }: { p: PredictionRecord }) {
  const { L, result } = useText();
  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
      <p>
        <span className={`font-semibold ${TONE[p.result!]}`}>{result[p.result!]}</span>
        {p.note && `: ${p.note}`}
      </p>
      <button
        type="button"
        className="btn min-h-11"
        onClick={() => void db.predictions.update(p.id!, { result: undefined, judgedAt: undefined })}
      >
        {L("Change", "बदलें")}
      </button>
    </div>
  );
}

function Remove({ p }: { p: PredictionRecord }) {
  const { L } = useText();
  const [sure, setSure] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {sure ? (
        <>
          <button type="button" className="btn btn-danger min-h-11" onClick={() => void db.predictions.delete(p.id!)}>
            {L("Remove it", "हटा दें")}
          </button>
          <button type="button" className="btn min-h-11" onClick={() => setSure(false)}>
            {L("Keep it", "रहने दें")}
          </button>
        </>
      ) : (
        <button type="button" className="btn min-h-11" onClick={() => setSure(true)}>
          {L("Remove", "हटाएँ")}
        </button>
      )}
    </div>
  );
}

function AddOwn({ profileId, today }: { profileId: number; today: string }) {
  const { L, lang } = useText();
  const [text, setText] = useState("");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState("");
  const [area, setArea] = useState("");
  const [error, setError] = useState("");

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (clean.length < 5) return setError(L("Write what is predicted.", "लिखें कि क्या भविष्यवाणी है।"));
    if (!start || !end || end < start) return setError(L("The last day must come after the first.", "अंतिम दिन पहले दिन के बाद होना चाहिए।"));
    if (end < today) {
      return setError(L("That time has passed. Save predictions before they can come true.", "वह समय बीत चुका है। भविष्यवाणी पहले से सहेजें।"));
    }
    try {
      await db.predictions.add({ profileId, text: clean, start, end, area: area || undefined, source: "own", createdAt: Date.now() });
      setText("");
      setEnd("");
      setError("");
    } catch {
      setError(L("It could not be saved. Try again.", "सहेजा नहीं जा सका। दोबारा प्रयास करें।"));
    }
  };

  return (
    <details className="card px-4 py-1 sm:px-5">
      <summary className="min-h-11 font-semibold text-(--color-gold-soft)">
        {L("Add a prediction you heard", "सुनी हुई भविष्यवाणी जोड़ें")}
      </summary>
      <form onSubmit={(e) => void add(e)} noValidate className="space-y-3 pt-1 pb-4 text-sm">
        <label className="block">
          <span className="mb-1 block text-(--color-ink-soft)">{L("What is predicted", "क्या भविष्यवाणी है")}</span>
          <textarea className="field" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-(--color-ink-soft)">{L("From", "से")}</span>
            <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-(--color-ink-soft)">{L("Until", "तक")}</span>
            <input type="date" className="field" value={end} min={today} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-(--color-ink-soft)">{L("Life area", "जीवन क्षेत्र")}</span>
            <select className="field" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">{L("Any", "कोई भी")}</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label[lang]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="text-(--color-caution)">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary min-h-11">
          {L("Add to journal", "डायरी में जोड़ें")}
        </button>
      </form>
    </details>
  );
}
