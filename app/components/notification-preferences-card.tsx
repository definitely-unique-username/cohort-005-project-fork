import { useId, useState } from "react";
import { useRevalidator } from "react-router";
import { toast } from "sonner";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import type { NotificationCategory } from "~/lib/notifications";
import type { PreferenceSwitch } from "~/lib/notification-preferences.server";

const COPY: Record<NotificationCategory, { label: string; hint: string }> = {
  "refund-request-updates": {
    label: "Refund Request updates",
    hint: "When we receive or decide a Refund Request you raised.",
  },
  "open-refund-requests": {
    label: "Open Refund Requests",
    hint: "When a buyer raises a Refund Request.",
  },
  "seat-claims": {
    label: "Seat claims",
    hint: "When a Student claims a Seat on your Team Licence.",
  },
  enrollments: {
    label: "Enrollments",
    hint: "When a Student enrolls on one of your courses.",
  },
  "discussion-questions": {
    label: "Discussion Questions",
    hint: "When someone asks a Discussion Question on one of your lessons.",
  },
  "discussion-replies": {
    label: "Discussion Replies",
    hint: "When someone replies to your Discussion Question.",
  },
};

type Change = { category: NotificationCategory; enabled: boolean };

/** False for any failure, including no connection. */
async function saveChange({ category, enabled }: Change): Promise<boolean> {
  try {
    const response = await fetch("/api/notification-preferences", {
      method: "POST",
      body: new URLSearchParams({ category, enabled: String(enabled) }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Pass null when the person's preferences couldn't be loaded. */
export function NotificationPreferencesCard({
  switches,
}: {
  switches: PreferenceSwitch[] | null;
}) {
  const { revalidate } = useRevalidator();
  // One save at a time across the whole card. Someone's first save writes every
  // category, so two at once could undo each other.
  const [saving, setSaving] = useState<Change | null>(null);

  // Not a fetcher: a request that fails there replaces the whole page with the
  // error page, and here the switch only needs to go back.
  async function save(change: Change) {
    if (saving) return;
    setSaving(change);
    if (await saveChange(change)) {
      await revalidate();
    } else {
      const { label } = COPY[change.category];
      toast.error(`Your ${label} preference wasn't saved. Please try again.`);
    }
    setSaving(null);
  }

  return (
    // The Notification Feed's gear icon links to this id.
    <Card id="notifications" className="mt-8 max-w-md scroll-mt-6">
      <CardHeader>
        <h2 className="text-lg font-semibold">Notifications</h2>
        <p className="text-sm text-muted-foreground">
          Choose what appears in your Notification Feed.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {switches ? (
          switches.map(({ category, enabled }) => {
            const isSaving = saving?.category === category;
            return (
              <PreferenceRow
                key={category}
                category={category}
                // The new value while it saves. After a failure this falls back
                // to the loaded one, which is what puts the switch back.
                checked={isSaving ? saving.enabled : enabled}
                isSaving={isSaving}
                isBlocked={saving !== null}
                onChange={(next) => void save({ category, enabled: next })}
              />
            );
          })
        ) : (
          <p className="text-sm text-muted-foreground">
            Your notification preferences couldn&apos;t be loaded. Try again
            later.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function PreferenceRow({
  category,
  checked,
  isSaving,
  isBlocked,
  onChange,
}: {
  category: NotificationCategory;
  checked: boolean;
  isSaving: boolean;
  /** While any switch is saving. */
  isBlocked: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  const { label, hint } = COPY[category];

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        aria-busy={isSaving}
        // Not `disabled`, which would drop keyboard focus.
        aria-disabled={isBlocked}
        className="aria-disabled:cursor-not-allowed"
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}
