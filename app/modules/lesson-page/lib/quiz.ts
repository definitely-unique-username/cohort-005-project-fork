import { and, asc, desc, eq } from "drizzle-orm";
import {
  quizAnswers,
  quizAttempts,
  quizOptions,
  quizQuestions,
  quizzes,
} from "~/db/schema";
import type { Db } from "./db";

function getQuestions(db: Db, quizId: number) {
  const questions = db
    .select()
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quizId))
    .orderBy(asc(quizQuestions.position))
    .all();
  const options = db
    .select({
      id: quizOptions.id,
      questionId: quizOptions.questionId,
      optionText: quizOptions.optionText,
      isCorrect: quizOptions.isCorrect,
    })
    .from(quizOptions)
    .innerJoin(quizQuestions, eq(quizOptions.questionId, quizQuestions.id))
    .where(eq(quizQuestions.quizId, quizId))
    .orderBy(asc(quizOptions.id))
    .all();

  return questions.map((question) => ({
    ...question,
    options: options.filter((option) => option.questionId === question.id),
  }));
}

export function getQuiz(db: Db, lessonId: number) {
  const quiz = db
    .select()
    .from(quizzes)
    .where(eq(quizzes.lessonId, lessonId))
    .get();
  if (!quiz) return null;

  return {
    id: quiz.id,
    title: quiz.title,
    passingScore: quiz.passingScore,
    // The options leave without isCorrect, so the answers never reach the
    // browser before the Student submits.
    questions: getQuestions(db, quiz.id).map((question) => ({
      id: question.id,
      questionText: question.questionText,
      questionType: question.questionType,
      position: question.position,
      options: question.options.map(({ id, optionText }) => ({
        id,
        optionText,
      })),
    })),
  };
}

export function getBestAttempt(db: Db, studentId: number, quizId: number) {
  const best = db
    .select({ score: quizAttempts.score, passed: quizAttempts.passed })
    .from(quizAttempts)
    .where(
      and(eq(quizAttempts.userId, studentId), eq(quizAttempts.quizId, quizId))
    )
    .orderBy(desc(quizAttempts.score))
    .limit(1)
    .get();
  return best ?? null;
}

function calculateGrade(score: number): string {
  if (score >= 0.9) return "A";
  if (score >= 0.8) return "B";
  if (score >= 0.7) return "C";
  if (score >= 0.6) return "D";
  return "F";
}

export type QuizSubmission = {
  studentId: number;
  lessonId: number;
  quizId: number;
  /** Question id to the id of the option the Student picked. */
  selectedAnswers: Record<number, number>;
};

type ScoredQuestion = {
  questionId: number;
  correct: boolean;
  selectedOptionId: number | null;
  correctOptionId: number | null;
};

function scoreQuestion(
  question: ReturnType<typeof getQuestions>[number],
  selected: number | undefined
): ScoredQuestion {
  // An unanswered question keeps its correct option to itself.
  if (!selected) {
    return {
      questionId: question.id,
      correct: false,
      selectedOptionId: null,
      correctOptionId: null,
    };
  }
  const correctOptionId =
    question.options.find((option) => option.isCorrect)?.id ?? null;
  return {
    questionId: question.id,
    correct: selected === correctOptionId,
    selectedOptionId: selected,
    correctOptionId,
  };
}

export function submitQuiz(db: Db, submission: QuizSubmission, now: Date) {
  const { studentId, lessonId, quizId, selectedAnswers } = submission;
  const quiz = db
    .select({ id: quizzes.id })
    .from(quizzes)
    .where(and(eq(quizzes.id, quizId), eq(quizzes.lessonId, lessonId)))
    .get();
  if (!quiz) return null;

  const questionResults = getQuestions(db, quizId).map((question) =>
    scoreQuestion(question, selectedAnswers[question.id])
  );
  const totalQuestions = questionResults.length;
  const totalCorrect = questionResults.filter((r) => r.correct).length;
  const score = totalQuestions > 0 ? totalCorrect / totalQuestions : 0;
  const passed = score > 0.7;

  const attemptId = recordAttempt(
    db,
    {
      userId: studentId,
      quizId,
      score,
      passed,
      attemptedAt: now.toISOString(),
    },
    questionResults
  );
  return {
    attemptId,
    score,
    passed,
    grade: calculateGrade(score),
    totalCorrect,
    totalQuestions,
    questionResults,
  };
}

function recordAttempt(
  db: Db,
  values: typeof quizAttempts.$inferInsert,
  questionResults: ScoredQuestion[]
) {
  return db.transaction((tx) => {
    const attempt = tx.insert(quizAttempts).values(values).returning().get();
    const answers = questionResults.flatMap(
      ({ questionId, selectedOptionId }) =>
        selectedOptionId === null
          ? []
          : [{ attemptId: attempt.id, questionId, selectedOptionId }]
    );
    if (answers.length > 0) tx.insert(quizAnswers).values(answers).run();
    return attempt.id;
  });
}
