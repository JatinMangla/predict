// Day quality as a shape and a colour, so neither carries it alone:
// filled circle = favourable, half circle = mixed, triangle = caution.

export type Quality = 0 | 1 | 2;

export const QUALITY_TEXT = ["text-(--color-caution)", "text-(--color-mixed)", "text-(--color-good)"] as const;

export const qualityLabel = (q: Quality, lang: "en" | "hi") =>
  lang === "hi" ? ["सावधानी", "मिश्रित", "अनुकूल"][q] : ["Caution", "Mixed", "Favourable"][q];

export function QualityMark({ quality, size = 12 }: { quality: Quality; size?: number }) {
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden className={`shrink-0 ${QUALITY_TEXT[quality]}`}>
      {quality === 2 && <circle cx="6" cy="6" r="5" fill="currentColor" />}
      {quality === 1 && (
        <>
          <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M6 1.6a4.4 4.4 0 0 0 0 8.8z" fill="currentColor" />
        </>
      )}
      {quality === 0 && <path d="M6 1 11.5 10.5H.5z" fill="currentColor" />}
    </svg>
  );
}
