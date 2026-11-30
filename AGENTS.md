# Repository Guidelines

## Project Overview

Monthly wines is a standalone wine-event experience: guests choose one of six unidentified bottles in a cellar and explore its illustrated 3D label. It is a static React app, without a backend, accounts, or checkout. `GOAL.txt` is the original brief; later user requests and current behavior supersede its horizontal-only rotation, Close-only dismissal, and scrolling details.

## Architecture & Data Flow

`src/App.jsx` owns location-derived views, browser history, dialog phases, sizing, focus, and input handling. There is no router library: `/` shows the cellar, `/bottle` shows the independent Wild Hours default, and `/w/<normalized-name>[-<vintage>]` shows a lineup wine. Unknown paths show a not-found view. Keep navigation and static output using the same `winePath()` helper.

React's `Bottle` component bridges to `createBottleScene()` in `src/bottle-scene.js`. The renderer owns Three.js geometry, materials, textures, quaternion rotation, and animation frames. A hidden `MeshGradient` canvas supplies artwork to curved label textures. Labels use unlit materials to preserve their colors. Recess bottles render once; revealed bottles update artwork, respecting reduced motion. Preserve explicit GPU disposal and effect cleanup.

WineView has bottom pill actions: outlined Return to cellar and dark More info. Initial focus goes to the dialog, not a button; keep visible focus indicators for keyboard navigation. `showBack(onComplete)` moves from the actual current pose to a perfectly upright back label along the shortest quaternion path at a fixed 180 degrees per second, without extra turns or a minimum duration. It continues to report actual elapsed milliseconds after its final frame renders; its temporary button subline displays that measured duration.

Only phase `open` permits 3D interaction: cellar → `opening` → `open` ↔ `info`; Return/Escape from open/info goes through `closing`. Pickup combines live 3D geometry motion with carrier travel, using shared timing from `BOTTLE_TRANSITION`; its fixed 1.8-second duration stays unchanged. Direct wine routes skip pickup. Explicitly triggered pickup and More info stay animated even with reduced motion; ambient artwork and return retain their preference handling. The temporary red pickup overlay measures entry only and retains its final reading; do not add return instrumentation. Cancel timers, animations, and completion callbacks on navigation/disposal.

## Key Directories

- `src/`: application, editable wine data, renderer, and global CSS.
- `public/`: root-served favicon assets; reference `/favicon.svg`, not `/public/favicon.svg`.
- `scripts/`: static-route generation after Vite builds.
- `dist/`: generated production output, ignored by Git; never edit it directly.

## Development Commands

```sh
pnpm install
pnpm dev      # Vite development server
pnpm build    # Vite build, then static wine-route generation
pnpm preview  # Serve the production output locally
```

Running `vite build` alone skips the direct-route HTML copies. There are no `test` or `lint` scripts.

## Code Conventions & Common Patterns

Use plain JavaScript ES modules and functional React components: two-space indentation, single quotes, semicolons, camelCase functions, and PascalCase components. Follow the existing compact JSX and CSS; do not introduce a state, styling, or dependency-injection framework.

- Keep user-visible view/phase state in hooks; keep DOM, renderer, and interaction handles in refs or renderer-local variables. Derive flags rather than synchronize duplicate state.
- Pass wine data, artwork elements, and renderer hosts explicitly. Pair listeners, observers, animations, and GPU resources with cleanup.
- Prefer early returns and direct trusted paths over nested branches, blanket catches, or forwarding wrappers. Use `async`/`await` for the Node build script.
- Change the lineup in `src/data.js`. IDs must stay unique and stable; `defaultWine` is independent of `collection.wines`. `color` is the short visible category; `style` belongs on the back label. Region and vintage are optional; `label.frame` preserves repeatable artwork.
- Use CSS custom properties for shared dimensions/insets. Keep canvas anchoring and transition timing tied to `BOTTLE_FRAME` and `BOTTLE_TRANSITION`. Rotation must not dynamically zoom the bottle or introduce an extra clipping frame.

## Important Files

- `index.html`: exact browser title `monthly wines`, metadata, root-absolute icon links.
- `src/main.jsx`: React mount and stylesheet import.
- `src/data.js`, `src/routes.js`: content and shared URL contract; changing a name or vintage changes its URL.
- `scripts/build-routes.mjs`: copies built HTML into `/bottle` and each lineup route directory for static hosting without SPA rewrites.
- `src/styles.css`: responsive cellar, viewport-sized wine overlay, footer, safe-area spacing, and interaction states.

## Runtime/Tooling Preferences

Use pnpm and preserve `pnpm-lock.yaml` and `pnpm-workspace.yaml` (`esbuild` builds are allowed). The build invokes Node; locked Vite 7 requires Node `^20.19.0 || >=22.12.0`. The project does not pin a Node or pnpm version. React 19 supports the existing ref-as-prop pattern.

The user normally has a dev server at `http://localhost:5173`. Reuse it; do not start another server or interfere with their visible browser. Prefer the requested single-pass, human-feedback workflow and nonintrusive verification.

## Testing & QA

No automated test framework, lint configuration, or coverage target exists. `pnpm build` checks bundling and route generation, not behavioral correctness. Do not introduce a test stack just for routine edits.

For affected behavior, use focused manual or hidden-browser checks: anonymous slot controls; free drag and release/cancel/blur; arrow-key rotation and Home reset; More info's locked animation and subsequent unlocked upright back view; Return/Escape cancellation; focus/scroll restoration; Back/Forward; direct URL reloads; reduced motion; and mobile viewport/safe-area sizing. Preserve inert background controls and the focus trap. Check built direct-route files when changing routing, rather than relying only on Vite's development fallback.
