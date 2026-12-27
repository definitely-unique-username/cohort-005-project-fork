// PROTOTYPE, throwaway. Floating variant switcher and sample sender.
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useFeed, VARIANTS, type VariantKey } from "./feed";

export function PrototypeSwitcher() {
  const { variant, setVariant, items, unseen, unread, error, mark, refresh } =
    useFeed();
  const [busy, setBusy] = useState("");
  const keys = Object.keys(VARIANTS) as VariantKey[];
  const cycle = (by: number) =>
    setVariant(
      keys[(keys.indexOf(variant) + by + keys.length) % keys.length]
    );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") cycle(-1);
      if (e.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function send(mode: "all" | "one") {
    setBusy("sending…");
    const body = new FormData();
    body.set("mode", mode);
    const res = await fetch("/api/prototype-notifications", {
      method: "POST",
      body,
    });
    if (!res.ok) return setBusy(`failed: ${res.status}`);
    // Knock takes a second or two to deliver.
    await new Promise((r) => setTimeout(r, 2500));
    await refresh();
    setBusy("");
  }

  if (!import.meta.env.DEV) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-fuchsia-700 px-4 py-2 text-xs text-white shadow-xl">
      <button aria-label="Previous variant" onClick={() => cycle(-1)}>
        <ArrowLeft className="size-4" />
      </button>
      <span className="w-32 text-center font-semibold">
        {variant} ({VARIANTS[variant]})
      </span>
      <button aria-label="Next variant" onClick={() => cycle(1)}>
        <ArrowRight className="size-4" />
      </button>
      <span className="border-l border-white/30 pl-3 tabular-nums">
        {error ??
          (busy ||
            (items
              ? `${items.length} total · ${unseen} unseen · ${unread} unread`
              : "no feed"))}
      </span>
      <button className="underline" onClick={() => send("all")}>
        Fill
      </button>
      <button className="underline" onClick={() => send("one")}>
        +1
      </button>
      <button
        className="underline"
        onClick={() => mark("archived", items?.map((i) => i.id) ?? [])}
      >
        Empty
      </button>
    </div>
  );
}
