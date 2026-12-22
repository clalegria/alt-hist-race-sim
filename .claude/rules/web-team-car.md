---
paths:
  - "apps/web/src/lib/car-*.ts"
  - "apps/web/src/lib/parade*.ts"
  - "apps/web/src/lib/track*.ts"
  - "apps/web/src/components/TeamCar.tsx"
  - "apps/web/src/components/team-car.test.tsx"
  - "apps/web/src/components/TrackSprite.tsx"
  - "apps/web/src/components/HomeTrack.tsx"
  - "apps/web/src/components/home-track.test.tsx"
  - "tools/cars/src/*"
---

# The team car and the home track

One 3D model per decade (`lib/car-models.ts`), seen two ways in a team's livery: from the side
as an SVG everywhere (`TeamCar`, `lib/car-drawings.ts`), and from a raised camera as a picture
on the track along the foot of Home (`HomeTrack`, `TrackSprite`, `lib/track.ts`).

## The models
- **Change a car's shape in `car-models.ts` alone**, in metres; both views follow. Then run
  `pnpm cars` and commit the pictures it writes to `assets/track/`; never edit those.
  The same after a change to the camera (`lib/track-view.ts`) or the light (`scene.ts`).
- **three.js stays in `tools/cars`**, never in the app: the camera is fixed, so pictures do.
- **A part names a role, not a colour**. Stripes follow `badgeStripes` (`carPaint`).
- **The livery is drawn as authored, never through `legible()`**.

## The side view
- **Two sizes in the app** (`CAR_SIZES`), every decade as wide as the canvas. Only the
  champion cards, the team and driver pages and the podium use `large`; only the champion
  cards turn the wheels. `card` is the share card's alone.
- **One outline around the silhouette, a fixed width on screen per size** (`OUTLINE`);
  `card`'s scales with the car. Never outline parts one by one.
- **A call site asks for a car** (`car`, default off). Unlike the badge, a round opened
  from the calendar draws cars (the author's call); the roll of honour's tables don't.
- **In a table the car has a column of its own** (`CAR_COLUMN`), never a fixed width in
  the name cell. A qualifying slot's time has a fixed width so "pole" cannot move its car.
- **Fills go through `style`**; gradient ids come from `useId`, cleaned for `url(#…)`.
- **Wheels spin smoothly**, never in steps, and only `motion-safe:`.

## The track
- **Cars keep their true sizes**: measure each with `carWidth` and `carBox`, never one constant.
- **A picture is unpainted**, two images per decade and theme, summed in linear light
  (`paintCar`). They are lossless: a lossy `light` image bleeds one role into another.
- **It never touches the world**, so it may use `Math.random()`, passed in.
- **A short window crops the strip**; the lanes never move. The field is in pixels at 16px to
  the rem: `HomeTrack` measures and draws through `pageScale`.
- **The field is stepped in `lib/track.ts`, not animated in CSS**: the cars react to one
  another. Keep the step pure and every rule in `stepField`.
- **No two cars ever overlap**: a car brakes at once for whatever is ahead in any lane it
  takes up, and pulls out only into a lane clear around it.
- **Keep both formations**: a car pulls out only once the queue ahead is led by a car at its
  pace, so a file leaves the grid as one.
- **With reduced motion the field stands still, spread along the track**, which is also
  what `pnpm screenshots` shows. The hidden game still names and turns the cars.
- **Pointer behaviour needs a real browser**; tests reach the field, the hit test and the game.
