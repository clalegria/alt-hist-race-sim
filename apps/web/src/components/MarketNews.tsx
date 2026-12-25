import { useId, useMemo, useState } from "react";
import { championshipsAfter } from "../lib/championship.js";
import type { RaceNews, RevealedWorld } from "../lib/reveal.js";
import { tabMemory } from "../lib/tab-memory.js";
import { cn } from "../lib/utils.js";
import { CompactStandings } from "./CompactStandings.js";
import { DriversAvailable } from "./DriversAvailable.js";
import { NextSeasonGrid, ThisSeasonGrid } from "./MarketGrid.js";
import { MarketPeopleProvider } from "./MarketMarks.js";
import { NewsPanel } from "./NewsPanel.js";
import { Tabs, tabIds } from "./Tabs.js";
import { Card, CardBand } from "./ui/card.js";

/** The page's two halves, as tabs where they do not fit side by side. */
type NewsTab = "news" | "grid";

const NEWS_TABS: readonly { readonly key: NewsTab; readonly label: string }[] = [
  { key: "news", label: "News" },
  { key: "grid", label: "Grid" },
];

/** The half last left on, which the next news page opens on (`lib/tab-memory.ts`). */
const newsTabs = tabMemory<NewsTab>(
  "news",
  NEWS_TABS.map((one) => one.key),
);

/** What the grid's panel shows. Never remembered: next season's grid is what the page is for. */
type BoardView = "next" | "now" | "standings";

/**
 * The driver market after a race, or after the last one, the final moves:
 * what is new beside next season's grid as it stands, as
 * `docs/style/news-and-rumours.md` draws it.
 *
 * The news stays on screen while the longer grid scrolls: stuck by its foot,
 * at least a window tall, so one longer than the window still scrolls to its
 * end. Below `lg` the two halves are tabs, as a race's are, and the drivers
 * available go under the grid. All of it is always rendered, and CSS or
 * `hidden` puts away what is not chosen.
 */
export function MarketNews({ world, news }: { world: RevealedWorld; news: RaceNews }) {
  const { year, field } = world;
  const { nextGrid } = news;
  const people = useMemo(
    () => ({
      racing: new Set(field.map(({ driverId }) => driverId)),
      rookies: new Set(nextGrid.rookies),
    }),
    [field, nextGrid.rookies],
  );
  const source = useMemo(
    () => ({ market: news.market, year, racingFor: news.racingFor }),
    [news, year],
  );
  const championships = useMemo(
    () => championshipsAfter(world.season, news.racesRun, world.points),
    [world.season, news.racesRun, world.points],
  );

  const [tab, setTab] = useState<NewsTab>(newsTabs.last);
  const [view, setView] = useState<BoardView>("next");
  const idPrefix = useId();
  /** A half's tab attributes, and below `lg` hidden unless it is the one chosen. */
  const half = (key: NewsTab, className?: string) => {
    const ids = tabIds(idPrefix, key);
    return {
      role: "tabpanel",
      id: ids.panel,
      "aria-labelledby": ids.tab,
      className: cn(className, key !== tab && "max-lg:hidden"),
    };
  };

  const views: readonly {
    readonly key: BoardView;
    readonly label: string;
    readonly title: string;
    readonly body: React.ReactNode;
  }[] = [
    {
      key: "next",
      label: `${nextGrid.year} grid`,
      title:
        news.racesRun < world.season.rounds
          ? `${nextGrid.year} grid so far`
          : `${nextGrid.year} grid`,
      body: <NextSeasonGrid news={news} />,
    },
    {
      key: "now",
      label: `${year} grid`,
      title: `${year} grid`,
      body: <ThisSeasonGrid world={world} news={news} />,
    },
    {
      key: "standings",
      label: "Standings",
      title: `${year} standings`,
      body: (
        <div className="divide-border grid sm:grid-cols-2 max-sm:divide-y sm:divide-x">
          <CompactStandings
            flush
            title="Drivers"
            standings={championships.drivers.standings}
            previousPositions={championships.drivers.previous}
            clinchedBy={championships.drivers.champion?.driverId}
          />
          <CompactStandings
            flush
            title="Constructors"
            standings={championships.constructors.standings}
            previousPositions={championships.constructors.previous}
            clinchedBy={championships.constructors.champion?.teamId}
          />
        </div>
      ),
    },
  ];

  return (
    <MarketPeopleProvider value={people}>
      <div className="flex flex-col gap-4">
        <Tabs
          label="News and grid"
          className="-mt-2 self-end lg:hidden"
          panels={{
            items: NEWS_TABS,
            selected: tab,
            idPrefix,
            onPick: (key) => {
              const picked = key as NewsTab;
              setTab(picked);
              newsTabs.remember(picked);
            },
          }}
        />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          <div className="flex flex-col gap-4 max-lg:contents lg:sticky lg:bottom-4 lg:min-h-[calc(100dvh-8rem)] lg:self-end">
            <div {...half("news")}>
              <NewsPanel source={source} />
            </div>
            <DriversAvailable
              year={year}
              available={nextGrid.available}
              className={cn(
                "max-lg:order-last",
                (tab !== "grid" || view !== "next") && "max-lg:hidden",
              )}
            />
          </div>
          <div {...half("grid")}>
            <Board views={views} view={view} onView={setView} />
          </div>
        </div>
      </div>
    </MarketPeopleProvider>
  );
}

/** The panel beside the news, one view of three at a time. */
function Board({
  views,
  view,
  onView,
}: {
  views: readonly {
    readonly key: BoardView;
    readonly label: string;
    readonly title: string;
    readonly body: React.ReactNode;
  }[];
  view: BoardView;
  onView: (view: BoardView) => void;
}) {
  const idPrefix = useId();
  return (
    <Card>
      <CardBand title={views.find(({ key }) => key === view)?.title}>
        <Tabs
          label="What the panel shows"
          panels={{
            items: views,
            selected: view,
            idPrefix,
            onPick: (key) => {
              onView(key as BoardView);
            },
          }}
        />
      </CardBand>
      {views.map(({ key, body }) => {
        const ids = tabIds(idPrefix, key);
        return (
          <div
            key={key}
            role="tabpanel"
            id={ids.panel}
            aria-labelledby={ids.tab}
            hidden={key !== view}
          >
            {body}
          </div>
        );
      })}
    </Card>
  );
}
