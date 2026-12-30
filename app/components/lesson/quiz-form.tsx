import { useState } from "react";
import type { useFetcher } from "react-router";
import { HelpCircle } from "lucide-react";
import type { Quiz } from "~/modules/lesson-page/index.server";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";

type QuizFormProps = {
  quiz: Quiz;
  fetcher: Pick<ReturnType<typeof useFetcher>, "Form" | "state">;
  onSubmit: () => void;
};

export function QuizForm({ quiz, fetcher, onSubmit }: QuizFormProps) {
  const [selected, setSelected] = useState<Record<number, number>>({});
  const allAnswered = quiz.questions.every((q) => selected[q.id] !== undefined);
  const isSubmitting = fetcher.state !== "idle";

  return (
    <Card className="mb-8">
      <CardContent className="p-6">
        <div className="mb-4 flex items-center gap-2">
          <HelpCircle className="size-5 text-primary" />
          <h2 className="text-xl font-semibold">{quiz.title}</h2>
        </div>
        <p className="mb-6 text-sm text-muted-foreground">
          Answer all questions and submit. Passing score:{" "}
          {Math.round(quiz.passingScore * 100)}%.
        </p>

        <fetcher.Form method="post" onSubmit={onSubmit}>
          <input type="hidden" name="intent" value="submit-quiz" />
          <input type="hidden" name="quizId" value={quiz.id} />

          <div className="space-y-6">
            {quiz.questions.map((question, index) => (
              <QuestionField
                key={question.id}
                number={index + 1}
                question={question}
                selectedOptionId={selected[question.id]}
                onSelect={(optionId) =>
                  setSelected((prev) => ({ ...prev, [question.id]: optionId }))
                }
              />
            ))}
          </div>

          <div className="mt-6">
            <Button type="submit" disabled={!allAnswered || isSubmitting}>
              {isSubmitting ? "Submitting..." : "Submit Quiz"}
            </Button>
            {!allAnswered && (
              <p className="mt-2 text-sm text-muted-foreground">
                Please answer all questions before submitting.
              </p>
            )}
          </div>
        </fetcher.Form>
      </CardContent>
    </Card>
  );
}

function QuestionField({
  number,
  question,
  selectedOptionId,
  onSelect,
}: {
  number: number;
  question: Quiz["questions"][number];
  selectedOptionId: number | undefined;
  onSelect: (optionId: number) => void;
}) {
  return (
    <div className="rounded-lg border p-4">
      <p className="mb-3 font-medium">
        {number}. {question.questionText}
      </p>
      <div className="space-y-2">
        {question.options.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-muted"
          >
            <input
              type="radio"
              name={`question-${question.id}`}
              value={option.id}
              checked={selectedOptionId === option.id}
              onChange={() => onSelect(option.id)}
              className="size-4 accent-primary"
            />
            <span className="text-sm">{option.optionText}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
