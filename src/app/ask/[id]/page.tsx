"use client";

// Q&A consultation: every question is answered by AI reading the full
// computed chart. Answers stream in as they are written, follow-up questions
// carry the earlier turns, and saved answers can be reopened without
// spending quota again. If AI is unreachable the page says so plainly.

import { memo, Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import type { AnswerCheck } from "@/lib/answerCheck";
import { AnswerCheckNote, type CheckState } from "@/components/ai/AnswerCheckNote";
import { Markdown } from "@/components/Markdown";
import { Notice, PageHeader, PageLoading, ProfileMissing, SectionTitle, Spinner } from "@/components/ui";
import { AiErrorNotice, NotConfigured, QuotaPill } from "@/components/ai/AiNotices";
import { useL } from "@/components/ai/useL";
import { useStream } from "@/components/ai/useStream";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { aiAvailable, callAi, fmtCost, type AiCallError } from "@/lib/aiClient";
import { useAiQuota } from "@/lib/useAiQuota";
import { useCurrentPlace } from "@/lib/place";
import { db, type QARecord } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import type { Kundli, StoredProfile } from "@/lib/astro/types";

interface ChatItem {
  question: string;
  answer: string;
  provider?: string;
  costUsd?: number;
  /** reopened from history rather than asked now */
  saved?: boolean;
  incomplete?: boolean;
  /** the second AI's findings */
  check?: CheckState;
  /** identifies an answer given in this visit */
  at?: number;
}

const SUGGESTIONS: { en: string; hi: string }[] = [
  { en: "When will I get a job change or promotion?", hi: "नौकरी में बदलाव या पदोन्नति कब होगी?" },
  { en: "When is marriage indicated, and what kind of partner?", hi: "विवाह का योग कब है और जीवनसाथी कैसा होगा?" },
  { en: "How will my finances be over the next two years?", hi: "अगले दो वर्षों में मेरी आर्थिक स्थिति कैसी रहेगी?" },
  { en: "Is business or a job better for me?", hi: "मेरे लिए व्यवसाय बेहतर है या नौकरी?" },
  { en: "What health areas should I be careful about?", hi: "स्वास्थ्य के किन क्षेत्रों में सावधानी रखूँ?" },
  { en: "Is there foreign travel or settlement in my chart?", hi: "क्या मेरी कुंडली में विदेश यात्रा या निवास का योग है?" },
  { en: "What does my current dasha bring?", hi: "मेरी वर्तमान दशा क्या फल देगी?" },
  { en: "Which remedies suit my chart?", hi: "मेरी कुंडली के लिए कौन से उपाय उचित हैं?" },
];

/** Marks a cut-off answer in saved history, which has no field for it */
const CUT_NOTE = { en: "_(Incomplete answer)_", hi: "_(अधूरा उत्तर)_" };

export default function AskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AppShell>
      <Suspense fallback={<PageLoading />}>
        <Loader id={Number(id)} />
      </Suspense>
    </AppShell>
  );
}

function Loader({ id }: { id: number }) {
  const { profile, kundli, loading, error } = useKundli(id);
  if (loading) return <PageLoading />;
  if (error || !kundli || !profile) return <ProfileMissing message={error} />;
  return <Ask key={profile.id} profile={profile} kundli={kundli} />;
}

function Question({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="accent-bg max-w-[85%] rounded-xl rounded-br-sm px-4 py-2.5 text-sm break-words whitespace-pre-wrap">
        {text}
      </p>
    </div>
  );
}

const Turn = memo(function Turn({ item }: { item: ChatItem }) {
  const { t } = useI18n();
  const L = useL();
  const meta = [
    t("aiAnswer"),
    item.provider,
    item.saved ? L("saved", "सहेजा") : "",
    item.incomplete ? L("incomplete", "अधूरा") : "",
    item.costUsd === undefined ? "" : item.costUsd === 0 ? t("free") : fmtCost(item.costUsd),
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <Question text={item.question} />
      <div className="card min-w-0 px-4 py-3 break-words">
        <p className="mb-2 text-xs text-(--color-ink-soft)">{meta.join(" · ")}</p>
        <Markdown text={item.answer} />
        <AnswerCheckNote check={item.check} />
      </div>
    </div>
  );
});

