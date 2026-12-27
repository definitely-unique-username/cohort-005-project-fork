// PROTOTYPE, throwaway. B: a page of its own, reached from the sidebar nav.
// Count = UNREAD. Looking at the page changes nothing; only opening a
// Notification or "mark as read" clears it. Full text, grouped by day.
import { useState } from "react";
import { Link, NavLink } from "react-router";
import { Bell, Check, Undo2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { kindIcon, Sentence } from "./copy";
import { useFeed } from "./feed";
import { groupBy, type Item } from "./types";

export function VariantBNavItem() {
  const { unread } = useFeed();
  return (
    <NavLink
      to="/notifications"
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <Bell className="size-4" />
      Notifications
      {unread > 0 && (
        <span className="ml-auto text-xs font-semibold tabular-nums text-sidebar-foreground">
          {unread}
        </span>
      )}
    </NavLink>
  );
}

const actionLabel: Record<Item["kind"], string> = {
  "refund-approved": "View course",
  "refund-declined": "View course",
  "refund-requested": "Review request",
  "seat-claimed": "View team",
  enrollment: "View students",
  question: "Answer",
  reply: "View reply",
};

function dayLabel(iso: string) {
  const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round(
    (midnight(new Date()) - midnight(new Date(iso))) / 86_400_000
  );
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function VariantBPage() {
  const { items, unread, mark } = useFeed();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const shown = items?.filter((i) => !onlyUnread || !i.read) ?? [];
  const days = groupBy(shown, (i) => dayLabel(i.occurredAt));

  return (
    <div className="mx-auto max-w-3xl p-6 lg:p-8">
      <h1 className="text-3xl font-bold">Notifications</h1>
      <div className="mt-4 flex items-center gap-4 border-b pb-3 text-sm">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            onClick={() => setOnlyUnread(v)}
            className={
              onlyUnread === v ? "font-semibold" : "text-muted-foreground"
            }
          >
            {v ? `Unread (${unread})` : "All"}
          </button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          disabled={unread === 0}
          onClick={() =>
            mark("read", items!.filter((i) => !i.read).map((i) => i.id))
          }
        >
          Mark all as read
        </Button>
      </div>

      {items && shown.length === 0 && (
        <p className="py-16 text-center text-muted-foreground">
          {onlyUnread ? "You're all caught up." : "Nothing yet."}
        </p>
      )}

      {days.map(([day, list]) => (
        <section key={day} className="mt-8">
          <h2 className="text-sm font-semibold text-muted-foreground">{day}</h2>
          <ul className="divide-y">
            {list.map((i) => {
              const Icon = kindIcon[i.kind];
              return (
                <li key={i.id} className="flex gap-4 py-5">
                  <Icon
                    className={cn(
                      "mt-0.5 size-5 shrink-0",
                      i.read ? "text-muted-foreground/50" : "text-foreground"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={i.read ? "text-muted-foreground" : ""}>
                      <Sentence item={i} />
                    </p>
                    {i.snippet && (
                      <blockquote className="mt-2 text-sm text-muted-foreground">
                        “{i.snippet.trim()}”
                      </blockquote>
                    )}
                    <div className="mt-3 flex items-center gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link to={i.url} onClick={() => mark("read", [i.id])}>
                          {actionLabel[i.kind]}
                        </Link>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => mark(i.read ? "unread" : "read", [i.id])}
                      >
                        {i.read ? <Undo2 /> : <Check />}
                        {i.read ? "Mark as unread" : "Mark as read"}
                      </Button>
                    </div>
                  </div>
                  <time className="shrink-0 text-xs text-muted-foreground">
                    {new Date(i.occurredAt).toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
