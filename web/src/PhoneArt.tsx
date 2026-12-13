/* No product photos in this repo (they belong to their makers). A drawn phone in the
   brand's letter keeps the grid's layout stable, so nothing shifts while it loads. */
const HUES: Record<string, number> = { Samsung: 220, Apple: 0, Google: 140, Xiaomi: 25, Realme: 50, Vivo: 230, OnePlus: 355, Infinix: 160, Tecno: 200 };

export function PhoneArt({ brand, eager = false }: { brand: string; eager?: boolean }) {
  const hue = HUES[brand] ?? 180;
  return (
    <svg className="art" viewBox="0 0 120 160" role="img" aria-label={brand} data-eager={eager || undefined}>
      <rect x="35" y="10" width="50" height="140" rx="9" fill={`hsl(${hue} 35% 22%)`} />
      <rect x="39" y="18" width="42" height="118" rx="4" fill={`hsl(${hue} 60% 88%)`} />
      <text x="60" y="86" textAnchor="middle" fontSize="28" fontWeight="600" fill={`hsl(${hue} 35% 30%)`}>
        {brand[0]}
      </text>
    </svg>
  );
}
