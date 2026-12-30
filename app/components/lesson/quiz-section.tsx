import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { RotateCcw, Trophy } from "lucide-react";
import { QuizForm } from "~/components/lesson/quiz-form";
import { QuizResults } from "~/components/lesson/quiz-results";
import type { Quiz, QuizResult } from "~/modules/lesson-page/index.server";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";

export function QuizSection({
  lessonId,
  quiz,
  bestAttempt,
}: {
  lessonId: number;
  quiz: Quiz;
  bestAttempt: { score: number; passed: boolean } | null;
}) {
  const fetcher = useFetcher<{ quizResult?: QuizResult }>({
    key: `quiz-${lessonId}`,
  });
  const quizResult = fetcher.data?.quizResult;
  const [showQuiz, setShowQuiz] = useState(!bestAttempt?.passed);
  const [retaking, setRetaking] = useState(false);

  useEffect(() => {
    if (!quizResult || retaking) return;
    const score = `${Math.round(quizResult.score * 100)}%`;
    if (quizResult.passed) {
      toast.success(`Quiz passed! Score: ${score}`);
    } else {
      toast.error(`Quiz not passed. Score: ${score}`);
    }
  }, [quizResult, retaking]);

  if (quizResult && !retaking) {
    return (
      <QuizResults
        quiz={quiz}
        result={quizResult}
        onRetake={() => setRetaking(true)}
      />
    );
  }

  if (!showQuiz && bestAttempt?.passed) {
    return (
      <PassedQuiz
        title={quiz.title}
        score={bestAttempt.score}
        onRetake={() => setShowQuiz(true)}
      />
    );
  }

  return (
    <QuizForm
      quiz={quiz}
      fetcher={fetcher}
      onSubmit={() => setRetaking(false)}
    />
  );
}

function PassedQuiz({
  title,
  score,
  onRetake,
}: {
  title: string;
  score: number;
  onRetake: () => void;
}) {
  return (
    <Card className="mb-8">
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="size-5 text-green-600" />
            <span className="font-medium">{title}</span>
            <span className="text-sm text-muted-foreground">
              — Best score: {Math.round(score * 100)}%
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onRetake}>
            <RotateCcw className="mr-2 size-4" />
            Retake
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
