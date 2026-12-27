// PROTOTYPE, throwaway. C: a column docked beside the page that stays open
// while you work through it. Grouped by what it's about, bursts collapsed.
// No number, just a dot. SEEN = READ: closing the panel clears everything.
import { useState } from "react";
import { NavLink } from "react-router";
import { Bell, ChevronRight, X } from "lucide-react";
import { cn, formatRelativeTime } from "~/lib/utils";
import { kindIcon, Sentence } from "./copy";
import { useFeed } from "./feed";
import { groupBy, type Item, type Kind } from "./types";

export function VariantCToggle({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  const { unread } = useFeed();
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      className={cn(
        "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-sidebar-accent",
        open ? "bg-sidebar-accent" : "text-sidebar-foreground/70"
      )}
    >
      <span className="relative">
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-blue-500 ring-2 ring-sidebar" />
        )}
      </span>
      Notifications
    </button>
  );
}

const burstLabel: Partial<Record<Kind, (n: number) => string>> = {
  enrollment: (n) => `${n} new enrollments`,
  "seat-claimed": (n) => `${n} seats claimed`,
};

export function VariantCPanel({ onClose }: { onClose: () => void }) {
  const { items } = useFeed();
  const groups = groupBy(items ?? [], (i) => i.courseTitle);

  return (
    <aside className="flex h-screen w-80 shrink-0 flex-col border-r bg-background">
      <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        <h2 className="text-sm font-semibold">Notifications</h2>
        <button
          onClick={onClose}
          aria-label="Close notifications"
          className="rounded-md p-1 text-muted-foreground hover:bg-accent"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto pb-24">
        {items?.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Nothing yet.
          </p>
        )}
        {groups.map(([course, list]) => (
          <section key={course} className="border-b py-3">
            <h3 className="truncate px-4 pb-1 text-xs font-semibold text-muted-foreground">
              {course}
            </h3>
            <CourseGroup items={list} />
          </section>
        ))}
      </div>
    </aside>
  );
}

function CourseGroup({ items }: { items: Item[] }) {
  const byKind = groupBy(items, (i) => i.kind);
  return byKind.map(([kind, list]) => {
    const label = burstLabel[kind];
    return label && list.length > 1 ? (
      <Burst key={kind} label={label(list.length)} items={list} />
    ) : (
      list.map((i) => <Row key={i.id} item={i} />)
    );
  });
}

function Burst({ label, items }: { label: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const Icon = kindIcon[items[0].kind];
  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-accent"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span
          className={cn("flex-1", items.some((i) => !i.read) && "font-semibold")}
        >
          {label}
        </span>
        <ChevronRight
          className={cn("size-4 text-muted-foreground", open && "rotate-90")}
        />
      </button>
      {open && items.map((i) => <Row key={i.id} item={i} />)}
    </div>
  );
}

function Row({ item: i }: { item: Item }) {
  const Icon = kindIcon[i.kind];
  return (
    <NavLink
      to={i.url}
      className={cn(
        "flex gap-2.5 px-4 py-2 text-sm hover:bg-accent",
        !i.read && "bg-blue-500/5"
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 leading-snug">
        <Sentence item={i} />
        {i.snippet && (
          <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
            {i.snippet}
          </span>
        )}
        <span className="block text-xs text-muted-foreground">
          {formatRelativeTime(i.occurredAt)}
        </span>
      </span>
    </NavLink>
  );
}
