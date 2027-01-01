"use client";

// Full kundli view. The chart comes first; every other system sits in its
// own tab, loaded when opened. The open tab lives in the URL hash so Back,
// reload and shared bookmarks return to it.

import { use, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { PageHeader, PageLoading, ProfileMissing, SectionTitle, Segmented, Spinner, Tabs } from "@/components/ui";
import { NorthIndianChart } from "@/components/charts/NorthIndianChart";
import { SouthIndianChart } from "@/components/charts/SouthIndianChart";
import { HouseDetail } from "@/components/kundli/HouseDetail";
import { useCurrentPlace } from "@/lib/place";
import { VARGA_LIST } from "@/lib/astro/vargas";
import { activeDashas } from "@/lib/astro/dasha";
import { getSetting, setSetting } from "@/lib/db";
import { fmtDate, fmtDegInSign, nakshatraName, planetName, signName } from "@/lib/format";

const loading = () => (
  <div className="p-8 text-center">
    <Spinner />
  </div>
);
const PlanetsPanel = dynamic(() => import("@/components/kundli/PlanetsPanel").then((m) => m.PlanetsPanel), { loading });
const DashaTimeline = dynamic(() => import("@/components/kundli/DashaTimeline").then((m) => m.DashaTimeline), { loading });
const YogaList = dynamic(() => import("@/components/kundli/YogaList").then((m) => m.YogaList), { loading });
const AshtakavargaGrid = dynamic(
  () => import("@/components/kundli/AshtakavargaGrid").then((m) => m.AshtakavargaGrid),
  { loading }
);
const NumerologyPanel = dynamic(
  () => import("@/components/kundli/NumerologyPanel").then((m) => m.NumerologyPanel),
  { loading }
);
const AdvancedPanel = dynamic(() => import("@/components/kundli/AdvancedPanel").then((m) => m.AdvancedPanel), { loading });
const ShadbalaPanel = dynamic(() => import("@/components/kundli/ShadbalaPanel").then((m) => m.ShadbalaPanel), { loading });
const KpPanel = dynamic(() => import("@/components/kundli/KpPanel").then((m) => m.KpPanel), { loading });
const VarshaphalPanel = dynamic(
  () => import("@/components/kundli/VarshaphalPanel").then((m) => m.VarshaphalPanel),
  { loading }
);
const PanchangCard = dynamic(() => import("@/components/kundli/PanchangCard").then((m) => m.PanchangCard), { loading });
const PrintReport = dynamic(() => import("@/components/kundli/PrintReport").then((m) => m.PrintReport), { ssr: false });

const TABS = ["charts", "planets", "vargas", "dashas", "yogas", "av", "bala", "varsha", "kp", "num", "adv"] as const;
type Tab = (typeof TABS)[number];
type Style = "north" | "south";

export default function KundliPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { profile, kundli, loading: busy, error } = useKundli(Number(id));
  const { t, lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const [tab, setTab] = useState<Tab>("charts");
  const [style, setStyle] = useState<Style>("north");
  const [house, setHouse] = useState(1);
  const [printing, setPrinting] = useState(false);
  const here = useCurrentPlace();

  useEffect(() => {
    void getSetting("chartStyle").then((v) => {
      if (v === "south" || v === "north") setStyle(v);
    });
    const fromHash = () => {
      const h = window.location.hash.slice(1) as Tab;
      setTab(TABS.includes(h) ? h : "charts");
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const openTab = (v: Tab) => {
    setTab(v);
    window.history.replaceState(window.history.state, "", `#${v}`);
  };

  // The report mounts on demand, then prints once its chunk has rendered
  useEffect(() => {
    if (!printing) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (document.getElementById("print-root")?.firstElementChild || ++tries > 100) {
        clearInterval(timer);
        window.print();
        setPrinting(false);
      }
    }, 50);
    return () => clearInterval(timer);
  }, [printing]);

  if (busy) return <AppShell><PageLoading /></AppShell>;
  if (error || !kundli || !profile) return <AppShell><ProfileMissing message={error} /></AppShell>;

  const Chart = style === "north" ? NorthIndianChart : SouthIndianChart;
  const moon = kundli.planets.find((p) => p.id === "Moon")!;
  const sun = kundli.planets.find((p) => p.id === "Sun")!;
  const dasha = activeDashas(kundli.dasha, Date.now()).slice(0, 2);

  const facts: { label: string; value: string; note?: string }[] = [
    { label: t("ascendant"), value: signName(kundli.lagna.sign, lang), note: fmtDegInSign(kundli.lagna.degInSign) },
    { label: t("moonSign"), value: signName(moon.sign, lang), note: `${nakshatraName(moon.nakshatra, lang)} ${moon.pada}` },
    { label: t("sunSign"), value: signName(sun.sign, lang), note: fmtDegInSign(sun.degInSign) },
    {
      label: t("currentDasha"),
      value: dasha.map((d) => planetName(d.lord, lang)).join("–") || "—",
      note: dasha.length ? L(`until ${fmtDate(dasha[dasha.length - 1].end, lang)}`, `${fmtDate(dasha[dasha.length - 1].end, lang)} तक`) : undefined,
    },
  ];

  const tabLabel: Record<Tab, string> = {
    charts: t("charts"),
    planets: t("planetsTab"),
    vargas: t("vargasTab"),
    dashas: t("dashasTab"),
    yogas: t("yogasTab"),
    av: t("ashtakavargaTab"),
    bala: L("Strength", "षड्बल"),
    varsha: L("Year chart", "वर्षफल"),
    kp: L("KP", "केपी"),
    num: t("numerologyTab"),
    adv: L("Cross-checks", "पुष्टि"),
  };

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <AppShell>
        <div className="print:hidden">
          <PageHeader
            title={profile.name}
            sub={`${t("born")} ${profile.localDateTime.replace("T", ", ")}, ${profile.place}`}
            actions={
              <>
                <button type="button" className="btn" onClick={() => setPrinting(true)} disabled={printing}>
                  {L("Print or save PDF", "प्रिंट या PDF")}
                </button>
                <Link href={`/match?groom=${id}`} className="btn">
                  {L("Match", "मिलान")}
                </Link>
                <Link href={`/edit/${id}`} className="btn">
                  {L("Edit", "संपादित करें")}
                </Link>
              </>
            }
          />

          <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
            {facts.map((f) => (
              <div key={f.label} className="border-l-2 border-(--accent) pl-3">
                <dt className="text-sm text-(--color-ink-soft)">{f.label}</dt>
                <dd className="text-lg font-semibold leading-snug">{f.value}</dd>
                {f.note && <dd className="text-sm text-(--color-ink-soft)">{f.note}</dd>}
              </div>
            ))}
          </dl>

          <Tabs
            label={t("kundli")}
            value={tab}
            onChange={openTab}
            options={TABS.map((value) => ({ value, label: tabLabel[value] }))}
          />

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {(tab === "charts" || tab === "vargas") && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-(--color-ink-soft)">
                  {tab === "charts" && L("Choose a house in the birth chart to see what it holds.", "भाव का विवरण देखने के लिए जन्म कुंडली में भाव चुनें।")}
                </p>
                <Segmented<Style>
                  label={L("Chart style", "कुंडली शैली")}
                  value={style}
                  onChange={(s) => {
                    setStyle(s);
                    void setSetting("chartStyle", s);
                  }}
                  options={[
                    { value: "north", label: t("northIndian") },
                    { value: "south", label: t("southIndian") },
                  ]}
                />
              </div>
            )}

            {tab === "charts" && (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Chart
                    chart={kundli.vargas.D1}
                    lagnaSign={kundli.lagna.sign}
                    title={t("lagnaChart")}
                    selected={house}
                    onSelect={setHouse}
                  />
                  <Chart
                    chart={kundli.vargas.D9}
                    lagnaSign={kundli.vargas.D9.find((v) => v.planet === "Lagna")!.sign}
                    title={t("navamsaChart")}
                  />
                </div>
                <HouseDetail kundli={kundli} house={house} />
                <PanchangCard
                  panchang={kundli.panchang}
                  timezone={profile.timezone}
                  title={L("Panchang at birth", "जन्म का पंचांग")}
                />
              </div>
            )}

            {tab === "planets" && <PlanetsPanel kundli={kundli} />}

            {tab === "vargas" && (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {VARGA_LIST.filter((v) => v.key !== "D1").map((v) => {
                  const chart = kundli.vargas[v.key];
                  return (
                    <Chart
                      key={v.key}
                      chart={chart}
                      lagnaSign={chart.find((x) => x.planet === "Lagna")!.sign}
                      title={`${v.key} ${v.name}: ${v.signifies}`}
                    />
                  );
                })}
              </div>
            )}

            {tab === "dashas" && <DashaTimeline kundli={kundli} />}
            {tab === "yogas" && <YogaList kundli={kundli} />}
            {tab === "av" && (
              <>
                <SectionTitle>{L("Points each planet gives to each sign", "प्रत्येक राशि में ग्रहों के बिंदु")}</SectionTitle>
                <AshtakavargaGrid kundli={kundli} />
              </>
            )}
            {tab === "bala" && <ShadbalaPanel kundli={kundli} />}
            {tab === "varsha" && <VarshaphalPanel kundli={kundli} place={here ?? undefined} timezone={here?.timezone || profile.timezone} />}
            {tab === "kp" && <KpPanel kundli={kundli} />}
            {tab === "num" && <NumerologyPanel kundli={kundli} profile={profile} />}
            {tab === "adv" && <AdvancedPanel kundli={kundli} />}
          </div>
        </div>
        <div id="print-root">{printing && <PrintReport kundli={kundli} profile={profile} Chart={Chart} />}</div>
      </AppShell>
    </ProfileTheme>
  );
}
