import { expect, test } from "vitest";
import { partsToTree } from "./tree";

const tag = (type: "markup-start" | "markup-end" | "markup-standalone", name: string) =>
  ({ type, name, options: {}, attributes: {} }) as const;

test("nests text inside markup tags", () => {
  expect(
    partsToTree([
      { type: "text", value: "Read the " },
      tag("markup-start", "link"),
      tag("markup-start", "strong"),
      { type: "text", value: "docs" },
      tag("markup-end", "strong"),
      tag("markup-end", "link"),
      tag("markup-standalone", "icon"),
    ])
  ).toEqual([
    { type: "text", value: "Read the " },
    {
      type: "markup",
      name: "link",
      options: {},
      attributes: {},
      children: [
        {
          type: "markup",
          name: "strong",
          options: {},
          attributes: {},
          children: [{ type: "text", value: "docs" }],
        },
      ],
    },
    { type: "markup", name: "icon", options: {}, attributes: {}, children: [] },
  ]);
});

test("keeps options and attributes", () => {
  const [node] = partsToTree([
    { type: "markup-start", name: "link", options: { to: "/docs" }, attributes: { track: true } },
    { type: "markup-end", name: "link", options: { to: "/docs" }, attributes: { track: true } },
  ]);
  expect(node).toMatchObject({ options: { to: "/docs" }, attributes: { track: true } });
});

test("rejects mismatched and unclosed markup", () => {
  expect(() => partsToTree([tag("markup-start", "a"), tag("markup-end", "b")])).toThrow(
    'Expected closing "a"'
  );
  expect(() => partsToTree([tag("markup-end", "a")])).toThrow("Unexpected closing");
  expect(() => partsToTree([tag("markup-start", "a")])).toThrow('Unclosed markup "a"');
});
