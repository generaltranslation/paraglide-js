/** Option values on a markup tag, such as `to` in `{#link to=|/docs|}`. */
export type MessageMarkupOptions = Record<string, unknown>;

/** Attributes on a markup tag, such as `@track` in `{#link @track}`. */
export type MessageMarkupAttributes = Record<string, string | true>;

/** A part of a message, as returned by `message.parts()`. */
export type MessagePart =
  | { type: "text"; value: string }
  | {
      type: "markup-start" | "markup-end" | "markup-standalone";
      name: string;
      options: MessageMarkupOptions;
      attributes: MessageMarkupAttributes;
    };

/** A compiled Paraglide message, with `parts()` when it contains markup. */
export type MessageLike = ((inputs?: any, options?: any) => string) & {
  parts?: (inputs?: any, options?: any) => MessagePart[];
};

/** Text, or a markup tag with the nodes it wraps. */
export type MessageNode =
  | { type: "text"; value: string }
  | {
      type: "markup";
      name: string;
      options: MessageMarkupOptions;
      attributes: MessageMarkupAttributes;
      children: MessageNode[];
    };
