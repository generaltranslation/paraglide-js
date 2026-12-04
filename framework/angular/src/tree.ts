import type { MessageNode, MessagePart } from "./types";

/**
 * Nests the flat parts from `message.parts()` into a tree, so a markup tag
 * holds the text and tags it wraps.
 */
export function partsToTree(parts: MessagePart[]): MessageNode[] {
  const root: MessageNode[] = [];
  const stack: Extract<MessageNode, { type: "markup" }>[] = [];
  const append = (node: MessageNode) =>
    (stack[stack.length - 1]?.children ?? root).push(node);

  for (const part of parts) {
    if (part.type === "text") {
      append({ type: "text", value: part.value });
    } else if (part.type === "markup-end") {
      const open = stack.pop();
      if (!open) throw new Error(`Unexpected closing markup "${part.name}"`);
      if (open.name !== part.name)
        throw new Error(
          `Mismatched markup. Expected closing "${open.name}" but received "${part.name}"`
        );
    } else {
      const node: MessageNode = {
        type: "markup",
        name: part.name,
        options: part.options,
        attributes: part.attributes,
        children: [],
      };
      append(node);
      if (part.type === "markup-start") stack.push(node);
    }
  }
  const unclosed = stack[stack.length - 1];
  if (unclosed) throw new Error(`Unclosed markup "${unclosed.name}"`);
  return root;
}
