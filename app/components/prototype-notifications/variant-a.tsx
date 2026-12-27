// PROTOTYPE, throwaway. CHOSEN, with the snippet line taken from C. A: bell beside the Cadence logo, popover list.
// Badge = UNSEEN count, cleared by opening. The dot stays until you click a row.
import { useState } from "react";
import { useNavigate } from "react-router";
import { Popover } from "radix-ui";
import { Bell } from "lucide-react";
import { UserAvatar } from "~/components/user-avatar";
import { cn, formatRelativeTime } from "~/lib/utils";
import { isFromCadence, kindIcon, Sentence } from "./copy";
import { useFeed } from "./feed";

export function VariantABell() {
  const { items, unseen, unread, mark } = useFeed();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next)
          mark("seen", items?.filter((i) => !i.seen).map((i) => i.id) ?? []);
      }}
    >
      <Popover.Trigger
        aria-label={`Notifications, ${unseen} new`}
        className="relative ml-auto rounded-md p-2 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[state=open]:bg-sidebar-accent"
      >
        <Bell className="size-4" />
        {unseen > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          sideOffset={12}
          collisionPadding={12}
          className="z-40 flex max-h-[min(560px,80vh)] w-96 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <button
              disabled={unread === 0}
              onClick={() =>
                mark("read", items!.filter((i) => !i.read).map((i) => i.id))
              }
              className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              Mark all as read
            </button>
          </div>
          <ul className="overflow-y-auto">
            {items?.map((i) => {
              const Icon = kindIcon[i.kind];
              return (
                <li key={i.id}>
                  <button
                    onClick={() => {
                      mark("read", [i.id]);
                      setOpen(false);
                      navigate(i.url);
                    }}
                    className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent"
                  >
                    {isFromCadence(i) ? (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
                        <Icon className="size-4 text-muted-foreground" />
                      </span>
                    ) : (
                      <UserAvatar
                        name={i.actor}
                        avatarUrl={null}
                        className="shrink-0"
                      />
                    )}
                    <span
                      className={cn(
                        "min-w-0 flex-1 leading-snug",
                        i.read && "text-muted-foreground"
                      )}
                    >
                      <Sentence item={i} />
                      {i.snippet && (
                        <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {i.snippet}
                        </span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {formatRelativeTime(i.occurredAt)}
                      </span>
                    </span>
                    {!i.read && (
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-500" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {items?.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              Nothing yet.
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
