/**
 * Checks the prose in the docs for readability with gt-grader.
 *
 * Usage: node scripts/lint-readability.mjs [--warnings] [file or directory...]
 *
 * Exits with 1 if a paragraph has a blocking issue. Pass --warnings to also
 * list the advisory issues, which never fail the check.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Grader } from "gt-grader";
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfm } from "micromark-extension-gfm";

const DEFAULT_PATHS = ["README.md", "docs", "kb"];

/** Issues that fail the check. Everything else gt-grader finds is a warning. */
const BLOCKING = {
  "difficulty.veryHard": "very hard to read, split or simplify the sentence",
  "english.filler": "filler, remove it",
  "english.intensifier": "intensifier, remove it",
  "english.qualifier": "qualifier, remove it or be specific",
  "english.negativeOrIndirect": "indirect, say it directly",
};

const args = process.argv.slice(2);
const showWarnings = args.includes("--warnings");
const paths = args.filter((arg) => arg !== "--warnings");

const grader = new Grader();
let errors = 0;
let warnings = 0;

const files = (paths.length > 0 ? paths : DEFAULT_PATHS).flatMap(markdownFiles);
if (files.length === 0) {
  console.error("No Markdown files found.");
  process.exit(1);
}

for (const file of files) {
  const tree = fromMarkdown(readFileSync(file, "utf8"), {
    extensions: [gfm(), frontmatter()],
    mdastExtensions: [gfmFromMarkdown(), frontmatterFromMarkdown()],
  });
  for (const paragraph of paragraphs(tree)) {
    const { text, opaque, lines } = toPlainText(paragraph);
    if (isQuotation(text, opaque)) continue;
    for (const { type, range } of grader.grade(text, { opaque }).issues) {
      const found = text.slice(range.start, range.end);
      // "Fails to compile" describes a real failure, so it is not indirect.
      if (/^fail(s|ed|ing)? to$/i.test(found)) continue;
      const message = BLOCKING[type];
      if (message) errors++;
      else warnings++;
      if (!message && !showWarnings) continue;
      const line = lines.findLast(({ start }) => start <= range.start).line;
      const label = message ? `error: ${message}` : "warning";
      console.log(`${file}:${line} ${label} (${type})`);
      console.log(`  ${found}\n`);
    }
  }
}

console.log(
  `Checked ${files.length} files: ${errors} errors, ${warnings} warnings.`
);
if (warnings > 0 && !showWarnings) {
  console.log("Run `pnpm lint:readability --warnings` to list the warnings.");
}
process.exitCode = errors > 0 ? 1 : 0;

function markdownFiles(path) {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { recursive: true })
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => join(path, name));
}

/**
 * Whether the whole paragraph is a quotation, such as a testimonial. Those are
 * someone else's words. Quotation marks inside inline code don't count.
 */
function isQuotation(text, opaque) {
  let prose = text;
  for (const { start, end } of opaque) {
    prose = prose.slice(0, start) + "x".repeat(end - start) + prose.slice(end);
  }
  return /^["“][^"“”]*["”]$/.test(prose.trim());
}

/**
 * Prose only: headings, tables, code blocks and raw HTML blocks contain no
 * paragraph nodes.
 */
function* paragraphs(node) {
  if (node.type === "paragraph") yield node;
  else for (const child of node.children ?? []) yield* paragraphs(child);
}

/**
 * Flattens a paragraph to the text a reader sees. Inline code is marked as
 * opaque, so it reads as one word. `lines` maps offsets to source lines.
 */
function toPlainText(paragraph) {
  let text = "";
  const opaque = [];
  const lines = [];

  const visit = (node) => {
    if (node.type === "text") {
      let line = node.position.start.line;
      for (const part of node.value.split("\n")) {
        if (line > node.position.start.line) text += " ";
        lines.push({ start: text.length, line });
        // GitHub alert markers such as [!NOTE] are not prose.
        text += part.replace(/^\[![A-Z]+\]$/, "");
        line++;
      }
    } else if (node.type === "inlineCode") {
      const start = text.length;
      lines.push({ start, line: node.position.start.line });
      text += node.value.replaceAll("\n", " ");
      opaque.push({ start, end: text.length });
    } else if (node.type === "break") {
      text += " ";
    } else {
      node.children?.forEach(visit);
    }
  };
  visit(paragraph);

  return { text, opaque, lines };
}
