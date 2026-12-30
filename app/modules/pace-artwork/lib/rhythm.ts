export const BAR_WIDTH = 20;
const BAR_GAP = 12;
export const ARTWORK_HEIGHT = 360;

/** Each bar's height as a share of the artwork's height. */
const LEVELS = [
  0.3, 0.55, 0.4, 0.7, 0.45, 0.85, 0.6, 1, 0.5, 0.75, 0.35, 0.6, 0.25,
];
const CURRENT_BAR = 7;

export const ARTWORK_WIDTH =
  LEVELS.length * BAR_WIDTH + (LEVELS.length - 1) * BAR_GAP;

type Bar = {
  x: number;
  y: number;
  height: number;
  state: "played" | "current" | "upcoming";
};

export function rhythmBars(): Bar[] {
  return LEVELS.map((level, index) => {
    const height = level * ARTWORK_HEIGHT;
    return {
      x: index * (BAR_WIDTH + BAR_GAP),
      y: (ARTWORK_HEIGHT - height) / 2,
      height,
      state: stateOf(index),
    };
  });
}

function stateOf(index: number): Bar["state"] {
  if (index === CURRENT_BAR) return "current";
  return index < CURRENT_BAR ? "played" : "upcoming";
}
