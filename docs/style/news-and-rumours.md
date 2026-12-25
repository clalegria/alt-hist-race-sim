# News and rumours

The advanced era's page after each race: what is new in the driver market, and next
season's grid as it stands. Built from the mockup the author picked, which stays the
reference for a later tweak; the rules that bind its code are `.claude/rules/web-news-page.md`.

**The mockup is `docs/style/news-and-rumours-mockup.html`**: open it in a browser. Its bar
at the top switches the point in the season and the width. Match its look, not its CSS:
the app's own components, tokens and voices (`docs/style/timing-tower.md`) draw the page.

## What is real in it

- **From the simulator** (1989, seed 1): news, seats, contracts, reputations, standings.
- **Stand-ins**, drawn before they were built (`nextGridAt` has the real ones): the
  *favourite* names, the talk of a sacking, and the race a new team announces itself on.
  Its *Continue* does nothing.

## The layout

- **News on the left, the grid on the right, 40/60.** The news stays on screen while the
  longer grid scrolls. Confirmed moves come before rumours; earlier news is behind a button.
- **No rows to open**: every seat, reputation and name in the running shows from the start.
- **The grid's panel has three views**: next season's grid, this season's, the standings.
- **On a narrow screen** News and Grid are tabs, as on a race page, and the drivers without
  a drive go under the grid, small and cut short.

## The marks

- **A seat's state** is a colour, a mark and a word. *New to the team*: filled green, with
  the badge of the team he leaves. *Renewed*: outlined green. *Under contract*: plain.
  *Undecided*: yellow. *Open*: grey, saying why.
- **Added to the mockup**: a *new* tag on a seat this race changed, *favourite to stay* on an
  undecided one, *still racing* on a driver without a drive for next year, a team cutting or
  adding a car, said or announced, and a subtle note on an old rumour saying how it ended.
- **Left out**: the mockup's title. The page keeps the race's own header, with its switch
  between qualifying, race and news.
- **A rookie** wears a solid chip wherever he is named.
- **Drivers show flag, age and reputation; teams their engine**, and last season's if it
  changes.
- **Teams that might join or will not race** next season close the grid, set apart.
