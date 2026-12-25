# AGENTS.md

Guide for AI agents and people changing **this repository**. To use react-two.js in your own app, read the [README](README.md) or the [agent skill](skills/react-two.js/SKILL.md) instead.

react-two.js is a TypeScript library of React components and hooks that wrap [Two.js](https://github.com/jonobr1/two.js), a 2D drawing API with SVG, Canvas and WebGL renderers. React 19+ and one exact Two.js version are peer dependencies; `package.json` has the current version.

## Setup and commands

Use Node 20.19+ or 22.12+, which Vite 7 requires. The version in `.nvmrc` is older than that.

```bash
npm ci                 # Install the locked dependencies
npm run dev            # Documentation site on http://localhost:3000, importing lib/ directly
npm test -- --run      # Run all tests once (plain `npm test` watches in a terminal)
npm test -- --run tests/zui.test.tsx   # Run one test file
npm run lint           # ESLint
npx tsc -b             # Type-check lib/ and src/
npm run build:lib      # Build the npm package into dist/
npm run build:docs     # Build the documentation site into docs-dist/
```

Use `build:lib`, not `build`, to check the package. The publish workflow runs `build:lib`; `build` uses a different Vite config and bundles some Two.js modules.

## Source layout

```
lib/                  The published library
  main.ts             Public exports
  Provider.tsx        <Canvas>: owns the Two.js instance, sizing and pointer dispatch
  Context.ts          useTwo, useFrame and the React contexts
  useTwoObject.ts     Shared lifecycle for every shape, group and effect
  reconciliation.ts   Prop diffing, default resets and scene order
  Events.ts           Hit testing and event types
  ZUI.ts, zuiMath.ts  Zoom and pan hooks
  propertyMatrix.ts   Supported props per component, as data
  [Component].tsx     One file per component
src/                  Documentation site and playgrounds (not published)
tests/                Vitest suites (jsdom)
tests/browser/        Manual checks with real renderers
docs/                 Property matrix and design notes
skills/               Agent skill for people using the library
```

## Conventions

- Match the surrounding file: 2-space indentation, single quotes, semicolons in `lib/`.
- Build components with `React.forwardRef` and `useTwoObject` (or `useTwoGroup` for containers). Don't write a separate lifecycle. `lib/Circle.tsx` is a small example.
- Changing a prop must update the existing Two.js object, and removing it must restore the Two.js default. List only props that need a new object in `constructionProps`.
- Change the scene in effects, not during render, and keep cleanup safe under Strict Mode.
- Animate through refs in `useFrame`, not React state.
- `<Canvas>` accepts only react-two.js components as children. DOM elements warn in development.

### Adding or changing a component

1. Add or edit `lib/[Component].tsx`. Export the component, its `Ref…` type and its `…Props` type from `lib/main.ts`.
2. Update `lib/propertyMatrix.ts` and `docs/property-matrix.md`, then the README if usage changes.
3. Add tests in `tests/`.

## Types

- Types live in the `.ts` and `.tsx` source. `build:lib` generates the `.d.ts` files in `dist/`; never write those by hand.
- Take prop types from the Two.js instance type, as in `[K in Extract<CircleProps, keyof Instance>]?: Instance[K]`, and add only React-specific props such as `x`, `y` and event handlers.
- `tests/propertyMatrix.test.tsx` holds type assertions. Vitest doesn't type-check, so `npx tsc -b` covers `lib/` and `src/` but not the tests.

### Updating the Two.js version

Change these together: the version and peer dependency in `package.json`, `package-lock.json`, `SUPPORTED_TWO_VERSION` in `lib/propertyMatrix.ts`, its test, `docs/property-matrix.md`, and the README requirements.

## Testing

jsdom has no GPU, so the unit tests mock the WebGL renderer. If you change rendering, sizing or pointer events, also run `npm run dev` and open <http://localhost:3000/tests/browser/>, which checks real SVG, Canvas and WebGL.

## Pull requests

- Target `main`. Describe the problem and the solution, and link the issue if there is one.
- Run the tests, lint, `npx tsc -b` and `npm run build:lib` first, and say in the description what you ran. GitHub Actions only builds the documentation site for pull requests, so it won't catch failures in the others.
- Add a regression test for a bug fix and tests for new behavior.
- Don't commit `dist/` or `docs-dist/`. Both are gitignored; the publish workflow builds `dist/` from a version tag.
- Leave version bumps and tags to the maintainer.

## Playground notes

### Wiremarks blocks

`---` (three or more hyphens on their own line) starts a new block. Entity
names are canonical only *within* a block, so the same name written in two
blocks renders as two independent entities. Blank lines are cosmetic and
never split a block; comments never split one either.

Node ids are scoped as `` `${name}\u0000${occurrence}` `` where occurrence
counts blocks mentioning that name, in document order. `node.name` stays the
raw name and is what gets rendered — ids are internal only. Changing this
scheme requires bumping `POSITIONS_VERSION` in `storage.ts`, since stored
drag positions are keyed by id.

### Diffs

Compares texts visually by tokenizing, stemming (Porter2 via
`wink-porter2-stemmer`), and grouping shared vocabulary into a central Shared
Words column. `buildModel` is pure; `useProgressiveReveal` drives the reveal
per frame. Storage is versioned with `STORAGE_KEY = 'diffs-state-v1'`.

Text in `StatLine` and `Legend` must set `baseline={TEXT_BASELINE}`
(`'baseline'` → `dominant-baseline: alphabetic`). The `y` offsets
(`SIZE * 0.33` for the word, `SIZE * 0.25` for the tally) were tuned against
that, so Two.js's `middle` default renders the text about 5.6px low.
