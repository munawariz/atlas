/**
 * Net worth sparkline for the Home hero. Server component, pure geometry.
 *
 * The line stretches to the card width (preserveAspectRatio none + non-scaling stroke); the end
 * dot is an HTML element so it stays round whatever the width. Flat 10% fill: the design system
 * allows no gradient backgrounds.
 */
export default function Sparkline({
  points,
  label,
  height = 44,
}: {
  points: number[];
  label: string;
  height?: number;
}) {
  if (points.length < 2) return null;

  const W = 100;
  const pad = 5;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min;
  const y = (v: number) =>
    span === 0 ? height / 2 : pad + (1 - (v - min) / span) * (height - pad * 2);
  const x = (i: number) => (i / (points.length - 1)) * W;

  const line = points.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  const area = `${line} L${W} ${height} L0 ${height} Z`;
  const endY = y(points[points.length - 1]);

  return (
    <div className="relative mt-3 w-full" style={{ height }} role="img" aria-label={label}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="block overflow-visible"
      >
        <path d={area} fill="var(--color-lime-500)" fillOpacity={0.1} />
        <path
          d={line}
          fill="none"
          stroke="var(--color-lime-500)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute right-0 h-[7px] w-[7px] translate-x-1/2 -translate-y-1/2 rounded-full bg-lime-500"
        style={{ top: endY }}
      />
    </div>
  );
}
