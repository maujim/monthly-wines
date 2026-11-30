# Repository Guidelines

## Project Overview

Monthly wines is a standalone wine-event experience: guests choose one of six unidentified bottles in a cellar and explore its illustrated 3D label. It is a static React app, without a backend, accounts, or checkout. `GOAL.txt` is the original brief; later user requests and current behavior supersede its horizontal-only rotation, Close-only dismissal, and scrolling details. Desktop `/bottle` also exposes the bottle workbench.

## Architecture & Data Flow

`src/App.jsx` owns location-derived views, browser history, dialog phases, sizing, focus, and input handling. There is no router library: `/` shows the cellar, `/bottle` shows the independent Wild Hours default, and `/w/<normalized-name>[-<vintage>]` shows a lineup wine. Unknown paths show a not-found view. Keep navigation and static output using the same `winePath()` helper. At `min-width: 900px`, `/bottle` renders `BottleStudio` instead of `WineView`; mobile `/bottle` and lineup routes use `WineView`.

`src/bottle-model.js` is the renderer-independent bottle model: geometry, materials, label textures, quaternion rotation, back reveal, parked orientation, and contained liquid. `src/bottle-scene.js` owns the standalone orthographic renderer, frame loop, and shared `createBottleLighting()`; `src/Bottle.jsx` bridges React to `createBottleScene()`. Preserve explicit GPU disposal and label-texture cleanup.

Back labels use a consistent 24px Georgia text size with centered, naturally wrapped metadata; never compress text with canvas `fillText`'s `maxWidth`. Separator ornaments are drawn canvas strokes, not Unicode glyphs that vary by platform.

The 3D cellar uses `src/Cellar.jsx` → `src/cellar-scene.js`: one transparent orthographic scene and one canvas shared by the `wood` and `clay` styles. Wood renders real plank cubbies with rectangular close-packed compartments, actual side/divider/top/bottom/back thickness, and deep shelves; clay renders six staggered extruded hex modules with round bores and dark per-bore depth, plus solid terracotta half-hex caps that close only the top-left and bottom-right corners (left column: half-hex cap plus three full modules; right column: three full modules plus half-hex cap); the top and bottom edges are flat while the outer sides keep the jagged hex profile. Wood preview models carry each wine's real static front/back curved body-label artwork; clay preview models stay anonymous. Both styles have one revealed selected model. The scene supplies projected slot hit rectangles, origin coordinates, `--cellar-rack-ratio`, shared lighting, and real contact shadows. On opening, the same canvas moves into WineView's viewport layer; it returns to the root host on close, without recreating the WebGL context. The root scene renders on layout, scroll, and resize only; once a selected model exists, a normal artwork frame loop runs. Shared-scene materials keep stable colors throughout pickup/return (clay uses its dark constant terracotta tone); only the legacy arches DOM rack dims. Transition callbacks fire after the final scene render with actual elapsed milliseconds. Arches keeps CSS compartments plus per-slot preview `Bottle` instances.

Only revealed/selected bottles mount a live hidden `MeshGradient` canvas supplying artwork for curved, unlit label textures. Wood shelf previews use the same artwork without ongoing shader loops: `Cellar` briefly mounts `LabelArtworkCapture` for each uncaptured wine, renders the normal label props at `speed={0}` and the deterministic frame, copies the pixels into a plain canvas snapshot, then unmounts the shader; snapshots are reused per wine across scene, style, and shelf changes. Preview and revealed labels share the canvas `CanvasTexture` path, with all label textures disposed alongside their model. Clay and arches previews stay anonymous. Preserve effect cleanup and reduced-motion handling for ambient artwork.

