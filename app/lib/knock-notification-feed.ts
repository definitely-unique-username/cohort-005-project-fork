import Knock, {
  isRequestInFlight,
  NetworkStatus,
  type FeedItem,
  type FetchFeedOptions,
} from "@knocklabs/client";
import { z } from "zod";
import {
  notificationContentSchema,
  type FeedCredentials,
} from "~/lib/notifications";
import {
  retryUntilItWorks,
  type FeedNotification,
  type FeedState,
  type NotificationFeed,
} from "~/lib/notification-feed";

// ─── Knock ───
// The only browser file that knows Knock. It reads back the trigger data laid
// out by knock-notifier.server.ts.

const PAGE_SIZE = 50;

// Renewing this early leaves time to retry before the old token stops working.
const RENEW_BEFORE_EXPIRY_MS = 5 * 60_000;

// Knock limits quick reads, so opening the feed twice in a row reads it once.
const REFRESH_GAP_MS = 2_000;

// The live connection's reply to joining the feed's channel.
const joinedSchema = z.object({
  topic: z.string(),
  event: z.literal("phx_reply"),
  ref: z.string(),
  join_ref: z.string(),
  payload: z.object({ status: z.literal("ok") }),
});

function toNotification(item: FeedItem): FeedNotification[] {
  const content = notificationContentSchema.safeParse({
    kind: item.data?.kind,
    url: item.data?.url,
    data: item.data,
  });
  // Something this version of Cadence can't describe, so there is no row for it.
  if (!content.success) return [];

  const [actor] = item.actors;
  const name = actor && "name" in actor ? actor.name : null;
  const avatar = actor && "avatar" in actor ? actor.avatar : null;

  return [
    {
      ...content.data,
      id: item.id,
      sender:
        typeof name === "string"
          ? { name, avatarUrl: typeof avatar === "string" ? avatar : null }
          : null,
      createdAt: item.inserted_at,
      read: item.read_at !== null,
    },
  ];
}

