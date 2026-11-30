# Repository Guidelines

## Project Overview

Monthly wines is a standalone wine-event experience: guests choose one of six unidentified bottles in a cellar and explore its illustrated 3D label. It is a static React app, without a backend, accounts, or checkout. `GOAL.txt` is the original brief; later user requests and current behavior supersede its horizontal-only rotation, Close-only dismissal, and scrolling details.

## Architecture & Data Flow

`src/App.jsx` owns location-derived views, browser history, dialog phases, sizing, focus, and input handling. There is no router library: `/` shows the cellar, `/bottle` shows the independent Wild Hours default, and `/w/<normalized-name>[-<vintage>]` shows a lineup wine. Unknown paths show a not-found view. Keep navigation and static output using the same `winePath()` helper.

React's `Bottle` component bridges to `createBottleScene()` in `src/bottle-scene.js`. The renderer owns Three.js geometry, materials, textures, quaternion rotation, and animation frames. Each cellar slot currently creates full bottle geometry but renders only once. Only revealed bottles mount the hidden `MeshGradient` canvas that supplies artwork to curved, unlit label textures. Preserve explicit GPU disposal, effect cleanup, and reduced-motion handling for ambient artwork.

WineView has bottom pill actions: outlined Return to cellar and dark More info. Initial focus goes to the dialog, not a button; keep keyboard focus indicators. `showBack(style, onComplete)` returns `started`, `already-positioned`, or `blocked`. Only `started` enters phase `info` and eventually reports actual elapsed milliseconds after rendering. An aligned pose is an explicit `open` → `open` no-op: no animation record, timing, callback, or input lock; the button reads “Already in position.” Motion uses `shortest` (default: shortest quaternion path at 180 degrees/second) or `axis-steps` (X, Y, Z, 200 ms each). The 600 ms axis sequence also skips already-aligned poses.

Root Settings is a native modal dialog with an × close control and transparent backdrop. Cellar style selects `wood` (default wooden cubbies), `clay` (terracotta hexagons), or `arches` (original windows), via `data-cellar-style` on `.rack`. Materials and compartment shapes are CSS-only; preserve `.slot` centers and bottle anchors so pickup/return stay aligned. Both style selections live in App state across opening/returning; reload restores wood and shortest-path defaults.

Only phase `open` permits 3D interaction: cellar → `opening` → `open` ↔ `info`; Return/Escape from open/info goes through `closing`. Pickup retains its approved 1.8-second geometry/carrier path. Origin-backed return runs that exact path backward, capturing the current pose (including mid-More-info), then aligning with the recess without a reset snap. Direct wine links skip pickup and close immediately because they have no source recess. These explicit animations run even with reduced motion. The temporary red pickup overlay measures entry only; no return instrumentation exists. Cancel timers, animations, and completion callbacks on navigation/disposal.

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