WineView has bottom pill actions: outlined Return to cellar and dark More info. Initial focus goes to the dialog, not a button; keep keyboard focus indicators. `showBack(style, onComplete)` returns `started`, `already-positioned`, or `blocked`. Only `started` enters phase `info` and eventually reports actual elapsed milliseconds after rendering. An aligned pose is an explicit `open` → `open` no-op: no animation record, timing, callback, or input lock. WineView silently keeps the button reading “More info”; already-positioned feedback appears only in the desktop `/bottle` workbench. Motion uses `shortest` (default: shortest quaternion path at 180 degrees/second), `axis-steps` (X, Y, Z, 200 ms each), or `spin-loop` (2400 ms, three full turns, smoothly arriving from the current arbitrary quaternion). The 600 ms axis sequence also skips already-aligned poses; every style shares the explicit aligned `open` → `open` no-op.

Root Settings is a native modal dialog with an × close control and transparent backdrop. Cellar style selects `wood` (default wooden cubbies), `clay` (terracotta honeycomb), or `arches` (original windows), via `data-cellar-style` on `.rack`. Wood and clay are both real 3D geometry in the shared scene; arches is the legacy CSS-only rack. Shelf view selects `head-on` or `tilted` for wood/clay only; the choice is stored per material so switching styles preserves each view (defaults: wood head-on, clay tilted). Bottle orientation selects `base` (default, base facing out) or `neck`. Info animation selects shortest path, three-axis steps, or the spin loop. These choices live in App state across opening/returning; the same `infoAnimationStyle` prop also drives the desktop `/bottle` workbench. Reload restores wood, head-on, base, and shortest-path defaults; no choice is persisted. Preserve slot centers, bottle anchors, and scene geometry projections so pickup and return stay aligned.

The footer contains heading-styled plum links/actions above the cropped wordmark: `/bottle` opens the workbench and Settings opens the existing dialog. The workbench anchor keeps its real `href` (modified clicks and new tabs still load normally) but uses in-app history for plain primary clicks so root settings such as the info animation style survive navigation. Keep the footer inert beneath WineView; do not restore a header Settings trigger. The landing brand mark (`div.brand-mark`, `aria-hidden="true"`) is an inline eight-ray SVG stroke sized by the class font-size (`1em`), not a Unicode glyph whose treatment varies by platform.

Only phase `open` permits 3D interaction: cellar → `opening` → `open` ↔ `info`; Return/Escape from open/info goes through `closing`. Default pickup and reinsertion are 1800 ms. Wood/clay pickup allocates 72 ms to the initial lift, 558 ms to withdrawal, 954 ms to travel, and 216 ms to settling. The bottle rests supported on the compartment floor or shelf at load, lifts clear of the shelf, withdraws fully before tipping, and settles at the viewer; return reverses this, inserts centered, then lowers onto the same supported axis. Origin-backed return captures the current pose, including mid-More-info or free rotation, so it starts without a reset snap. Arches retains the WAAPI carrier path. Direct wine links skip pickup and close immediately because they have no source recess. These explicit animations run even with reduced motion. `WineView` shows no pickup timing overlay, More info clock, or diagnostic panel on any route, including mobile `/bottle`; timing diagnostics exist only in the desktop `/bottle` workbench, where `ViewerDebug` reports direct entry, live phase, and the latest measured pickup/return preview label and elapsed time. Cancel timers, observers, animations, and completion callbacks on navigation/disposal.

Pickup presentation uses `--pickup-duration` from `BOTTLE_TRANSITION`: cellar chrome fades out first, the warm backdrop and shared shelf crossfade during travel, then title, metadata, and actions arrive with a small stagger before phase `open`. Return reverses the surrounding fade; direct links and More info do not replay it. Reduced motion removes the text translation/stagger, not the explicit bottle flight. Never transform the sheet/stage to achieve these effects: their bounds anchor the 3D path. Rack fading excludes the active bottle, preserves base material colors, and restores cached opacity/transparency/depth-write/shadow flags. Register late wooden label materials when artwork attaches; never traverse materials every frame. Forced-visible workbench racks do not fade.

