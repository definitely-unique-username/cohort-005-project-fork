// PROTOTYPE, throwaway.
export type Kind =
  | "refund-approved"
  | "refund-declined"
  | "refund-requested"
  | "seat-claimed"
  | "enrollment"
  | "question"
  | "reply";

export type SampleData = {
  kind: Kind;
  /** Backdated so samples spread over several days; Knock's inserted_at can't be. */
  occurredAt: string;
  courseTitle: string;
  lessonTitle?: string;
  snippet?: string;
  amount?: string;
  seatsLeft?: number;
  url: string;
};

export type Item = SampleData & {
  id: string;
  actor: string;
  seen: boolean;
  read: boolean;
};

export function groupBy<K extends string>(items: Item[], key: (i: Item) => K) {
  const groups = new Map<K, Item[]>();
  for (const i of items) groups.set(key(i), [...(groups.get(key(i)) ?? []), i]);
  return [...groups];
}
