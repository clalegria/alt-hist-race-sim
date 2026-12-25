---
name: build-step
description: Build one step of a design doc's build order (docs/design/*.md) the author's way — read the step and everything bearing on it, lay out a short plan, then ask the author at least five foundational questions in plain, jargon-free terms and wait for the answers before writing any code. Use this whenever the author says "build step N", "do the next step", "/build-step", or asks to start a numbered item of a design doc's build order, even if they don't say "plan" or "questions".
---

# Build a design-doc step: plan, ask, then build

The author wants to settle the foundations of each step before code exists. A step is
never built on assumptions about its OPEN or PROPOSED points.

## Arguments
`<step number> [design doc]`. With no doc, use the one open in the IDE, else the
`docs/design/*.md` the last commits touched. If that is still ambiguous, ask.

## 1. Read (only what bears on the step)
- The step's line in the doc's build order, and every DECIDED, PROPOSED and OPEN point the
  step touches, wherever it sits in the doc.
- `docs/DECISIONS.md` entries and `.claude/rules/*.md` for the subsystems involved.
- What the previous step left: `git log` and the code it added (types, constants, the
  report or screen it prints to). Read the lines you need, not whole files.

## 2. Plan (short, plain)
- What gets built and where it lives, what the author will see (report section, screen),
  what is deliberately left to later steps.
- For each design choice, the convention behind it and why it fits (`CLAUDE.md`: the author
  is new to TypeScript and web dev).
- Flag anything that changes what a rating or number means (`CLAUDE.md`).

## 3. Ask (at least five questions)
- **Foundational only**: questions whose answer changes what gets built. Draw them from the
  step's OPEN and PROPOSED points, edge cases the real data throws up (an era with no
  history, a driver with two starts), and what the step must hand to the next one. Don't
  ask what the code or a DECIDED point already settles.
- **Plain words.** No jargon; if a term is unavoidable, explain it in a few words. A
  concrete example from real racing history beats an abstract one.
- **Each question**: one line on why it matters, 2–4 lettered options, and a
  recommendation with half a sentence of reason. Number them so the author can answer
  "1b, 2a, 3 as you suggest".
- **Never ask who sets the new numbers**: put in clearly marked starting values the author
  judges by eye (always their answer), say so in the plan, and never present one as fitted
  or calibrated.
- Put them in the message, most important first, not in `AskUserQuestion` (four at most,
  and it hides the plan). Then **stop**: build nothing until the author answers.

## 4. Build, once answered
1. Record the answers in the design doc: the points they settle become DECIDED, replacing
   the PROPOSED or OPEN text rather than adding to it (`.claude/rules/docs.md`). If an
   answer changes the plan, restate it in a few lines first; if it opens new foundational
   questions (data the step now needs, a rerun of a generator), ask a short second round,
   in the same style, before building.
2. Build per `AGENTS.md` (delegate only where it says), with tests per `testing.md`.
3. Move what is now built out of the design doc into rule files, mark the step *Built* in
   the build order, and fix any doc the change makes wrong.
4. Run the checks once (`pnpm typecheck`, `pnpm test`, `pnpm lint`) and commit following
   `CLAUDE.md` and memory (branch, timing, message style).
5. Report: what changed, the answers it rests on, checks and results, and the questions the
   next step will raise.
