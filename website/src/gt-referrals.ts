// The README is also published as website HTML and agent Markdown. Attribute
// those links to the surface being read without changing the source README.
export function attributeGtReadmeLink(
  value: string,
  medium: "website" | "agent-markdown"
) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (
    url.protocol !== "https:" ||
    !["generaltranslation.com", "dash.generaltranslation.com"].includes(
      url.hostname
    ) ||
    url.searchParams.get("utm_source") !== "paraglidejs" ||
    url.searchParams.get("utm_medium") !== "readme"
  ) {
    return value;
  }
  url.searchParams.set("utm_medium", medium);
  return url.href;
}
