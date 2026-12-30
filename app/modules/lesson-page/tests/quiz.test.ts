import { beforeEach, describe, expect, it } from "vitest";
import {
  QuestionType,
  quizAnswers,
  quizAttempts,
  quizOptions,
  quizQuestions,
  quizzes,
} from "~/db/schema";
import { addUser, setUpLessonPage, type Setup } from "./fixtures";

const NOW = new Date("2026-10-06T12:00:00.000Z");

let setup: Setup;
let quiz: ReturnType<typeof addQuiz>;

beforeEach(() => {
  setup = setUpLessonPage();
  quiz = addQuiz(setup.lessons.first.id, 10);
});

/** A quiz whose questions each have a wrong option, then the right one. */
function addQuiz(lessonId: number, questionCount: number) {
  const { db } = setup;
  const { id } = db
    .insert(quizzes)
    .values({ lessonId, title: "Check", passingScore: 0.7 })
    .returning()
    .get();
  // Stored last to first, so only the position puts them in order.
  const questions = Array.from({ length: questionCount }, (_, index) => {
    const position = questionCount - index;
    const question = db
      .insert(quizQuestions)
      .values({
        quizId: id,
        questionText: `Question ${position}`,
        questionType: QuestionType.MultipleChoice,
        position,
      })
      .returning()
      .get();
    const [wrong, right] = [false, true].map(
      (isCorrect) =>
        db
          .insert(quizOptions)
          .values({ questionId: question.id, optionText: "Pick", isCorrect })
          .returning()
          .get().id
    );
    return { id: question.id, wrong, right };
  }).reverse();
  return { id, questions };
}

/** Answers the first `correct` questions right and the rest wrong. */
function submit(correct: number, studentId = setup.user.id) {
  return setup.page.submitQuiz(
    {
      studentId,
      lessonId: setup.lessons.first.id,
      quizId: quiz.id,
      selectedAnswers: Object.fromEntries(
        quiz.questions.map((q, index) => [
          q.id,
          index < correct ? q.right : q.wrong,
        ])
      ),
    },
    NOW
  );
}

describe("getting a quiz", () => {
  it("gives the questions in order without giving the answers away", () => {
    const found = setup.page.getQuiz(setup.lessons.first.id);

    expect(found).toMatchObject({
      id: quiz.id,
      title: "Check",
      passingScore: 0.7,
    });
    expect(found?.questions.map((q) => q.id)).toEqual(
      quiz.questions.map((q) => q.id)
    );
    expect(found?.questions[0]).toEqual({
      id: quiz.questions[0].id,
      questionText: "Question 1",
      questionType: QuestionType.MultipleChoice,
      position: 1,
      options: [
        { id: quiz.questions[0].wrong, optionText: "Pick" },
        { id: quiz.questions[0].right, optionText: "Pick" },
      ],
    });
  });

  it("gives null when the lesson has no quiz", () => {
    expect(setup.page.getQuiz(setup.lessons.second.id)).toBeNull();
  });
});

describe("submitting a quiz", () => {
  it.each([
    [10, "A", true],
    [9, "A", true],
    [8, "B", true],
    [7, "C", false],
    [6, "D", false],
    [5, "F", false],
  ])("scores %i out of 10 as grade %s", (correct, grade, passed) => {
    expect(submit(correct)).toMatchObject({
      score: correct / 10,
      grade,
      passed,
      totalCorrect: correct,
      totalQuestions: 10,
    });
  });

  it("records the attempt and each answer", () => {
    const { db, user } = setup;
    const result = submit(8);

    expect(db.select().from(quizAttempts).all()).toMatchObject([
      {
        id: result?.attemptId,
        userId: user.id,
        quizId: quiz.id,
        score: 0.8,
        passed: true,
        attemptedAt: NOW.toISOString(),
      },
    ]);
    expect(db.select().from(quizAnswers).all()).toHaveLength(10);
  });

  it("shows the right option for a wrong answer, but not a blank one", () => {
    const [wrongly, blank] = quiz.questions;

    const result = setup.page.submitQuiz(
      {
        studentId: setup.user.id,
        lessonId: setup.lessons.first.id,
        quizId: quiz.id,
        selectedAnswers: { [wrongly.id]: wrongly.wrong },
      },
      NOW
    );

    expect(result?.questionResults.slice(0, 2)).toEqual([
      {
        questionId: wrongly.id,
        correct: false,
        selectedOptionId: wrongly.wrong,
        correctOptionId: wrongly.right,
      },
      {
        questionId: blank.id,
        correct: false,
        selectedOptionId: null,
        correctOptionId: null,
      },
    ]);
    expect(setup.db.select().from(quizAnswers).all()).toHaveLength(1);
  });

  it("scores a quiz without questions as zero", () => {
    const empty = addQuiz(setup.lessons.second.id, 0);

    expect(
      setup.page.submitQuiz(
        {
          studentId: setup.user.id,
          lessonId: setup.lessons.second.id,
          quizId: empty.id,
          selectedAnswers: {},
        },
        NOW
      )
    ).toMatchObject({ score: 0, passed: false, totalQuestions: 0 });
  });

  it("records nothing when an answer can't be saved", () => {
    const [question] = quiz.questions;

    expect(() =>
      setup.page.submitQuiz(
        {
          studentId: setup.user.id,
          lessonId: setup.lessons.first.id,
          quizId: quiz.id,
          selectedAnswers: { [question.id]: 99_999 },
        },
        NOW
      )
    ).toThrow();
    expect(setup.db.select().from(quizAttempts).all()).toEqual([]);
  });

  it("refuses a quiz from another lesson", () => {
    const elsewhere = addQuiz(setup.lessons.second.id, 1);

    expect(
      setup.page.submitQuiz(
        {
          studentId: setup.user.id,
          lessonId: setup.lessons.first.id,
          quizId: elsewhere.id,
          selectedAnswers: {},
        },
        NOW
      )
    ).toBeNull();
    expect(setup.db.select().from(quizAttempts).all()).toEqual([]);
  });
});

describe("getting the best attempt", () => {
  it("gives the Student's own highest score on this quiz", () => {
    const { page, user } = setup;
    const other = addUser(setup, "other");
    submit(6);
    submit(8);
    submit(5);
    submit(10, other.id);

    expect(page.getBestAttempt(user.id, quiz.id)).toEqual({
      score: 0.8,
      passed: true,
    });
    expect(page.getBestAttempt(user.id, quiz.id + 1)).toBeNull();
  });
});
