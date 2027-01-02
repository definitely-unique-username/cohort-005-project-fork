import {
  ARTWORK_HEIGHT,
  ARTWORK_WIDTH,
  BAR_WIDTH,
  rhythmBars,
} from "./lib/rhythm";

/**
 * Abstract artwork on the theme of pace: a rhythm of bars, part played and
 * part still to come. Decorative, so assistive technology skips it.
 */
export function PaceArtwork({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${ARTWORK_WIDTH} ${ARTWORK_HEIGHT}`}
      className={className}
    >
      {rhythmBars().map(({ x, y, height, state }) => (
        <rect
          key={x}
          data-state={state}
          x={x}
          y={y}
          width={BAR_WIDTH}
          height={height}
          rx={BAR_WIDTH / 2}
          className={BAR_COLOURS[state]}
        />
      ))}
    </svg>
  );
}

const BAR_COLOURS = {
  played: "fill-orange-500",
  current: "fill-foreground",
  upcoming: "fill-foreground/15",
};
