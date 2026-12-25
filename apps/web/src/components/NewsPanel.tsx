import { useState } from "react";
import {
  earlierNews,
  lineText,
  type NewsLine,
  type NewsLines,
  type NewsMark,
  type NewsSource,
  newsLines,
} from "../lib/news-lines.js";
import { cn, MONO_LABEL } from "../lib/utils.js";
import { useTeamNameIn } from "./EntryNames.js";
import { DriverInProse, MarketIcon } from "./MarketMarks.js";
import { Card, CardBand } from "./ui/card.js";

/** Each kind of story's icon: what happened is green, grey or red, and talk yellow or red. */
const MARKS: Readonly<
  Record<
    NewsMark,
    { readonly icon: Parameters<typeof MarketIcon>[0]["icon"]; readonly tone: string }
  >
> = {
  joins: { icon: "joins", tone: "bg-signed text-signed-foreground -mx-0.5 size-[1.125rem] p-0.5" },
  stays: { icon: "stays", tone: "text-signed" },
  leaves: { icon: "leaves", tone: "text-muted-foreground" },
  loss: { icon: "leaves", tone: "text-loss" },
  talk: { icon: "asks", tone: "text-undecided" },
  warning: { icon: "warns", tone: "text-loss" },
};

/** One story: its mark, its sentence, and how an old rumour ended. */
function Story({ line }: { line: NewsLine }) {
  const teamIn = useTeamNameIn();
  const { icon, tone } = MARKS[line.mark];
  return (
    <li className="border-border flex items-start gap-2.5 border-t px-3 py-2">
      {/* A box one line tall, so the icon centres on the first line of a wrapped story. */}
      <span className="flex h-[1lh] shrink-0 items-center">
        <MarketIcon icon={icon} className={tone} />
      </span>
      <span className="min-w-0">
        {line.parts.map((part, index) => {
          // A story's pieces never move: its sentence is written once.
          const key = `${index}`;
          return typeof part === "string" ? (
            part
          ) : "driverId" in part ? (
            <DriverInProse key={key} driverId={part.driverId} />
          ) : (
            <b key={key} className="font-semibold">
              {teamIn(part.teamId, part.year)}
            </b>
          );
        })}
        {line.ended === null ? null : (
          <span className="text-subtle text-xs whitespace-nowrap"> · {line.ended}</span>
        )}
      </span>
    </li>
  );
}

function Stories({ title, lines }: { title: string; lines: readonly NewsLine[] }) {
  const teamIn = useTeamNameIn();
  return lines.length === 0 ? null : (
    <>
      <h3 className={cn(MONO_LABEL, "border-border bg-row-alt border-t px-3 py-2")}>{title}</h3>
      <ul className="text-sm">
        {lines.map((line) => (
          <Story key={lineText(line, teamIn)} line={line} />
        ))}
      </ul>
    </>
  );
}

const total = ({ confirmed, rumours }: NewsLines) => confirmed.length + rumours.length;

/**
 * What is new after a race, confirmed moves before rumours, and behind a
 * button the season's earlier news, the latest race first.
 */
export function NewsPanel({
  source,
  defaultOpen = false,
}: {
  source: NewsSource;
  /** Whether the earlier news starts open; for tests, where nothing is clicked. */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const latest = newsLines(source);
  const earlier = earlierNews(source);
  const fresh = total(latest);
  return (
    <Card>
      <CardBand title="News" {...(fresh === 0 ? {} : { label: `${fresh} new` })} />
      {/* The band has its own rule, so the first line below it gives up its. */}
      <div className="[&>:first-child]:border-t-0">
        {fresh === 0 ? (
          <p className="text-muted-foreground px-3 py-4 text-sm">
            A quiet weekend: nothing new in the paddock.
          </p>
        ) : null}
        <Stories title="Confirmed" lines={latest.confirmed} />
        <Stories title="Rumours" lines={latest.rumours} />
      </div>
      {open
        ? earlier.map((news) => (
            <Stories
              key={news.afterRace}
              title={`After round ${news.afterRace}`}
              lines={[...news.confirmed, ...news.rumours]}
            />
          ))
        : null}
      {earlier.length === 0 ? null : (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
          className={cn(
            MONO_LABEL,
            "border-border hover:text-foreground hover:bg-muted/60 focus-visible:ring-ring w-full cursor-pointer border-t px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:outline-none",
          )}
        >
          {open
            ? "Hide earlier news"
            : `Show earlier news (${earlier.reduce((sum, news) => sum + total(news), 0)})`}
        </button>
      )}
    </Card>
  );
}