Desktop `/bottle` uses `src/BottleStudio.jsx`, a nonmodal workbench with four native tabs: Default (live bottle plus Return and More info), Pickup (one continuous four-section timing graph, per-step duration/curve inputs, lift control, and real source-bore return/pickup previews), Axis (surface raycasts, drag telemetry, and CAD-style local XYZ guides), and Liquid (enable, fill, viscosity, and slosh). Pickup gives roughly half the viewport to the editor and a smaller bottle preview; other modes retain the compact sidebar. The studio owns one `createCellarScene` lifetime and one live settings object; its source rack is visible only in Pickup, and the scene canvas is not remounted per tab. Both preview buttons share styling; disabled actions are gray.

`src/bottle-settings.js` holds canonical defaults and input bounds: motion `{lift, steps}` and liquid `{enabled, fill, viscosity, slosh}`. Each step (`lift`, `pull`, `travel`, `settle`) owns `{duration, curve}`: milliseconds bounded to 20–4000 and `[x1, y1, x2, y2]` bounded to 0–1. `getMotionTiming()` derives total duration and normalized boundaries; never synchronize duplicate timing state. The default curve `[1/3, 0, 2/3, 1]` preserves smoothstep. `MOTION_PRESETS` includes Original (144/486/954/216 ms) and Quicker lift (72/558/954/216 ms, default); applying presets preserves lift height and liquid settings. `MotionCurveEditor.jsx` displays all four phases and eight handles on one timeline, with duration-proportional widths and equal phase-progress bands—not physical distance. `motion-curve.js` samples the same curves for carrier and bottle pose. Scene and model snapshot timing at flight start; return evaluates the reversed path, including orientation alignment. Keep withdrawal before tipping and final lowering onto the support. `setViewTarget()` also invalidates rack layout so sidebar movement cannot leave source geometry behind the editor.

The graph uses phase names rather than percentage ticks. Dragging its three vertical dividers redistributes time between adjacent steps while preserving their combined duration and the total; both remain within step bounds. Dividers support arrow keys (10 ms; Shift: 100 ms) and release on cancel/blur. Numeric duration fields still change the total. Lift height is edited inside the Lift phase controls, not a separate sidebar slider; presets preserve it. Keep Bézier handles above divider hit areas so both remain usable.

`src/bottle-liquid.js` owns the contained-liquid meshes and shaders; disabled liquid reproduces the original opaque fill, while enabled liquid uses a gravity-aligned free surface and damped slosh in the existing frame loop (sampled-volume approximation, not CFD). `src/bottle-inspector.js` supplies surface hits and real drag-axis telemetry. `src/bottle-axes.js` follows the model's local frame: RGB highlights the dominant local axis, while amber shows the actual free-rotation axis, not an axis lock. Guides render only in Axis mode and share the scene's frame loop and disposal. No settings are persisted.

Enabled liquid uses alpha-blended glass rather than high transmission: the transparent renderer has no opaque background for the transmission pass to sample. Preserve the original glass material when liquid is disabled and keep label materials unlit.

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

Use plain JavaScript ES modules and functional React components: two-space indentation, single quotes, semicolons, camelCase functions, and PascalCase components. Follow the existing compact JSX and CSS; do not introduce a state, styling, or dependency-injection framework. Import React explicitly in JSX modules, matching the existing source.

- Keep user-visible view/phase/settings state in hooks; keep DOM, renderer, and interaction handles in refs or renderer-local variables. Derive flags rather than synchronize duplicate state.
- Pass wine data, artwork elements, renderer hosts, and settings explicitly. Pair listeners, observers, animations, and GPU resources with cleanup.
- Prefer early returns and direct trusted paths over nested branches, blanket catches, or forwarding wrappers. Use `async`/`await` for the Node build script.
- Change the lineup in `src/data.js`. IDs must stay unique and stable; `defaultWine` is independent of `collection.wines`. `color` is the short visible category; `style` belongs on the back label. Region and vintage are optional; `label.frame` preserves repeatable artwork.
- Use CSS custom properties for shared dimensions/insets. Keep canvas anchoring and transition timing tied to `BOTTLE_FRAME` and `BOTTLE_TRANSITION` in `src/bottle-model.js`, and wood/clay rack sizing tied to the scene-written `--cellar-rack-ratio`. Rotation must not dynamically zoom the bottle or introduce an extra clipping frame.

