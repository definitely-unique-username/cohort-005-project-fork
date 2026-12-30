import { useEffect, useState, type ComponentProps } from "react";
import { useLocation } from "react-router";
import { MessageSquare, NotebookPen } from "lucide-react";
import { CommentThread } from "~/components/comment-thread";
import { LessonNote, type SavedNote } from "~/components/lesson/lesson-note";
import { Card, CardContent } from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";

/**
 * The Discussion and the Student's own Note, sharing one card. Someone signed
 * out has no Note, so they get the Discussion alone.
 */
export function LessonTabs({
  note,
  ...discussion
}: { note: SavedNote | null } & ComponentProps<typeof CommentThread>) {
  const [tab, setTab] = useState("discussion");
  useShowLinkedComment(() => setTab("discussion"));

  return (
    <Card className="mb-8">
      <CardContent>
        <Tabs value={tab} onValueChange={setTab} className="gap-6">
          <TabsList>
            <TabsTrigger value="discussion">
              <MessageSquare />
              Questions &amp; Discussion
            </TabsTrigger>
            {discussion.currentUserId !== null && (
              <TabsTrigger value="note">
                <NotebookPen />
                Your notes
              </TabsTrigger>
            )}
          </TabsList>

          {/* Both stay mounted so switching tabs keeps an unsaved draft. */}
          <TabsContent
            value="discussion"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <CommentThread {...discussion} />
          </TabsContent>
          {discussion.currentUserId !== null && (
            <TabsContent
              value="note"
              forceMount
              className="data-[state=inactive]:hidden"
            >
              <LessonNote note={note} />
            </TabsContent>
          )}
        </Tabs>
      </CardContent>
    </Card>
  );
}

/**
 * A notification can link to a comment on the lesson already open, with the
 * Note showing. The browser can't scroll to a hidden comment by itself.
 */
function useShowLinkedComment(showDiscussion: () => void) {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (!hash.startsWith("#comment-")) return;
    showDiscussion();
    const frame = requestAnimationFrame(() =>
      document.getElementById(hash.slice(1))?.scrollIntoView()
    );
    return () => cancelAnimationFrame(frame);
    // oxlint-disable-next-line react/exhaustive-deps -- only a navigation may switch the tab
  }, [hash, key]);
}
