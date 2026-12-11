export function Scores({
  values,
  explanations,
}: {
  values: Array<{ label: string; value: number | null; hint: string }>;
  explanations?: Record<string, string>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-5">
      {values.map((item) => (
        <div key={item.label} className="panel p-4" title={explanations?.[item.label.toLowerCase()] ?? item.hint}>
          <p className="kicker">{item.label}</p>
          <p className="num mt-2 text-2xl">{item.value === null ? "—" : item.value.toFixed(0)}</p>
          <div className="meter">
            <span style={{ width: `${Math.max(0, Math.min(100, item.value ?? 0))}%` }} />
          </div>
          <p className="mt-2 text-xs leading-5 text-[#91a09f]">{item.hint}</p>
        </div>
      ))}
    </div>
  );
}
