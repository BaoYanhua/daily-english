interface Props {
  scores: { listen: number; speak: number; read: number; word: number; phonics: number };
  size?: number;
}

const LABELS: Array<{ key: keyof Props["scores"]; label: string }> = [
  { key: "listen", label: "听力" },
  { key: "speak", label: "口语" },
  { key: "read", label: "阅读" },
  { key: "word", label: "词汇" },
  { key: "phonics", label: "拼读" },
];

/** 纯 SVG 五维雷达图，不引图表库 */
export default function Radar({ scores, size = 260 }: Props) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 38;
  const n = LABELS.length;

  const point = (i: number, ratio: number) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [cx + Math.cos(angle) * r * ratio, cy + Math.sin(angle) * r * ratio] as const;
  };

  const gridLevels = [0.25, 0.5, 0.75, 1];

  const shape = LABELS.map((l, i) => point(i, Math.max(0.02, (scores[l.key] ?? 0) / 100)))
    .map((p) => p.join(","))
    .join(" ");

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="能力雷达图">
      {gridLevels.map((g) => (
        <polygon
          key={g}
          points={LABELS.map((_, i) => point(i, g).join(",")).join(" ")}
          fill="none"
          stroke="#e6e8ee"
          strokeWidth="1"
        />
      ))}
      {LABELS.map((_, i) => {
        const p = point(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={p[0]} y2={p[1]} stroke="#e6e8ee" strokeWidth="1" />;
      })}
      <polygon points={shape} fill="rgba(59,108,246,0.22)" stroke="#3b6cf6" strokeWidth="2" />
      {LABELS.map((l, i) => {
        const p = point(i, 1.22);
        return (
          <text
            key={l.key}
            x={p[0]}
            y={p[1]}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="12"
            fill="#4b5566"
          >
            {l.label}
            <tspan x={p[0]} dy="14" fontSize="10" fill="#8b93a5">
              {scores[l.key] ?? 0}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}