export function knockNotificationFeed(
  credentials: FeedCredentials,
  renewToken: () => Promise<string>
): NotificationFeed {
  const knock = new Knock(credentials.publicKey);
  knock.authenticate({ id: String(credentials.userId) }, credentials.token, {
    // The server decides what Knock knows about a person.
    identificationStrategy: "skip",
    timeBeforeExpirationInMs: RENEW_BEFORE_EXPIRY_MS,
    // Knock's client doesn't try again, so this only returns with a new token.
    onUserTokenExpiring: async () => {
      const token = await retryUntilItWorks(
        renewToken,
        () => closed,
        (error) =>
          console.error("Could not renew the Notification Feed's token", error)
      );
      return token ?? undefined;
    },
  });
  const feed = knock.feeds.initialize(credentials.feedId, {
    page_size: PAGE_SIZE,
  });

  const listeners = new Set<() => void>();
  let closed = false;
  let status: FeedState["status"] = "loading";
  let olderRequest: "idle" | "loading" | "failed" = "idle";

  // Knock works through "mark all" in the background, so for a while it still
  // reports the old values. Until it catches up, these say what was marked:
  // everything that arrived no later than this.
  let seenUpTo: string | undefined;
  let readUpTo: string | undefined;

  let previous = feed.getState();
  let state = readState();

  function readState(): FeedState {
    const { items, metadata, pageInfo } = feed.getState();
    const isRead = (item: FeedItem) =>
      item.read_at !== null || isUpTo(item, readUpTo);
    const isSeen = (item: FeedItem) =>
      item.seen_at !== null || isUpTo(item, seenUpTo);

    // After a "mark all", only newer Notifications can still count, and those
    // are always in the list.
    const count = (
      reported: number,
      upTo: string | undefined,
      isDone: (item: FeedItem) => boolean
    ) =>
      upTo === undefined
        ? reported
        : Math.min(reported, items.filter((item) => !isDone(item)).length);

    return {
      status,
      notifications: items.flatMap((item) =>
        toNotification(item).map((notification) => ({
          ...notification,
          read: isRead(item),
        }))
      ),
      unseenCount: count(metadata.unseen_count, seenUpTo, isSeen),
      unreadCount: count(metadata.unread_count, readUpTo, isRead),
      older:
        olderRequest !== "idle"
          ? olderRequest
          : pageInfo.after
            ? "more"
            : "none",
    };
  }

  function publish() {
    state = readState();
    for (const listener of listeners) listener();
  }

  // ─── Reading ───
  // Knock's client drops a read when another is under way, including its own
  // read of a Notification that has just arrived. So reads here wait their turn,
  // and a dropped one is made up for.

  let waiting: (() => void)[] = [];
  let catchUpQueued = false;

  const stopWatching = feed.store.subscribe(() => {
    const current = feed.getState();
    const arrivedDuringRead =
      isRequestInFlight(previous.networkStatus) &&
      isRequestInFlight(current.networkStatus) &&
      previous.metadata !== current.metadata;
    previous = current;

    publish();
    const ready = waiting;
    waiting = [];
    for (const resolve of ready) resolve();
    if (arrivedDuringRead) void catchUp();
  });

  /** `options` is called once it's this read's turn, so it sees the latest list. */
  async function read(options: () => FetchFeedOptions) {
    while (isRequestInFlight(feed.getState().networkStatus)) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    const result = await feed.fetch(options());
    const ok = result?.status === "ok";
    // A failed refresh leaves what was already loaded in place.
    if (ok) status = "ready";
    else if (status === "loading") status = "failed";
    publish();
    return ok;
  }

  let topReadAt = 0;
  const readFromTop = () =>
    read(() => {
      topReadAt = Date.now();
      return {};
    });

  /** Fetches whatever arrived while nothing was listening. */
  async function catchUp() {
    if (catchUpQueued) return;
    catchUpQueued = true;

    let countBefore = 0;
    let keptOlderPages = false;
    await read(() => {
      catchUpQueued = false;
      const { items } = feed.getState();
      const [newest] = items;
      countBefore = items.length;
      // Starting again from the top also drops archived Notifications, but it
      // would throw away older pages someone has scrolled to.
      keptOlderPages = items.length > PAGE_SIZE;
      return keptOlderPages && newest ? { before: newest.__cursor } : {};
    });

    // A full page of new ones may not reach down to the ones already listed.
    const added = feed.getState().items.length - countBefore;
    if (keptOlderPages && added >= PAGE_SIZE) await readFromTop();
  }

  // ─── The live connection ───
  // Knock's client opens one socket, closes it while the tab is hidden, and
  // replaces it when the token changes. It doesn't fetch what it missed, so
  // catch up each time it joins.

  let socket: ReturnType<typeof knock.client>["socket"];

  function watchSocket() {
    const current = knock.client().socket;
    if (!current || current === socket) return;
    socket = current;
    current.onMessage((message) => {
      const joined = joinedSchema.safeParse(message);
      if (
        !closed &&
        joined.success &&
        joined.data.topic === feed.socketChannelTopic &&
        joined.data.ref === joined.data.join_ref
      ) {
        void catchUp();
      }
    });
  }

  const authWatch = knock.authStore.subscribe(() => {
    if (!closed) watchSocket();
  });

  return {
    getState: () => state,

    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },

    async load() {
      watchSocket();
      feed.listenForUpdates();
      await readFromTop();
    },

    async refresh() {
      if (status === "loading" || Date.now() - topReadAt < REFRESH_GAP_MS) {
        return;
      }
      await readFromTop();
    },

    async loadOlder() {
      if (olderRequest === "loading") return;
      olderRequest = "loading";
      publish();

      const ok = await read(() => ({
        after: feed.getState().pageInfo.after ?? undefined,
        __loadingType: NetworkStatus.fetchMore,
      }));
      olderRequest = ok ? "idle" : "failed";
      publish();
    },

    async markRead(notificationId) {
      const item = feed
        .getState()
        .items.find(({ id }) => id === notificationId);
      if (!item || item.read_at) return;
      try {
        throwIfRefused(await feed.markAsRead(item));
      } catch (error) {
        // Knock's client has already changed the list. Put back what's true.
        void readFromTop();
        throw error;
      }
    },

    async markAllSeen() {
      const seenBefore = seenUpTo;
      seenUpTo = feed.getState().items[0]?.inserted_at;
      try {
        throwIfRefused(await feed.markAllAsSeen());
      } catch (error) {
        seenUpTo = seenBefore;
        void readFromTop();
        throw error;
      }
    },

    async markAllRead() {
      const readBefore = readUpTo;
      readUpTo = feed.getState().items[0]?.inserted_at;
      try {
        throwIfRefused(await feed.markAllAsRead());
      } catch (error) {
        readUpTo = readBefore;
        void readFromTop();
        throw error;
      }
    },

    close() {
      closed = true;
      stopWatching();
      authWatch();
      listeners.clear();
      feed.dispose();
      knock.logout();
    },
  };
}

function isUpTo(item: FeedItem, time: string | undefined) {
  return time !== undefined && item.inserted_at <= time;
}

/** Knock's client returns some failures instead of throwing them. */
function throwIfRefused(result: unknown) {
  if (result instanceof Error) throw result;
}
