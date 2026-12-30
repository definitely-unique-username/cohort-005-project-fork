import { useEffect } from "react";
import { Link, useFetcher, useNavigate } from "react-router";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { Button } from "~/components/ui/button";

type NextLesson = { id: number; title: string } | null;

export function LessonCompletion({
  lessonId,
  courseSlug,
  completed,
  nextLesson,
}: {
  lessonId: number;
  courseSlug: string;
  completed: boolean;
  nextLesson: NextLesson;
}) {
  const fetcher = useFetcher<{ success?: boolean }>({
    key: `mark-complete-${lessonId}`,
  });
  const navigate = useNavigate();
  const justCompleted = fetcher.data?.success;

  useEffect(() => {
    if (justCompleted && nextLesson) {
      navigate(`/courses/${courseSlug}/lessons/${nextLesson.id}`);
    }
  }, [justCompleted, nextLesson, courseSlug, navigate]);

  if (completed || justCompleted) {
    return <Completed courseSlug={courseSlug} nextLesson={nextLesson} />;
  }

  return (
    <fetcher.Form method="post" className="mb-8">
      <input type="hidden" name="intent" value="mark-complete" />
      <Button disabled={fetcher.state !== "idle"}>
        <CompleteLabel
          isMarking={fetcher.state !== "idle"}
          nextLesson={nextLesson}
        />
      </Button>
    </fetcher.Form>
  );
}

function CompleteLabel({
  isMarking,
  nextLesson,
}: {
  isMarking: boolean;
  nextLesson: NextLesson;
}) {
  if (!nextLesson) {
    return (
      <>
        <CheckCircle2 className="mr-2 size-4" />
        {isMarking ? "Marking..." : "Mark as Complete"}
      </>
    );
  }
  if (isMarking) return "Completing...";
  return (
    <>
      Up next: {nextLesson.title}
      <ChevronRight className="ml-1 size-4" />
    </>
  );
}

function Completed({
  courseSlug,
  nextLesson,
}: {
  courseSlug: string;
  nextLesson: NextLesson;
}) {
  return (
    <div className="mb-8 flex items-center gap-3">
      <div className="flex items-center gap-2 text-green-600">
        <CheckCircle2 className="size-5" />
        <span className="font-medium">Lesson completed</span>
      </div>
      {nextLesson && (
        <Link to={`/courses/${courseSlug}/lessons/${nextLesson.id}`}>
          <Button variant="outline" size="sm">
            Up next: {nextLesson.title}
            <ChevronRight className="ml-1 size-4" />
          </Button>
        </Link>
      )}
    </div>
  );
}
