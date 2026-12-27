import { useEffect, useId } from "react";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import type { NotificationCategory } from "~/lib/notifications";
import type { PreferenceSwitch } from "~/lib/notification-preferences.server";
import type { action } from "~/routes/api.notification-preferences";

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
    hint: "When someone asks a question on one of your lessons.",
  },
  "discussion-replies": {
    label: "Discussion Replies",
    hint: "When someone replies to your Discussion Question.",
  },
};

/** Pass null when the person's preferences couldn't be loaded. */
export function NotificationPreferencesCard({
  switches,
}: {
  switches: PreferenceSwitch[] | null;
}) {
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
          switches.map((preference) => (
            <PreferenceRow key={preference.category} {...preference} />
          ))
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

function PreferenceRow({ category, enabled }: PreferenceSwitch) {
  const fetcher = useFetcher<typeof action>();
  const id = useId();
  const { label, hint } = COPY[category];
  const isSaving = fetcher.state !== "idle";

  // While saving, show the new value. After a failure this falls back to the
  // loaded one, which is what puts the switch back.
  const pending = fetcher.formData?.get("enabled");
  const checked = pending ? pending === "true" : enabled;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.saved === false) {
      toast.error(`Your ${label} preference wasn't saved. Please try again.`);
    }
  }, [fetcher.state, fetcher.data, label]);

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
        checked={checked}
        onCheckedChange={(next) => {
          // One save at a time, so two can't land in the wrong order.
          if (isSaving) return;
          void fetcher.submit(
            { category, enabled: String(next) },
            { method: "post", action: "/api/notification-preferences" }
          );
        }}
      />
    </div>
  );
}
