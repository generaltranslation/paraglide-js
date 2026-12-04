import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  TemplateRef,
  ViewContainerRef,
  computed,
  contentChildren,
  inject,
  input,
  viewChild,
  type OnChanges,
} from "@angular/core";
import { partsToTree } from "./tree";
import type {
  MessageLike,
  MessageMarkupAttributes,
  MessageMarkupOptions,
  MessageNode,
} from "./types";

/** A markup tag passed to a `*paraglideMarkup` template. */
export type ParaglideMarkupTag = {
  name: string;
  options: MessageMarkupOptions;
  attributes: MessageMarkupAttributes;
  /** The text and tags inside this tag. Render them with `[paraglideChildren]`. */
  children: MessageNode[];
  /** @internal Renders `children`. */
  readonly ɵrender: TemplateRef<{ $implicit: MessageNode[] }>;
};

export type ParaglideMarkupContext = { $implicit: ParaglideMarkupTag };

/**
 * Defines how a markup tag renders inside `<paraglide-message>`.
 *
 * ```html
 * <a *paraglideMarkup="'link'; let tag" href="/terms"><ng-container [paraglideChildren]="tag" /></a>
 * ```
 */
@Directive({ selector: "[paraglideMarkup]" })
export class ParaglideMarkup {
  /** The markup tag name from the message, such as `link` for `{#link}…{/link}`. */
  readonly name = input.required<string>({ alias: "paraglideMarkup" });
  readonly template = inject<TemplateRef<ParaglideMarkupContext>>(TemplateRef);

  static ngTemplateContextGuard(
    _directive: ParaglideMarkup,
    context: unknown
  ): context is ParaglideMarkupContext {
    return true;
  }
}

/** Renders the text and tags inside a markup tag. */
@Directive({ selector: "[paraglideChildren]" })
export class ParaglideChildren implements OnChanges {
  readonly tag = input.required<ParaglideMarkupTag>({
    alias: "paraglideChildren",
  });
  private readonly container = inject(ViewContainerRef);

  ngOnChanges() {
    this.container.clear();
    const tag = this.tag();
    this.container.createEmbeddedView(tag.ɵrender, { $implicit: tag.children });
  }
}

/**
 * Renders a Paraglide message that contains markup. Plain-text messages
 * render as text.
 *
 * ```html
 * <paraglide-message [message]="terms" [inputs]="{}">
 *   <a *paraglideMarkup="'link'; let tag" href="/terms"><ng-container [paraglideChildren]="tag" /></a>
 * </paraglide-message>
 * ```
 *
 * Tags without a `*paraglideMarkup` template render only their content.
 */
@Component({
  selector: "paraglide-message",
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-template #nodes let-nodes>@for (node of asNodes(nodes); track $index) {@if (node.type === 'text') {{{ node.value }}} @else {@if (templates().get(node.name); as markup) {<ng-container *ngTemplateOutlet="markup; context: { $implicit: tagFor(node) }" />} @else {<ng-container *ngTemplateOutlet="nodes; context: { $implicit: node.children }" />}}}</ng-template><ng-container *ngTemplateOutlet="nodes; context: { $implicit: tree() }" />`,
})
export class ParaglideMessage {
  /** The message function, such as `m.terms`. */
  readonly message = input.required<MessageLike>();
  /** The message's inputs, such as `{ name: 'Ada' }`. */
  readonly inputs = input<Record<string, unknown>>({});
  /** Message options, such as `{ locale: 'de' }`. */
  readonly options = input<Record<string, unknown> | undefined>(undefined);

  private readonly markups = contentChildren(ParaglideMarkup, {
    descendants: true,
  });
  private readonly nodesTemplate =
    viewChild.required<TemplateRef<{ $implicit: MessageNode[] }>>("nodes");

  protected readonly templates = computed(
    () =>
      new Map(this.markups().map((markup) => [markup.name(), markup.template]))
  );

  protected readonly tree = computed<MessageNode[]>(() => {
    const message = this.message();
    const inputs = this.inputs();
    const options = this.options();
    return typeof message.parts === "function"
      ? partsToTree(message.parts(inputs, options))
      : [{ type: "text", value: message(inputs, options) }];
  });

  private readonly tags = new WeakMap<MessageNode, ParaglideMarkupTag>();

  protected asNodes(nodes: unknown): MessageNode[] {
    return nodes as MessageNode[];
  }

  /** One stable context object per node, so views are not recreated. */
  protected tagFor(node: Extract<MessageNode, { type: "markup" }>) {
    let tag = this.tags.get(node);
    if (!tag) {
      tag = {
        name: node.name,
        options: node.options,
        attributes: node.attributes,
        children: node.children,
        ɵrender: this.nodesTemplate(),
      };
      this.tags.set(node, tag);
    }
    return tag;
  }
}
