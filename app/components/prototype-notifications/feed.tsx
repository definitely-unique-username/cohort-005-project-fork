// PROTOTYPE, throwaway. Headless Knock feed state shared by all three variants,
// plus which variant is showing. No layout lives here.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router";
import type { Item, SampleData } from "./types";

const KNOCK_API = "https://api.knock.app/v1";
const POLL_MS = 4000;

export const VARIANTS = {
  A: "Bell + popover",
  B: "Full page",
  C: "Docked panel",
} as const;
export type VariantKey = keyof typeof VARIANTS;

type Credentials = {
  userId: string;
  userToken: string;
  publicApiKey: string;
  feedChannelId: string;
};
type Status = "seen" | "read" | "unread" | "archived";
type KnockEntry = {
  id: string;
  seen_at: string | null;
  read_at: string | null;
  data: Partial<SampleData> | null;
  actors: { name?: string }[];
};

type FeedContext = {
  items: Item[] | null;
  error: string | null;
  unseen: number;
  unread: number;
  mark: (status: Status, ids: string[]) => Promise<void>;
  refresh: () => Promise<void>;
  variant: VariantKey;
  setVariant: (v: VariantKey) => void;
};

const Context = createContext<FeedContext | null>(null);

export function useFeed() {
  const value = useContext(Context);
  if (!value) throw new Error("PROTOTYPE: useFeed outside FeedProvider");
  return value;
}

export function FeedProvider({
  userId,
  children,
}: {
  userId: number | null;
  children: React.ReactNode;
}) {
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The URL param wins; sessionStorage carries it across in-app links, which
  // don't keep the param.
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("variant");
  const [variant, setVariantState] = useState<VariantKey>(
    fromUrl && fromUrl in VARIANTS ? (fromUrl as VariantKey) : "A"
  );
  useEffect(() => {
    const v = fromUrl ?? sessionStorage.getItem("prototype-variant");
    if (v && v in VARIANTS) {
      setVariantState(v as VariantKey);
      sessionStorage.setItem("prototype-variant", v);
    }
  }, [fromUrl]);
  const setVariant = (v: VariantKey) => {
    setVariantState(v);
    sessionStorage.setItem("prototype-variant", v);
    setParams(
      (p) => {
        p.set("variant", v);
        return p;
      },
      { replace: true, preventScrollReset: true }
    );
  };

  // A new DevUI user means a new token and a different feed.
  useEffect(() => {
    setCreds(null);
    setItems(null);
    setError(null);
    if (!userId) return;
    let live = true;
    fetch("/api/prototype-notifications")
      .then(async (r) => {
        if (!r.ok) throw new Error(`credentials ${r.status}`);
        const c = (await r.json()) as Credentials;
        if (live) setCreds(c);
      })
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [userId]);

  // Bumped when a mark starts and ends, so a poll that overlaps one is dropped
  // instead of briefly undoing it on screen.
  const writes = useRef(0);

  const refresh = useCallback(async () => {
    if (!creds) return;
    const startedAt = writes.current;
    try {
      const res = await fetch(
        `${KNOCK_API}/users/${creds.userId}/feeds/${creds.feedChannelId}?page_size=50`,
        { headers: knockHeaders(creds) }
      );
      if (!res.ok) throw new Error(`Knock feed ${res.status}`);
      const body = (await res.json()) as { entries: KnockEntry[] };
      if (writes.current !== startedAt) return;
      setItems(
        body.entries
          // Skips leftovers from the earlier Knock spike, which have no kind.
          .filter((e) => e.data?.kind)
          .map((e) => ({
            ...(e.data as SampleData),
            id: e.id,
            actor: e.actors[0]?.name ?? "Someone",
            seen: !!e.seen_at,
            read: !!e.read_at,
          }))
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      );
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [creds]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const mark = async (status: Status, ids: string[]) => {
    if (!creds || ids.length === 0) return;
    writes.current++;
    setItems(
      (prev) =>
        prev
          ?.filter((i) => status !== "archived" || !ids.includes(i.id))
          .map((i) =>
            !ids.includes(i.id)
              ? i
              : status === "seen"
                ? { ...i, seen: true }
                : status === "read"
                  ? { ...i, seen: true, read: true }
                  : { ...i, read: false }
          ) ?? null
    );
    const res = await fetch(`${KNOCK_API}/messages/batch/${status}`, {
      method: "POST",
      headers: knockHeaders(creds),
      body: JSON.stringify({ message_ids: ids }),
    });
    writes.current++;
    if (!res.ok) setError(`Knock batch/${status} ${res.status}`);
  };

  return (
    <Context.Provider
      value={{
        items,
        error,
        unseen: items?.filter((i) => !i.seen).length ?? 0,
        unread: items?.filter((i) => !i.read).length ?? 0,
        mark,
        refresh,
        variant,
        setVariant,
      }}
    >
      {children}
    </Context.Provider>
  );
}

function knockHeaders(c: Credentials) {
  return {
    Authorization: `Bearer ${c.publicApiKey}`,
    "X-Knock-User-Token": c.userToken,
    "Content-Type": "application/json",
  };
}
