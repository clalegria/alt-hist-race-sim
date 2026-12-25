---
paths:
  - "apps/web/src/components/MarketNews.tsx"
  - "apps/web/src/components/NewsPanel.tsx"
  - "apps/web/src/components/MarketGrid.tsx"
  - "apps/web/src/components/MarketMarks.tsx"
  - "apps/web/src/components/DriversAvailable.tsx"
  - "apps/web/src/lib/news-lines.ts"
  - "apps/web/src/lib/next-season.ts"
---

# The news page

An advanced era's page after each race, and the final moves, which share it (`MarketNews`).
The look is `docs/style/news-and-rumours.md`; what the page may know is `next-grid.md`.

- **It draws `RaceNews` and never works out the market itself**: a new fact goes through the
  gate (`newsAfter`), so an old page still shows only what was known then.
- **A story is parts, not a string** (`NewsLine`): `lib/news-lines.ts` words it and picks its
  mark, the page draws the names. A new kind of news is worded there, with its mark.
- **The wording is the author's**: ask before rewriting a sentence. Whoever has never raced is
  in the *junior series*; the app never names the real championship.
- **A seat is *new* when the seat changed, not the talk about it** (`changedSeats`): rumours
  and favourites move after most races and would mark everything.
- **A name opens his career only if he races this season** (`MarketPeopleProvider`), the
  author's call; anybody else's is plain.
- **What stays from page to page**: on a phone the News or Grid tab (`tabMemory`), never the
  panel's view, which opens on next season's grid. `SeasonView` keys the page by race for it.
- **Next season's names and colours are read at next season's year** (`Liveries` around each
  badge), a team left or leaving at this one's: a renamed team shows both.
- **The news column sticks by its foot** (`self-end`, `bottom`, a window's least height), so one
  taller than the window still scrolls to its end; `top` would cut it off.
- **The seat colours are tokens** (`--color-signed`, `--color-undecided`), used for nothing else.
- **A race's tables come from `championshipsAfter`**, shared with the race page.
