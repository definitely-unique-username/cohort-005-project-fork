import Knock, { type FeedItem } from "@knocklabs/client";
import {
  notificationContentSchema,
  type FeedCredentials,
} from "~/lib/notifications";
import type {
  FeedNotification,
  FeedState,
  NotificationFeed,
} from "~/lib/notification-feed";

// ─── Knock ───
// The only browser file that knows Knock. It reads back the trigger data laid
// out by knock-notifier.server.ts.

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
  credentials: FeedCredentials
): NotificationFeed {
  const knock = new Knock(credentials.publicKey);
  knock.authenticate({ id: String(credentials.userId) }, credentials.token, {
    // The server decides what Knock knows about a person.
    identificationStrategy: "skip",
  });
  const feed = knock.feeds.initialize(credentials.feedId);

  const listeners = new Set<() => void>();
  let status: FeedState["status"] = "loading";
  let state = readState();

  function readState(): FeedState {
    const { items, metadata } = feed.getState();
    return {
      status,
      notifications: items.flatMap(toNotification),
      unseenCount: metadata.unseen_count,
    };
  }

  function publish() {
    state = readState();
    for (const listener of listeners) listener();
  }

  const stopWatching = feed.store.subscribe(publish);

  return {
    getState: () => state,

    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },

    async load() {
      const result = await feed.fetch();
      // A failed refresh leaves what was already loaded in place.
      if (result?.status === "ok") status = "ready";
      else if (status === "loading") status = "failed";
      publish();
    },

    async markRead(notificationId) {
      const item = feed
        .getState()
        .items.find(({ id }) => id === notificationId);
      if (item && !item.read_at) await feed.markAsRead(item);
    },

    async markAllSeen() {
      await feed.markAllAsSeen();
    },

    close() {
      stopWatching();
      listeners.clear();
      feed.dispose();
      knock.logout();
    },
  };
}
