import type { MessagePart } from '../paraglide/runtime.js';

/** A run of text and the innermost markup tag that wraps it, if any. */
export type MarkupSegment = { text: string; markup?: string };

/**
 * Flattens `message.parts()` into text runs that a template can render with
 * `@if`/`@switch`, for messages like `"Accept the {#link}terms{/link}."`.
 * Markup tags are app-defined names; the template decides what each renders.
 */
export function markupSegments(parts: MessagePart[]): MarkupSegment[] {
  const open: string[] = [];
  const segments: MarkupSegment[] = [];
  for (const part of parts) {
    if (part.type === 'markup-start') open.push(part.name);
    else if (part.type === 'markup-end') open.pop();
    else if (part.type === 'text') segments.push({ text: part.value, markup: open.at(-1) });
  }
  return segments;
}
