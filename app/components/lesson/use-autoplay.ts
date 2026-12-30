import { useCallback, useEffect, useState } from "react";

const AUTOPLAY_KEY = "cadence-autoplay";

export function useAutoplay() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(AUTOPLAY_KEY) === "true");
    } catch {
      // The browser can block storage; autoplay then stays off.
    }
  }, []);

  const toggle = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem(AUTOPLAY_KEY, String(next));
    } catch {
      // The browser can block storage; the choice then lasts for this page.
    }
  }, [enabled]);

  return [enabled, toggle] as const;
}