function Ask({ profile, kundli }: { profile: StoredProfile; kundli: Kundli }) {
  const profileId = profile.id!;
  const { t, lang } = useI18n();
  const L = useL();
  const { cfg, usage } = useAiQuota();
  const here = useCurrentPlace();
  const stream = useStream();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState("");
  const [failure, setFailure] = useState<{ error: AiCallError; question: string } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const nearBottom = useRef(true);

  const history = useLiveQuery(
    () => db.qaHistory.where("profileId").equals(profileId).reverse().limit(30).toArray(),
    [profileId]
  );

  // Follow the answer only while the reader is already at the bottom
  useEffect(() => {
    const onScroll = () => {
      nearBottom.current =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if ((items.length || stream.busy) && nearBottom.current) {
      window.scrollTo({ top: document.documentElement.scrollHeight });
    }
  }, [items, stream.busy, stream.text]);

  const canUseAi = cfg !== null && aiAvailable(cfg);
  const exhausted = cfg !== null && usage !== null && usage.exhausted && !cfg.serverClaude;
  const ready = canUseAi && !exhausted && !stream.busy;

  /** Add an answer to the conversation and to saved history */
  const keep = useCallback(
    (item: ChatItem, verify?: () => Promise<AnswerCheck | null>) => {
      const at = Date.now();
      item = { ...item, at, check: verify && "checking" };
      setItems((prev) => [...prev, item]);
      setAnnounce(item.incomplete ? L("Answer incomplete", "उत्तर अधूरा है") : L("Answer ready", "उत्तर तैयार है"));
      const stored = db.qaHistory
        .add({
          profileId,
          question: item.question,
          answer: item.incomplete ? `${item.answer}\n\n${CUT_NOTE[lang]}` : item.answer,
          source: "ai",
          createdAt: at,
        })
        .catch(() => {
          // history is best-effort
        });
      void verify?.().then(async (check) => {
        setItems((prev) => prev.map((x) => (x.at === at ? { ...x, check: check ?? "unavailable" } : x)));
        const id = await stored;
        if (check && id !== undefined) await db.qaHistory.update(id, { check }).catch(() => {});
      });
    },
    [L, lang, profileId]
  );

  const ask = async (q: string) => {
    if (!cfg || !ready) return;
    setFailure(null);
    setAnnounce("");
    setAsking(q);
    setQuestion("");
    nearBottom.current = true;
    const out = await stream.start((io) =>
      callAi(q, kundli, lang, cfg, "standard", {
        ...io,
        // Follow-ups: the model sees this conversation's earlier turns
        history: items.map((it) => ({ q: it.question, a: it.answer })),
        currentPlace: here?.place,
      })
    );
    if (!out) return; // stopped
    const { result, partial } = out;
    if (typeof result === "string") {
      setFailure({ error: result, question: q });
      if (partial) keep({ question: q, answer: partial, incomplete: true });
      else setQuestion((cur) => cur || q); // give the question back
      return;
    }
    keep(
      {
        question: q,
        answer: result.answer,
        provider: result.model ?? result.provider,
        costUsd: result.costUsd,
        incomplete: result.incomplete,
      },
      result.verify
    );
  };

  const stop = () => {
    const partial = stream.stop();
    if (partial) keep({ question: asking, answer: partial, incomplete: true });
    else setQuestion((cur) => cur || asking);
  };

  const submit = () => {
    const q = question.trim();
    if (q) void ask(q);
  };

  const reset = (next: ChatItem[]) => {
    setItems(next);
    setFailure(null);
    setAnnounce("");
    nearBottom.current = false;
  };

  const remove = async (h: QARecord) => {
    setConfirmId(null);
    if (h.id !== undefined) await db.qaHistory.delete(h.id);
  };

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title={t("askQuestion")}
          sub={`${profile.name} · ${L("Answers are written from your full chart.", "उत्तर आपकी पूरी कुंडली से लिखे जाते हैं।")}`}
          actions={
            <>
              {items.length > 0 && !stream.busy && (
                <button type="button" className="btn min-h-11!" onClick={() => reset([])}>
                  {L("New conversation", "नई बातचीत")}
                </button>
              )}
              <QuotaPill usage={usage} exhausted={exhausted} />
            </>
          }
        />

        <div className="space-y-4">
          {items.length === 0 && !stream.busy && (
            <>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.en}
                    type="button"
                    disabled={!ready}
                    onClick={() => void ask(lang === "hi" ? s.hi : s.en)}
                    className="btn min-h-11! text-left"
                  >
                    {lang === "hi" ? s.hi : s.en}
                  </button>
                ))}
              </div>
              {history && history.length > 0 && (
                <section className="card p-4">
                  <SectionTitle>{L("Saved answers", "सहेजे गए उत्तर")}</SectionTitle>
                  <ul className="divide-y divide-(--color-line) text-sm">
                    {history.map((h) => (
                      <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                        <button
                          type="button"
                          className="min-h-11 min-w-0 flex-1 basis-48 py-1 text-left break-words"
                          onClick={() => reset([{ question: h.question, answer: h.answer, saved: true, check: h.check }])}
                        >
                          {h.question}
                          <span className="block text-xs text-(--color-ink-soft)">{fmtDate(h.createdAt, lang)}</span>
                        </button>
                        {confirmId === h.id ? (
                          <span className="flex gap-2">
                            <button type="button" className="btn btn-danger min-h-11!" onClick={() => void remove(h)}>
                              {L("Confirm delete", "हटाना पक्का करें")}
                            </button>
                            <button type="button" className="btn min-h-11!" onClick={() => setConfirmId(null)}>
                              {L("Cancel", "रद्द करें")}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn min-h-11!"
                            onClick={() => setConfirmId(h.id ?? null)}
                            aria-label={`${L("Delete", "हटाएँ")}: ${h.question}`}
                          >
                            {L("Delete", "हटाएँ")}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {items.map((item, i) => (
            <Turn key={i} item={item} />
          ))}

          {stream.busy && (
            <div className="space-y-2">
              <Question text={asking} />
              <div className="card min-w-0 px-4 py-3 break-words">
                {stream.text ? <Markdown text={stream.text} /> : <Spinner label={t("aiThinking")} />}
              </div>
            </div>
          )}

          {failure && (
            <AiErrorNotice
              error={failure.error}
              onRetry={ready ? () => void ask(failure.question) : undefined}
            />
          )}
          {exhausted && <Notice>{t("aiQuotaExhausted")}</Notice>}
          {cfg === null ? (
            <Spinner label={L("Checking AI setup…", "AI सेटअप जाँचा जा रहा है…")} />
          ) : (
            !canUseAi && <NotConfigured />
          )}
          <p role="status" aria-live="polite" className="sr-only">
            {announce}
          </p>
        </div>

        {/* Stays above the phone's bottom navigation bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="no-print sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.5rem)] mt-6 flex items-end gap-2 bg-(--color-surface) py-2 md:bottom-2"
        >
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              submit();
            }}
            rows={2}
            maxLength={600}
            aria-label={t("askQuestion")}
            placeholder={items.length ? L("Ask a follow-up…", "आगे का प्रश्न पूछें…") : t("askPlaceholder")}
            className="field min-w-0 flex-1 resize-none"
          />
          {stream.busy ? (
            <button type="button" onClick={stop} className="btn min-h-11!">
              {L("Stop", "रोकें")}
            </button>
          ) : (
            <button type="submit" disabled={!ready || !question.trim()} className="btn btn-primary min-h-11!">
              {t("ask")}
            </button>
          )}
        </form>
      </div>
    </ProfileTheme>
  );
}
