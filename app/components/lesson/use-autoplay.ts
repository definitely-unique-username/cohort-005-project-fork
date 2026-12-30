import { useCallback, useEffect, useState } from "react";

const AUTOPLAY_KEY = "cadence-autoplay";

// Storage throws when the browser blocks it. Autoplay then lasts for the page.
export function useAutoplay() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(AUTOPLAY_KEY) === "true");
    } catch {
      setEnabled(false);
    }
  }, []);

  const toggle = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem(AUTOPLAY_KEY, String(next));
    } catch {
      return;
    }
  }, [enabled]);

  return [enabled, toggle] as const;
}
