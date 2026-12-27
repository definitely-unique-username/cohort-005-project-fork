// PROTOTYPE, throwaway. The words and icon for each kind of Notification.
import {
  CircleCheck,
  CircleX,
  GraduationCap,
  MessageCircleQuestion,
  Receipt,
  Reply,
  Ticket,
} from "lucide-react";
import type { Item, Kind } from "./types";

export const kindIcon: Record<Kind, typeof Reply> = {
  "refund-approved": CircleCheck,
  "refund-declined": CircleX,
  "refund-requested": Receipt,
  "seat-claimed": Ticket,
  enrollment: GraduationCap,
  question: MessageCircleQuestion,
  reply: Reply,
};

/** Refund decisions come from Cadence, not from a named Platform Admin. */
export const isFromCadence = (i: Item) =>
  i.kind === "refund-approved" || i.kind === "refund-declined";

export function Sentence({ item: i }: { item: Item }) {
  const b = (s?: string) => <span className="font-medium">{s}</span>;
  switch (i.kind) {
    case "refund-approved":
      return <>Your refund for {b(i.courseTitle)} was approved</>;
    case "refund-declined":
      return <>Your refund for {b(i.courseTitle)} was declined</>;
    case "refund-requested":
      return (
        <>
          {b(i.actor)} asked for a {i.amount} refund on {b(i.courseTitle)}
        </>
      );
    case "seat-claimed":
      return (
        <>
          {b(i.actor)} claimed a seat on {b(i.courseTitle)}. {i.seatsLeft} left
        </>
      );
    case "enrollment":
      return (
        <>
          {b(i.actor)} enrolled in {b(i.courseTitle)}
        </>
      );
    case "question":
      return (
        <>
          {b(i.actor)} asked a question on {b(i.lessonTitle)}
        </>
      );
    case "reply":
      return (
        <>
          {b(i.actor)} replied to your question on {b(i.lessonTitle)}
        </>
      );
  }
}
