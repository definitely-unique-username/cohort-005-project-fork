import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PaceArtwork } from "~/modules/pace-artwork";

const html = renderToStaticMarkup(<PaceArtwork className="hidden lg:block" />);

const numberAttribute = (tag: string, name: string) =>
  Number(new RegExp(` ${name}="([^"]+)"`).exec(tag)?.[1]);

const bars = [...html.matchAll(/<rect[^>]*>/g)].map(([tag]) => ({
  x: numberAttribute(tag, "x"),
  y: numberAttribute(tag, "y"),
  width: numberAttribute(tag, "width"),
  height: numberAttribute(tag, "height"),
  state: /data-state="(\w+)"/.exec(tag)?.[1],
}));

const [canvasWidth, canvasHeight] = (
  /viewBox="0 0 ([^"]+)"/.exec(html)?.[1] ?? ""
)
  .split(" ")
  .map(Number);

describe("the pace artwork", () => {
  it("is hidden from assistive technology and takes the page's classes", () => {
    expect(html).toMatch(/^<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/^<svg[^>]*class="hidden lg:block"/);
  });

  it("fills the canvas from edge to edge with evenly spaced bars", () => {
    const steps = bars.slice(1).map((bar, index) => bar.x - bars[index].x);
    const last = bars[bars.length - 1];

    expect(bars[0].x).toBe(0);
    expect(new Set(steps).size).toBe(1);
    expect(steps[0]).toBeGreaterThan(bars[0].width);
    expect(last.x + last.width).toBe(canvasWidth);
  });

  it("centres every bar, the tallest one filling the canvas", () => {
    for (const bar of bars) {
      expect(bar.y + bar.height / 2).toBeCloseTo(canvasHeight / 2);
    }
    expect(Math.max(...bars.map((bar) => bar.height))).toBe(canvasHeight);
  });

  it("shows played bars, then the current one, then those to come", () => {
    const states = bars.map((bar) => bar.state).join(" ");

    expect(states).toMatch(/^(played )+current( upcoming)+$/);
  });
});
