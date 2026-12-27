import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link } from "react-router";
import {
  Bell,
  Check,
  GraduationCap,
  MessageSquare,
  Receipt,
  Settings,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { UserAvatar } from "~/components/user-avatar";
import {
  connectNotificationFeed,
  emptyFeed,
  retryUntilItWorks,
  type FeedNotification,
  type FeedState,
  type NotificationFeed,
} from "~/lib/notification-feed";
import { cn, formatPrice, formatRelativeTime } from "~/lib/utils";

const NOT_CONNECTED = emptyFeed("loading");
const UNAVAILABLE = emptyFeed("failed");

/**
 * The person's feed, opened once per mount. Depends on the user id alone, so
 * the layout reloading its data doesn't reconnect.
 */
function useNotificationFeed(userId: number) {
  const [feed, setFeed] = useState<NotificationFeed>(NOT_CONNECTED);

  useEffect(() => {
    let current = true;
    let opened: NotificationFeed | undefined;

    function onFailure(error: unknown) {
      console.error("Could not open the Notification Feed", error);
      if (current) setFeed(UNAVAILABLE);
    }

    async function open() {
      const connected = await retryUntilItWorks(
        () => connectNotificationFeed(userId),
        () => !current,
        onFailure
      );
      if (!connected) return;
      if (!current) return connected.close();
      opened = connected;
      setFeed(connected);
      await connected.load().catch(onFailure);
    }
    void open();

    return () => {
      current = false;
      opened?.close();
      setFeed(NOT_CONNECTED);
    };
  }, [userId]);

  const state = useSyncExternalStore(
    feed.subscribe,
    feed.getState,
    feed.getState
  );
  return { feed, state };
}

const PURCHASE_KINDS = {
  individual_purchase: "Individual Purchase",
  team_licence: "Team Licence",
};

/** What each kind of Notification says. */
function describe(notification: FeedNotification) {
  const sender = notification.sender?.name ?? "Cadence";
  switch (notification.kind) {
    case "discussion-question":
      return {
        icon: <MessageSquare />,
        title: `${sender} asked a Discussion Question`,
        context: `${notification.data.lessonTitle}: “${notification.data.snippet}”`,
      };
    case "discussion-reply":
      return {
        icon: <MessageSquare />,
        title: `${sender} replied to your Discussion Question`,
        context: `${notification.data.lessonTitle}: “${notification.data.snippet}”`,
      };
    case "new-enrollment":
      return {
        icon: <GraduationCap />,
        title: `${sender} enrolled on your course`,
        context: notification.data.courseTitle,
      };
    case "seat-claimed": {
      const { courseTitle, unclaimedSeats } = notification.data;
      // The count comes first, so a long course title can't cut it off.
      return {
        icon: <Ticket />,
        title: `${sender} claimed a Seat on your Team Licence`,
        context: `${unclaimedSeats} ${unclaimedSeats === 1 ? "Seat" : "Seats"} left · ${courseTitle}`,
      };
    }
    case "refund-request-received": {
      const { amount, courseTitle } = notification.data;
      return {
        icon: <Receipt />,
        title: "Your Refund Request is under review",
        context: `${formatPrice(amount)} for ${courseTitle}`,
      };
    }
    // The line is cut off when it's long, so what matters most comes first.
    case "refund-request-approved":
    case "refund-request-declined": {
      const { courseTitle, purchaseKind, decisionNote } = notification.data;
      const declined = notification.kind === "refund-request-declined";
      return {
        icon: <Receipt />,
        title: `${sender} ${declined ? "declined" : "approved"} your Refund Request`,
        context: [
          declined && "You can ask again",
          decisionNote && `“${decisionNote}”`,
          courseTitle,
          PURCHASE_KINDS[purchaseKind],
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }
    case "open-refund-request": {
      const { amount, courseTitle, reason } = notification.data;
      return {
        icon: <Receipt />,
        title: `${sender} raised a ${formatPrice(amount)} Refund Request`,
        context: `${courseTitle}: “${reason}”`,
      };
    }
  }
}

/** Give this a key of the user's id, so nothing carries over between people. */
export function NotificationBell({ userId }: { userId: number }) {
  const { feed, state } = useNotificationFeed(userId);
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const { status, notifications, unseenCount, unreadCount, older } = state;

  // How many were unseen when marking them last failed. A failure brings the
  // count back, and trying again at once could go on for as long as an outage.
  const failedToMark = useRef(0);

  // Also runs when the feed finishes loading after it was opened.
  useEffect(() => {
    if (open && status === "ready" && unseenCount > failedToMark.current) {
      feed.markAllSeen().catch((error: unknown) => {
        failedToMark.current = Math.max(failedToMark.current, unseenCount);
        console.error("Could not mark Notifications as seen", error);
      });
    }
  }, [feed, open, status, unseenCount]);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) return;
    failedToMark.current = 0;
    // An open feed isn't told when a comment's Notification is archived.
    void feed.refresh();
  }

  function markRead(notification: FeedNotification) {
    feed.markRead(notification.id).catch(() => {
      toast.error("That Notification couldn't be marked as read.");
    });
  }

  function markAllRead() {
    if (unreadCount === 0) return;
    feed.markAllRead().catch(() => {
      toast.error("Your Notifications couldn't be marked as read.");
    });
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        aria-label={
          unseenCount > 0
            ? `Notifications, ${unseenCount} new`
            : "Notifications"
        }
        className="relative rounded-md p-2 text-sidebar-foreground/70 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Bell className="size-4" />
        {unseenCount > 0 && (
          <span
            aria-hidden
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
          >
            {unseenCount > 9 ? "9+" : unseenCount}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent
        side="right"
        align="start"
        sideOffset={24}
        collisionPadding={8}
        aria-labelledby={headingId}
        className="flex max-h-(--radix-popover-content-available-height) w-[26rem] flex-col overflow-hidden rounded-xl p-0 shadow-2xl"
      >
        <div className="flex items-center gap-2 bg-muted/60 px-4 py-3">
          <Bell className="size-4" />
          <h2 id={headingId} className="font-semibold">
            Notifications
          </h2>
          <button
            type="button"
            onClick={markAllRead}
            // Not `disabled`, which would drop keyboard focus once used.
            aria-disabled={unreadCount === 0}
            className="ml-auto rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            Mark all as read
          </button>
          <Link
            to="/settings#notifications"
            onClick={() => setOpen(false)}
            aria-label="Notification settings"
            className="rounded-md p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Settings className="size-4" />
          </Link>
        </div>

        {notifications.length > 0 || older !== "none" ? (
          <ul className="flex-1 overflow-y-auto">
            {notifications.map((notification) => (
              <NotificationRow
                key={notification.id}
                notification={notification}
                onMarkRead={() => markRead(notification)}
                onOpen={() => {
                  markRead(notification);
                  if (notification.url) setOpen(false);
                }}
              />
            ))}
            <OlderNotifications
              older={older}
              onLoad={() => void feed.loadOlder()}
            />
          </ul>
        ) : (
          <p
            role="status"
            className="p-8 text-center text-sm text-muted-foreground"
          >
            {status === "loading" && "Loading…"}
            {status === "failed" && "Your Notifications couldn't be loaded."}
            {status === "ready" && "You're all caught up."}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The end of the list. Loads the next page as it comes into view. */
function OlderNotifications({
  older,
  onLoad,
}: {
  older: FeedState["older"];
  onLoad: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const load = useEffectEvent(onLoad);

  // Watches afresh after each page, in case the end is still in view.
  useEffect(() => {
    if (older !== "more" || !ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) load();
      },
      { root: ref.current.parentElement, rootMargin: "200px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [older]);

  if (older === "none") return null;
  return (
    <li ref={ref} className="p-3 text-center text-xs text-muted-foreground">
      {older === "failed" ? (
        <>
          Older Notifications couldn't be loaded.{" "}
          <button
            type="button"
            onClick={onLoad}
            className="rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </>
      ) : (
        "Loading…"
      )}
    </li>
  );
}

function NotificationRow({
  notification,
  onMarkRead,
  onOpen,
}: {
  notification: FeedNotification;
  onMarkRead: () => void;
  onOpen: () => void;
}) {
  const { icon, title, context } = describe(notification);
  const { url, sender, read, createdAt } = notification;

  const rowRef = useRef<HTMLLIElement>(null);

  const className =
    "flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  const content = (
    <>
      {/* Decorative: the title already names the sender. */}
      <span aria-hidden className="relative shrink-0">
        {sender ? (
          <UserAvatar
            name={sender.name}
            avatarUrl={sender.avatarUrl}
            className={cn("size-9", read && "opacity-60")}
          />
        ) : (
          <span
            className={cn(
              "flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground",
              read && "opacity-60"
            )}
          >
            C
          </span>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-popover text-muted-foreground ring-1 ring-border [&_svg]:size-2.5">
          {icon}
        </span>
      </span>

      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-sm wrap-anywhere",
            !read && "font-semibold"
          )}
        >
          {!read && <span className="sr-only">Unread: </span>}
          {title}
        </span>
        <span className="flex gap-1 text-xs text-muted-foreground">
          <span className="truncate">{context}</span>
          <span className="shrink-0">· {formatRelativeTime(createdAt)}</span>
        </span>
      </span>
    </>
  );

  return (
    <li ref={rowRef} className="flex items-center hover:bg-accent">
      {url ? (
        <Link to={url} onClick={onOpen} className={className}>
          {content}
        </Link>
      ) : (
        <button type="button" onClick={onOpen} className={className}>
          {content}
        </button>
      )}
      {!read && (
        <button
          type="button"
          aria-label={`Mark as read: ${title}`}
          title="Mark as read"
          onClick={() => {
            onMarkRead();
            // This button is about to go, so keep keyboard focus on its row.
            rowRef.current?.querySelector<HTMLElement>("a, button")?.focus();
          }}
          className="mr-3 shrink-0 rounded-md p-1.5 text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Check className="size-4" />
        </button>
      )}
    </li>
  );
}
