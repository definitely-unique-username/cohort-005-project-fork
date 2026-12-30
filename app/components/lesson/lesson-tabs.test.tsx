import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";
import { MAX_NOTE_LENGTH } from "~/lib/notes";
import { LessonTabs } from "./lesson-tabs";

const NOTE = { body: "Rewatch at 4:20", updatedAt: "2026-10-06T12:00:00Z" };

function render(props: {
  currentUserId: number | null;
  note: typeof NOTE | null;
}) {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <LessonTabs
          {...props}
          comments={[]}
          canModerate={false}
          canPost
          instructorName="Sarah Chen"
        />
      ),
    },
  ]);
  return renderToString(<Stub />).replaceAll("<!-- -->", "");
}

/** The state of each tab panel, in page order. */
function panelStates(html: string) {
  return [...html.matchAll(/<div[^>]*role="tabpanel"[^>]*>/g)].map(
    ([tag]) => /data-state="(\w+)"/.exec(tag)?.[1]
  );
}

describe("the lesson tabs", () => {
  it("open on the discussion, with the note ready behind it", () => {
    const html = render({ currentUserId: 1, note: NOTE });

    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(panelStates(html)).toEqual(["active", "inactive"]);
    expect(html).toContain("Rewatch at 4:20</textarea>");
    expect(html).toContain("Last edited");
  });

  it("offer an empty note to a Student who hasn't written one", () => {
    const html = render({ currentUserId: 1, note: null });

    expect(html).toContain(`0 / ${MAX_NOTE_LENGTH}`);
    expect(html).toContain("Only you can read this.");
    expect(html).not.toContain("Last edited");
  });

  it("leave the note out when nobody is signed in", () => {
    const html = render({ currentUserId: null, note: null });

    expect(panelStates(html)).toEqual(["active"]);
    expect(html).not.toContain("Your notes");
  });
});
