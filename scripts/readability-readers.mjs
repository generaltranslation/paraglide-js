/**
 * Reads the user-facing text out of a file as a list of blocks.
 *
 * @typedef {object} Block
 * @property {string} text The text as a reader sees it.
 * @property {{ start: number, end: number }[]} opaque Ranges to read as one word, such as inline code.
 * @property {{ start: number, line: number }[]} lines Maps offsets in the text to source lines.
 */
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfm } from "micromark-extension-gfm";
import ts from "typescript";

/** @returns {Block[]} */
export function readBlocks(file, source) {
  if (file.endsWith(".md")) return [...markdownBlocks(source)];
  if (file.endsWith(".json")) return [...jsonBlocks(file, source)];
  return [...codeBlocks(file, source)];
}

// Markdown

function* markdownBlocks(source, firstLine = 1) {
  const tree = fromMarkdown(source, {
    extensions: [gfm(), frontmatter()],
    mdastExtensions: [gfmFromMarkdown(), frontmatterFromMarkdown()],
  });
  yield* visit(tree);

  function* visit(node) {
    const line = node.position.start.line + firstLine - 1;
    if (["paragraph", "heading", "tableCell"].includes(node.type)) {
      yield inlineText(node, firstLine);
      yield* altTexts(node);
    } else if (node.type === "html") {
      yield* htmlBlocks(node.value, line);
    } else if (node.type === "yaml") {
      yield* frontmatterBlocks(node.value, line + 1);
    } else {
      for (const child of node.children ?? []) yield* visit(child);
    }
  }

  function* altTexts(node) {
    if (node.type === "image" && node.alt) {
      yield plainText(node.alt, node.position.start.line + firstLine - 1);
    }
    for (const child of node.children ?? []) yield* altTexts(child);
  }
}

function inlineText(block, firstLine) {
  let text = "";
  const opaque = [];
  const lines = [];

  const visit = (node) => {
    let line = node.position.start.line + firstLine - 1;
    if (node.type === "text") {
      node.value.split("\n").forEach((part, index) => {
        if (index > 0) text += " ";
        lines.push({ start: text.length, line: line++ });
        // GitHub alert markers such as [!NOTE] are not prose.
        text += part.replace(/^\[![A-Z]+\]$/, "");
      });
    } else if (node.type === "inlineCode") {
      const start = text.length;
      lines.push({ start, line });
      text += node.value.replaceAll("\n", " ");
      if (text.length > start) opaque.push({ start, end: text.length });
    } else if (node.type === "break") {
      text += " ";
    } else {
      node.children?.forEach(visit);
    }
  };
  visit(block);

  return { text, opaque, lines };
}

function* htmlBlocks(html, firstLine) {
  // Blank out what is not text, but keep the line breaks.
  const blank = (match) => match.replace(/[^\n]/g, " ");
  const visible = html
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(script|style|pre)\b[\s\S]*?<\/\1>/gi, blank);

  for (const { 1: alt, index } of visible.matchAll(/\balt="([^"]+)"/g)) {
    yield plainText(alt, firstLine + countLines(visible.slice(0, index)));
  }

  const inline = /^<\/?(a|b|code|em|i|img|kbd|small|span|strong|sub|sup)\b/i;
  const pieces = visible
    .replace(/<[^>]+>/g, (tag) =>
      inline.test(tag) ? blank(tag) : `\0${blank(tag)}`
    )
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .split("\0");
  let line = firstLine;
  for (const piece of pieces) {
    const text = piece.trim().replace(/\s+/g, " ");
    const leading = piece.slice(0, piece.length - piece.trimStart().length);
    if (text) yield plainText(text, line + countLines(leading));
    line += countLines(piece);
  }
}

function* frontmatterBlocks(yaml, firstLine) {
  const field =
    /^["']?(?:og:)?(?:title|description|summary|image:alt)["']?:\s+(.+)$/;
  for (const [index, line] of yaml.split("\n").entries()) {
    const value = line.match(field)?.[1].replace(/^(["'])(.*)\1$/, "$2");
    if (value) yield plainText(value, firstLine + index);
  }
}

// JSON

function* jsonBlocks(file, source) {
  const json = JSON.parse(source);
  const isMessages = file.includes("messages/");
  const values = isMessages
    ? Object.entries(json)
        .filter(([key]) => key !== "$schema")
        .flatMap(([, value]) => strings(value))
    : strings(json.description);
  const sourceLines = source.split("\n");
  for (const value of values) {
    const quoted = JSON.stringify(value);
    const line = sourceLines.findIndex((text) => text.includes(quoted)) + 1;
    yield plainText(value, line);
  }
}

function strings(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(strings);
  }
  return [];
}

// TypeScript and JavaScript

const MESSAGE_CALLS =
  /^(argument|box|confirm|description|error|info|log|option|prompt|requiredOption|success|warn)$/;
const TEXT_ATTRIBUTES = /^(alt|aria-label|placeholder|title)$/;

/**
 * Finds text that people read: arguments of errors, log calls and CLI options,
 * JSX text, and any other string that looks like a sentence.
 */
function* codeBlocks(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  yield* visit(tree, false);

  function* visit(node, isMessage) {
    const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const text = stringValue(node);
    if (text !== undefined) {
      // Text that starts with a heading or contains a link is Markdown.
      if (/^# .*\n|\]\(https?:/.test(text)) {
        yield* markdownBlocks(text, line);
      } else if (isMessage ? /\S\s+\S/.test(text) : looksLikeSentence(text)) {
        yield plainText(text.replace(/\s+/g, " ").trim(), line);
      }
      if (!ts.isTemplateExpression(node)) return;
      isMessage = false;
    } else if (ts.isJsxText(node)) {
      const prose = node.text.replace(/\s+/g, " ").trim();
      if (prose) yield plainText(prose, line);
    } else if (ts.isJsxAttribute(node)) {
      isMessage = TEXT_ATTRIBUTES.test(node.name.getText());
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
      isMessage ||= MESSAGE_CALLS.test(name.getText());
    } else if (ts.isNewExpression(node)) {
      isMessage = /Error$/.test(node.expression.getText());
    } else if (ts.isFunctionLike(node)) {
      isMessage = false;
    }
    for (const child of node.getChildren()) yield* visit(child, isMessage);
  }
}

/** The value of a string, with `X` in place of anything only known at runtime. */
function stringValue(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce(
      (text, span) => `${text}X${span.literal.text}`,
      node.head.text
    );
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = stringValue(node.left);
    const right = stringValue(node.right);
    if (left === undefined && right === undefined) return undefined;
    return (left ?? "X") + (right ?? "X");
  }
  return undefined;
}

function looksLikeSentence(text) {
  return /^[A-Z][^\n;{}]*[.!?:]$/.test(text) && text.split(" ").length >= 4;
}

// Shared

/** Text without markup. Code, placeholders and URLs read as one word. */
function plainText(text, line) {
  const opaque = [];
  for (const match of text.matchAll(
    /`[^`]+`|\{\w+\}|https?:\/\/[^\s)]*[^\s).,]/g
  )) {
    opaque.push({ start: match.index, end: match.index + match[0].length });
  }
  return { text, opaque, lines: [{ start: 0, line }] };
}

function countLines(text) {
  return text.split("\n").length - 1;
}
