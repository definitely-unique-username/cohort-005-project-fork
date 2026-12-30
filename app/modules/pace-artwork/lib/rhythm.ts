export const BAR_WIDTH = 20;
const BAR_GAP = 12;
export const ARTWORK_HEIGHT = 360;

const BAR_HEIGHT_SHARES = [
  0.3, 0.55, 0.4, 0.7, 0.45, 0.85, 0.6, 1, 0.5, 0.75, 0.35, 0.6, 0.25,
];
const CURRENT_BAR = 7;

export const ARTWORK_WIDTH =
  BAR_HEIGHT_SHARES.length * BAR_WIDTH +
  (BAR_HEIGHT_SHARES.length - 1) * BAR_GAP;

type Bar = {
  x: number;
  y: number;
  height: number;
  state: "played" | "current" | "upcoming";
};

export function rhythmBars(): Bar[] {
  return BAR_HEIGHT_SHARES.map((share, index) => {
    const height = share * ARTWORK_HEIGHT;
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