## Important Files

- `index.html`: exact browser title `monthly wines`, metadata, root-absolute icon links.
- `src/main.jsx`: React mount and stylesheet import.
- `src/App.jsx`: routes, navigation, dialog phases, settings, and shared wood/clay versus legacy arches renderer selection.
- `src/Bottle.jsx`, `src/bottle-model.js`, `src/bottle-scene.js`: standalone React bridge, shared bottle model, and orthographic standalone renderer/lighting.
- `src/Cellar.jsx`, `src/cellar-scene.js`: shared cellar bridge and single scene/controller with wood cubbies or hex modules, shelf views, static-labeled wood previews, projected controls, and pickup/return rig.
- `src/bottle-settings.js`, `src/bottle-liquid.js`, `src/bottle-inspector.js`: renderer settings/bounds, contained liquid, and read-only surface/rotation diagnostics.
- `src/BottleStudio.jsx`, `src/bottle-studio.css`: desktop `/bottle` workbench and its styles.
- `src/ViewerDebug.jsx`: desktop `/bottle` workbench diagnostic panel (`phase`, `infoResult`, optional `motionResult`) for direct entry, More info, and measured pickup/return previews; it is not rendered in any `WineView`.
- `src/data.js`, `src/routes.js`: content and shared URL contract; changing a name or vintage changes its URL.
- `scripts/build-routes.mjs`: copies built HTML into `/bottle` and each lineup route directory for static hosting without SPA rewrites.
- `src/styles.css`: responsive cellar, viewport-sized wine overlay, footer, safe-area spacing, debug panel, and interaction states.

## Runtime/Tooling Preferences

Use pnpm and preserve `pnpm-lock.yaml` and `pnpm-workspace.yaml` (`esbuild` builds are allowed). The build invokes Node; locked Vite 7 requires Node `^20.19.0 || >=22.12.0`. The project does not pin a Node or pnpm version. React 19 supports the existing ref-as-prop pattern; keep the explicit React import used by every JSX module.

The user normally has a dev server at `http://localhost:5173`. Reuse it; do not start another server or interfere with their visible browser. Prefer the requested single-pass, human-feedback workflow and nonintrusive verification.

## Testing & QA

No automated test framework, lint configuration, or coverage target exists. `pnpm build` checks bundling and route generation, not behavioral correctness. Do not introduce a test stack just for routine edits.

For affected behavior, use focused manual or hidden-browser checks: anonymous slot controls; free drag and release/cancel/blur; arrow-key rotation and Home reset; More info's locked animation and subsequent unlocked upright back view; Return/Escape cancellation; focus/scroll restoration; Back/Forward; direct URL reloads; reduced motion; and mobile viewport/safe-area sizing. For wood, verify real plank cubbies with rectangular compartments that match the projected native slot buttons; for clay, six packed hex modules with round bores and dark per-bore depth, solid half-hex caps only at the top-left and bottom-right corners (left half + three full, right three full + half), flat top and bottom edges, and jagged outer sides. In both, verify supported bottles at load, one canvas reused on open/close, projected slot focus/hit areas, head-on and tilted shelf views, clear-before-tip and reverse insert-then-settle, stable material color before/during/after pickup, and no pose snap when returning from free rotation or mid-More-info. Repeatedly switch wood/clay/arches and confirm no stale inline hit rectangles or leaked canvases (arches alone uses the CSS rack and WAAPI path). Check `base`/`neck` orientation end to end. On desktop `/bottle`, exercise the Default, Pickup, Axis, and Liquid tabs, live setting changes that do not mutate an in-flight transition, and the diagnostic panel's direct-entry, live pickup/return, measured preview-complete, More info complete, and already-in-position states. Preserve inert background controls and the WineView focus trap; the workbench is nonmodal. Check built direct-route files when changing routing, rather than relying only on Vite's development fallback.
