/**
 * Structured data for search engines (schema.org JSON-LD).
 * Only ever given our own static objects. `<` is escaped so no value can close the script tag.
 */
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');

  // biome-ignore lint/security/noDangerouslySetInnerHtml: static, escaped JSON-LD built from our own constants.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
