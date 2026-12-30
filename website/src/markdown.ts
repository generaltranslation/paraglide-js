import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { parse as parseYaml } from "yaml";
import { DEFAULT_SITE_URL } from "./i18n/config";

// Use the same Markdown syntax for site rendering and KB link validation.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeHighlight)
  .use(rehypeSlug)
  .use(rehypeAutolinkHeadings, { behavior: "wrap" })
  .use(rehypeStringify)
  .freeze();

export function parseMarkdown(markdown: string) {
  return processor.parse(markdown);
}

export async function parse(markdown: string, options?: { assetBaseUrl: string }) {
  const tree = parseMarkdown(markdown.replaceAll("#\u00a0", "# "));
  const first = tree.children[0];
  const frontmatter: Record<string, unknown> =
    first?.type === "yaml" ? parseYaml(first.value) ?? {} : {};

  // Blog assets are published alongside each post, under /blog/<slug>/.
  if (options?.assetBaseUrl) {
    const base = new URL(options.assetBaseUrl, DEFAULT_SITE_URL);
    visit(tree, (node) => {
      if (node.type !== "image" && node.type !== "link") return;
      if (/^(?:[a-z][\w+.-]*:|\/|#)/i.test(node.url)) return;
      const url = new URL(node.url, base);
      node.url = url.pathname + url.search + url.hash;
    });
  }

  const html = processor.stringify(await processor.run(tree));
  return { html, frontmatter };
}
