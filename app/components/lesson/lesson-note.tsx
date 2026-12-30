import { useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { MAX_NOTE_LENGTH } from "~/lib/notes";
import { cn, formatRelativeTime } from "~/lib/utils";

export type SavedNote = { body: string; updatedAt: string };

export function LessonNote({ note }: { note: SavedNote | null }) {
  const fetcher = useFetcher<{ ok: boolean; error?: string }>();
  const [body, setBody] = useState(note?.body ?? "");
  const isSaving = fetcher.state !== "idle";
  const error = fetcher.data?.error;
  // The server trims before it measures, so the counter does too.
  const length = body.trim().length;
  const tooLong = length > MAX_NOTE_LENGTH;

  return (
    <fetcher.Form method="post" className="space-y-2">
      <input type="hidden" name="intent" value="save-note" />
      <Textarea
        name="body"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Write down what you want to remember from this lesson..."
        aria-label="Your notes"
        className="min-h-32"
      />

      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={isSaving || tooLong}>
          {isSaving ? "Saving..." : "Save note"}
        </Button>
        {error ? (
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
        ) : (
          note && (
            <span
              suppressHydrationWarning
              className="text-xs text-muted-foreground"
            >
              Last edited {formatRelativeTime(note.updatedAt)}
            </span>
          )
        )}
        <span
          className={cn(
            "ml-auto text-xs",
            tooLong ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {length} / {MAX_NOTE_LENGTH}
        </span>
      </div>

      <p className="text-xs text-muted-foreground">Only you can read this.</p>
    </fetcher.Form>
  );
}
