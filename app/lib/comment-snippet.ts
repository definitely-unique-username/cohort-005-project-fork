import { marked, type MarkedToken, type Token } from "marked";

const SNIPPET_LENGTH = 140;

// These sit on their own lines, so their text needs a space around it.
const BLOCKS = new Set([
  "blockquote",
  "code",
  "heading",
  "list",
  "list_item",
  "paragraph",
  "table",
]);

function plainText(token: Token): string {
  // Token also allows for marked extensions, which Cadence has none of.
  const text = textInside(token as MarkedToken);
  return BLOCKS.has(token.type) ? ` ${text} ` : text;
}

function textInside(token: MarkedToken): string {
  switch (token.type) {
    case "list":
      return token.items.map(plainText).join("");
    case "table":
      return [token.header, ...token.rows]
        .flat()
        .map((cell) => cell.tokens.map(plainText).join(""))
        .join(" ");
    case "br":
    case "hr":
    case "space":
      return " ";
    case "checkbox":
    case "def":
      return "";
    default:
      return "tokens" in token && token.tokens
        ? token.tokens.map(plainText).join("")
        : token.text;
  }
}

/** The start of a comment as one line of plain text, without its markdown. */
export function commentSnippet(markdown: string): string {
  const text = marked
    .lexer(markdown)
    .map(plainText)
    .join("")
    .replace(/\s+/g, " ")
    .trim();

  const characters = Array.from(text);
  if (characters.length <= SNIPPET_LENGTH) return text;

  // Cut at a word, unless that would drop most of the line.
  const cut = characters.slice(0, SNIPPET_LENGTH).join("");
  const lastSpace = cut.lastIndexOf(" ");
  const end = lastSpace > SNIPPET_LENGTH / 2 ? lastSpace : cut.length;
  return `${cut.slice(0, end).trimEnd()}…`;
}
