import { Link } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "~/lib/utils";

type LinkedLesson = { id: number; title: string };

export function LessonNavigation({
  course,
  prevLesson,
  nextLesson,
}: {
  course: { title: string; slug: string };
  prevLesson: LinkedLesson | null;
  nextLesson: LinkedLesson | null;
}) {
  const courseUrl = `/courses/${course.slug}`;

  return (
    <div className="flex items-center justify-between border-t pt-6">
      {prevLesson ? (
        <Link to={`${courseUrl}/lessons/${prevLesson.id}`} className={LINK}>
          <ChevronLeft className="size-4" />
          <LinkText label="Previous" title={prevLesson.title} />
        </Link>
      ) : (
        <div />
      )}

      {nextLesson ? (
        <Link
          to={`${courseUrl}/lessons/${nextLesson.id}`}
          className={cn(LINK, "text-right")}
        >
          <LinkText label="Next" title={nextLesson.title} />
          <ChevronRight className="size-4" />
        </Link>
      ) : (
        <Link to={courseUrl} className={LINK}>
          <LinkText label="Back to" title={course.title} />
          <ChevronRight className="size-4" />
        </Link>
      )}
    </div>
  );
}

const LINK =
  "flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground";

function LinkText({ label, title }: { label: string; title: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium text-foreground">{title}</div>
    </div>
  );
}
