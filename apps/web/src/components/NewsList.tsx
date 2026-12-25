import { TeamBadge } from "./TeamBadge.js";
import { Card, CardBand } from "./ui/card.js";

/** One story, and the team whose badge it wears, if it is about one. */
export interface NewsItem {
  readonly text: string;
  readonly teamId?: string;
}

/** A panel of one-line stories, or what it says when there are none. */
export function NewsList({
  title,
  items,
  none,
}: {
  title: string;
  items: readonly NewsItem[];
  none: string;
}) {
  return (
    <Card>
      <CardBand title={title} />
      {items.length === 0 ? (
        <p className="text-muted-foreground px-3 py-2.5 text-sm">{none}</p>
      ) : (
        <ul className="divide-border divide-y text-sm">
          {items.map(({ text, teamId }) => (
            <li key={text} className="flex items-start gap-2.5 px-3 py-2">
              {/* A box one line tall, so the badge centres on the first line of a wrapped story. */}
              {teamId === undefined ? null : (
                <span className="flex h-[1lh] shrink-0 items-center">
                  <TeamBadge teamId={teamId} />
                </span>
              )}
              <span className="min-w-0">{text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
