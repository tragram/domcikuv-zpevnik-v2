// 1.25 px, like the outline of the hearts (FavoriteButton.tsx), in units of the 40 px picture.
const OUTLINE = 3.1;

interface CircularProgressProps {
  value: number;
  maxValue: number;
  strokeWidth?: number;
}

export default function CircularProgress({
  value,
  maxValue,
  strokeWidth = 10,
}: CircularProgressProps) {
  const arc = {
    cx: 50,
    cy: 50,
    r: 40,
    fill: "transparent",
    strokeDasharray: "251.3",
    strokeDashoffset: 251.3 * (1 - value / maxValue),
    strokeLinecap: "round",
  } as const;
  const arcWidth = strokeWidth * 1.2;
  return (
    <div className="block relative items-center justify-center h-10 w-10">
      <svg
        className="w-full h-full relative overflow-visible"
        viewBox="0 0 100 100"
      >
        <circle
          cx="50"
          cy="50"
          r="40"
          fill="transparent"
          stroke="var(--muted)"
          strokeWidth={strokeWidth}
        />
        <g transform="rotate(-90 50 50)">
          {/* The outline, in light mode only: a wider arc below. */}
          <circle
            {...arc}
            className="stroke-primary dark:hidden hc:hidden"
            strokeWidth={arcWidth + 2 * OUTLINE}
          />
          <circle
            {...arc}
            className="stroke-brand hc:stroke-primary"
            strokeWidth={arcWidth}
            role="progressbar"
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-normal text-[0.65rem] text-muted-foreground">
        {value}
      </div>
    </div>
  );
}
