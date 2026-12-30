import {
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";
import type { Quiz, QuizResult } from "~/modules/lesson-page/index.server";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { cn } from "~/lib/utils";

export function QuizResults({
  quiz,
  result,
  onRetake,
}: {
  quiz: Quiz;
  result: QuizResult;
  onRetake: () => void;
}) {
  return (
    <Card className="mb-8">
      <CardContent className="p-6">
        <div className="mb-4 flex items-center gap-2">
          <HelpCircle className="size-5 text-primary" />
          <h2 className="text-xl font-semibold">{quiz.title}</h2>
        </div>

        <ScoreSummary result={result} />

        <div className="space-y-4">
          {quiz.questions.map((question, index) => (
            <QuestionOutcome
              key={question.id}
              number={index + 1}
              question={question}
              result={result.questionResults.find(
                (r) => r.questionId === question.id
              )}
            />
          ))}
        </div>

        {!result.passed && (
          <div className="mt-6">
            <Button variant="outline" onClick={onRetake}>
              <RotateCcw className="mr-2 size-4" />
              Retake Quiz
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ScoreSummary({ result }: { result: QuizResult }) {
  return (
    <div
      className={cn(
        "mb-6 rounded-lg p-4",
        result.passed
          ? "bg-green-50 dark:bg-green-950"
          : "bg-red-50 dark:bg-red-950"
      )}
    >
      <div className="flex items-center gap-3">
        {result.passed ? (
          <Trophy className="size-8 text-green-600" />
        ) : (
          <XCircle className="size-8 text-red-600" />
        )}
        <div>
          <p
            className={cn(
              "text-lg font-semibold",
              result.passed
                ? "text-green-700 dark:text-green-400"
                : "text-red-700 dark:text-red-400"
            )}
          >
            {result.passed ? "You passed!" : "Not quite — try again!"}
          </p>
          <p className="text-sm text-muted-foreground">
            Score: {result.totalCorrect}/{result.totalQuestions} (
            {Math.round(result.score * 100)}%) — Grade: {result.grade}
          </p>
        </div>
      </div>
    </div>
  );
}

function QuestionOutcome({
  number,
  question,
  result,
}: {
  number: number;
  question: Quiz["questions"][number];
  result: QuizResult["questionResults"][number] | undefined;
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="mb-2 flex items-start gap-2">
        {result?.correct ? (
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600" />
        ) : (
          <XCircle className="mt-0.5 size-5 shrink-0 text-red-600" />
        )}
        <p className="font-medium">
          {number}. {question.questionText}
        </p>
      </div>
      <div className="ml-7 space-y-1">
        {question.options.map((option) => {
          const isSelected = result?.selectedOptionId === option.id;
          const isCorrect = result?.correctOptionId === option.id;
          return (
            <p
              key={option.id}
              className={cn(
                "text-sm",
                isCorrect && "font-medium text-green-700 dark:text-green-400",
                isSelected &&
                  !isCorrect &&
                  "text-red-600 line-through dark:text-red-400"
              )}
            >
              {isCorrect ? "✓ " : isSelected ? "✗ " : "  "}
              {option.optionText}
            </p>
          );
        })}
      </div>
    </div>
  );
}
