// PROTOTYPE: throwaway. A raw state panel for the vendor-fit spike. How the
// Notification Feed should look is a separate ticket; this is not a proposal.
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import Knock, {
  type Feed,
  type FeedStoreState,
  type PreferenceSet,
} from "@knocklabs/client";
import { Button } from "~/components/ui/button";

export interface KnockSession {
  userId: string;
  userToken: string;
  publicKey: string;
  feedId: string;
}

export function PrototypeKnockPanel({
  session,
  userName,
}: {
  session: KnockSession;
  userName: string;
}) {
  const [client, setClient] = useState<{ knock: Knock; feed: Feed } | null>(null);
  const [state, setState] = useState<FeedStoreState | null>(null);
  const [prefs, setPrefs] = useState<PreferenceSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const enrollment = useFetcher();

  // The layout loader re-signs a token on every revalidation. Only the user id
  // should rebuild the client, so the newest token is read through a ref.
  const latest = useRef(session);
  latest.current = session;

  useEffect(() => {
    const { userId, userToken, publicKey, feedId } = latest.current;
    const knock = new Knock(publicKey);
    // "skip": the server owns user data, the browser never writes it.
    knock.authenticate({ id: userId }, userToken, {
      identificationStrategy: "skip",
    });
    const feed = knock.feeds.initialize(feedId);
    const unsubscribe = feed.store.subscribe((next) => setState({ ...next }));
    feed.listenForUpdates();
    feed.fetch().then((result) => {
      if (result?.status === "error") setError(JSON.stringify(result.data));
    });
    knock.preferences.get().then(setPrefs, (e) => setError(String(e)));
    setClient({ knock, feed });
    setState(null);
    setPrefs(null);
    setError(null);
    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
      else (unsubscribe as { unsubscribe(): void }).unsubscribe();
      knock.logout();
    };
  }, [session.userId]);

  const enrollmentPref = prefs?.categories?.enrollments;
  const optedIn =
    typeof enrollmentPref === "object" &&
    "channel_types" in enrollmentPref &&
    enrollmentPref.channel_types.in_app_feed === true;

  async function toggleOptIn() {
    if (!client) return;
    setPrefs(
      await client.knock.preferences.set({
        ...(prefs ?? {}),
        categories: {
          ...(prefs?.categories ?? {}),
          enrollments: { channel_types: { in_app_feed: !optedIn, email: false } },
        },
      } as Parameters<Knock["preferences"]["set"]>[0])
    );
  }

  const feed = client?.feed;
  return (
    <div
      data-testid="knock-panel"
      className="fixed right-4 top-4 z-50 max-h-[80vh] w-96 overflow-auto rounded-lg border-2 border-dashed border-amber-500 bg-background p-3 text-xs shadow-lg"
    >
      <button className="font-semibold" onClick={() => setOpen(!open)}>
        PROTOTYPE Knock: {userName} (id {session.userId})
      </button>
      <div data-testid="knock-counts">
        unread {state?.metadata.unread_count ?? "?"} · unseen{" "}
        {state?.metadata.unseen_count ?? "?"} · total{" "}
        {state?.metadata.total_count ?? "?"} · {state?.networkStatus ?? "loading"}
      </div>
      {error && <div className="text-red-600">{error}</div>}
      {open && (
        <>
          <div className="my-2 flex flex-wrap gap-1">
            <Button size="sm" variant="outline" onClick={() => feed?.markAllAsSeen()}>
              All seen
            </Button>
            <Button size="sm" variant="outline" onClick={() => feed?.markAllAsRead()}>
              All read
            </Button>
            <Button size="sm" variant="outline" onClick={toggleOptIn}>
              Enrollments: {optedIn ? "on" : "off"}
            </Button>
            <enrollment.Form method="post" action="/api/prototype-knock">
              <Button size="sm" variant="outline" type="submit">
                Fake Enrollment
              </Button>
            </enrollment.Form>
          </div>
          <ul data-testid="knock-items" className="space-y-2">
            {state?.items.map((item) => (
              <li key={item.id} className="border-t pt-1">
                {item.blocks.map((block) =>
                  "rendered" in block ? (
                    <div
                      key={block.name}
                      dangerouslySetInnerHTML={{ __html: block.rendered }}
                    />
                  ) : null
                )}
                {item.read_at ? "read" : "unread"} · {item.seen_at ? "seen" : "unseen"}{" "}
                <button
                  className="underline"
                  onClick={() =>
                    item.read_at ? feed?.markAsUnread(item) : feed?.markAsRead(item)
                  }
                >
                  mark {item.read_at ? "unread" : "read"}
                </button>
              </li>
            ))}
          </ul>
          <pre data-testid="knock-prefs" className="mt-2 whitespace-pre-wrap">
            {JSON.stringify(prefs?.categories ?? null, null, 1)}
          </pre>
        </>
      )}
    </div>
  );
}
