"use client";

// The calendar shared by the general and the personal pages. Mount it only
// once the place is known: its IANA zone decides the days, "today" and every
// clock time. Details sit beside the grid on wide screens and in a bottom
// sheet on smaller ones.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { LUNAR_MONTHS, buildMonthCalendar, lunarMonthInfo, personalDayQuality } from "@/lib/astro/hinduCalendar";
import type { Place } from "@/lib/place";
import { useI18n } from "@/lib/i18n";
import { MonthGrid } from "./MonthGrid";
import { DayDetails, type Personal } from "./DayDetails";
import { ExportPanel } from "./ExportPanel";
import { QualityMark, qualityLabel } from "./QualityMark";
import { fmtYmd, ymdInZone, type Ymd } from "./dates";

const WIDE = "(min-width: 1024px)";

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const update = () => setWide(mq.matches);
    mq.addEventListener("change", update);
    update();
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide;
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useI18n();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      // a click on the dialog element itself is a click on the backdrop
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-2xl border border-(--color-line) bg-(--color-surface-2) p-0 text-(--color-ink) backdrop:bg-black/55"
    >
      {open && (
        <div className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <div className="sticky top-0 z-10 flex justify-end bg-(--color-surface-2) py-2">
            <button type="button" className="btn min-h-11" onClick={() => ref.current?.close()}>
              {lang === "hi" ? "बंद करें" : "Close"}
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CalendarView({
  title,
  place,
  personal,
  children,
}: {
  title: ReactNode;
  place: Place;
  personal?: Personal;
  /** extra content under the header */
  children?: ReactNode;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const now = useNow();
  const wide = useWide();
  const today = ymdInZone(now, place.timezone);

  const [view, setView] = useState(() => {
    const t = ymdInZone(Date.now(), place.timezone);
    return { year: t.year, month: t.month, selected: t.day, cursor: t.day };
  });
  const [sheet, setSheet] = useState(false);
  const { year, month, selected, cursor } = view;

  const days = useMemo(
    () => buildMonthCalendar(year, month, place.latitude, place.longitude, place.timezone),
    [year, month, place]
  );
  const qualities = useMemo(
    () => personal && days.map((d) => personalDayQuality(d, personal.nakshatra, personal.moonSign).quality),
    [days, personal]
  );
  const lunar = useMemo(() => lunarMonthInfo(Date.UTC(year, month, 15, 12)), [year, month]);
  const date = useMemo<Ymd>(() => ({ year, month, day: selected }), [year, month, selected]);

  const goTo = (to: Ymd) => setView({ year: to.year, month: to.month, selected: to.day, cursor: to.day });
  const stepMonth = (by: number) => {
    const d = new Date(Date.UTC(year, month + by, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    goTo({ year: y, month: m, day: y === today.year && m === today.month ? today.day : 1 });
  };
  const open = (day: number) => {
    setView((v) => ({ ...v, selected: day, cursor: day }));
    if (!wide) setSheet(true);
  };
  const move = (to: Ymd) => {
    if (to.year === year && to.month === month) setView((v) => ({ ...v, cursor: to.day }));
    else goTo(to);
  };

  const monthLabel = fmtYmd({ year, month, day: 1 }, lang, { month: "long", year: "numeric" });
  const lunarName = `${lunar.adhika ? L("Adhika ", "अधिक ") : ""}${LUNAR_MONTHS[lunar.index][lang]}`;
  const festivalDays = days.filter((d) => d.festivals.length > 0);
  const info = days[selected - 1];
  const details = info && <DayDetails date={date} info={info} place={place} personal={personal} now={now} />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={title}
        sub={`${lunarName}, ${L("Vikram Samvat", "विक्रम संवत्")} ${lunar.vikramSamvat}${place.place ? `. ${place.place}` : ""}`}
      />
      {children}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <div className="no-print flex items-center gap-2">
            <h2 aria-live="polite" className="min-w-0 flex-1 text-lg font-semibold">
              {monthLabel}
            </h2>
            <button type="button" className="btn min-h-11" onClick={() => goTo(today)}>
              {L("Today", "आज")}
            </button>
            <button type="button" className="btn min-h-11 min-w-11 px-2" onClick={() => stepMonth(-1)} aria-label={L("Previous month", "पिछला महीना")}>
              <Chevron back />
            </button>
            <button type="button" className="btn min-h-11 min-w-11 px-2" onClick={() => stepMonth(1)} aria-label={L("Next month", "अगला महीना")}>
              <Chevron />
            </button>
          </div>

          <MonthGrid
            year={year}
            month={month}
            days={days}
            today={today}
            selected={selected}
            cursor={cursor}
            qualities={qualities}
            onSelect={open}
            onMove={move}
          />

          {personal && (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-(--color-ink-soft)">
              {([2, 1, 0] as const).map((q) => (
                <span key={q} className="flex items-center gap-1.5">
                  <QualityMark quality={q} />
                  {qualityLabel(q, lang)}
                </span>
              ))}
            </p>
          )}

          {festivalDays.length > 0 && (
            <section aria-label={L("Festivals this month", "इस महीने के त्योहार")}>
              <h2 className="mb-1 text-base font-semibold text-(--color-gold-soft)">
                {L("Festivals this month", "इस महीने के त्योहार")}
              </h2>
              <ul className="divide-y divide-(--color-line)">
                {festivalDays.map((d) => (
                  <li key={d.day}>
                    <button type="button" onClick={() => open(d.day)} className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left text-sm">
                      <span className="w-16 shrink-0 text-(--color-ink-soft) tabular-nums">
                        {fmtYmd({ year, month, day: d.day }, lang, { day: "numeric", month: "short" })}
                      </span>
                      <span className="min-w-0">{d.festivals.map((f) => f[lang]).join(", ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ExportPanel year={year} month={month} today={today} place={place} personal={personal} />
        </div>

        {wide && (
          <aside aria-label={L("Selected day", "चुना हुआ दिन")} className="card min-w-0 p-4">
            {details}
          </aside>
        )}
      </div>

      {!wide && (
        <Sheet open={sheet} onClose={() => setSheet(false)} label={fmtYmd(date, lang, { day: "numeric", month: "long" })}>
          {details}
        </Sheet>
      )}
    </div>
  );
}
