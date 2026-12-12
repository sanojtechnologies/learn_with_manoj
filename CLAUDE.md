# LearnwithManoj: project rules

Static Astro site (learnwithmanoj.com) that companions the @LearnwithManoj YouTube channel. Pushing to `main` deploys to production through Vercel. `README.md` covers setup; `DESIGN.md` is the locked design system.

These rules apply to every session in this project.

## 1. Opus leads, other models do the work that suits them

Opus runs the main session. It plans, makes the design and architecture decisions, splits the work, checks every result and talks to the user. It delegates with the agents in `.claude/agents/`:

| Work | Agent | Model |
| --- | --- | --- |
| Finding files, reading widely, logs, listing facts | `scout` | Haiku |
| Well-specified code changes, refactors, scripts | `builder` | Sonnet |
| Writing and repairing tests | `test-writer` | Sonnet |
| Independent review of risky or large changes | `reviewer` | Opus |

- **Keep token use low.** Delegate only when it costs less than doing the work in the main session. A few tool calls, a one-file edit or a known lookup stays with Opus. Never start several agents on the same question.
- **Never trade quality for tokens.** If a cheaper model's result is wrong twice, move that task up a model instead of retrying it.
- **Brief properly.** Give the goal, the files, the constraints and what done looks like. Two agents never edit the same file at once.

## 2. Loop until the outcome is reached

1. Plan: state the outcome and how it will be checked.
2. Delegate or do the work.
3. Run `npm run verify`.
4. Opus reads the diff itself. An agent's report is a claim, not proof.
5. If anything fails or falls short, send back the exact failure and repeat from step 2.

Stop when the outcome is met and `npm run verify` passes. If three rounds on the same problem make no progress, stop and ask the user, saying what was tried.

## 3. Keep the human in the loop

Ask first, and wait for a clear yes, before:

- committing, pushing, deploying or merging (each one needs its own request);
- changing published wording that belongs to the owner: post titles, video titles, claims, legal text;
- deleting content, routes or data, or changing a post's URL;
- anything in an outside account: Search Console, Vercel, GitHub settings, YouTube;
- adding a paid service or a runtime dependency;
- lowering a coverage threshold, or excluding a file from coverage;
- choosing between options that change what visitors see, when the request doesn't settle it.

Passwords, tokens and secrets are always entered by the user. Everything else: decide, do it, and say what was decided.

## 4. Tests: unit and integration coverage stay at 100%

- `npm run test:unit`: 100% statements, branches, functions and lines for `src/**/*.ts` and `scripts/**/*.mjs`. The thresholds are in `vitest.config.ts`.
- `npm run test:integration`: checks the built site in `dist/`. Every route in `src/pages` and every component in `src/components` and `src/layouts` must be covered; a new one without a test fails the run.
- `npm run verify`: type-check, unit, build and integration. It must pass before work is called done, and CI runs it on every push and pull request.

How to keep it true:

- Every change ships with its tests in the same change. A bug fix starts with a test that fails.
- V8 can't measure `.astro` files line by line, so keep logic out of them: put it in `src/lib/*.ts`, where it is measured, and leave markup in the component.
- Never reach 100% by cheating: no ignore comments, no lowered thresholds, no new exclusions, no tests without real assertions. Delete unreachable code instead.
- Unit tests never touch the network. Mock YouTube and the file system.
