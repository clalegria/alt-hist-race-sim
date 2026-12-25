import { Card, CardBand } from "./ui/card.js";

/** A panel of one-line stories, or what it says when there are none. */
export function NewsList({
  title,
  lines,
  none,
}: {
  title: string;
  lines: readonly string[];
  none: string;
}) {
  return (
    <Card>
      <CardBand title={title} />
      {lines.length === 0 ? (
        <p className="text-muted-foreground px-3 py-2.5 text-sm">{none}</p>
      ) : (
        <ul className="divide-border divide-y text-sm">
          {lines.map((line) => (
            <li key={line} className="px-3 py-2">
              {line}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
