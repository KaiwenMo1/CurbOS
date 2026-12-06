# Implemented web design system

[CONFIRMED] The current map workspace is implemented in feature components and a shared CSS file. CurbOS uses a restrained cream/forest palette, tinted evidence notices and neutral map presentation. The current layout traces to the merged map redesign in PR #6. [Workspace CSS](../../apps/web/src/index.css) · [Workspace](../../apps/web/src/App.tsx) · [PR #6](https://github.com/KaiwenMo1/CurbOS/pull/6)

| Design concern | Current implementation |
| --- | --- |
| Typography | [CONFIRMED] Instrument Serif for editorial headings and DM Sans for interface copy. Latin WOFF2 files are served locally with fallback stacks and `font-display: swap`. [CSS](../../apps/web/src/index.css) · [Font licenses](../../apps/web/public/licenses) |
| Color and spacing | [CONFIRMED] CSS custom properties define canvas, paper, ink, muted, border, accent, selection and notice colors, plus responsive gutters and panel radius. `color-scheme` and `light-dark()` handle light and dark. [CSS tokens](../../apps/web/src/index.css#L17) |
| Layout | [CONFIRMED] The header holds wordmark and persistent data notice. Workspace gives the map priority beside trip and evidence controls on wide screens. It stacks at 52rem with further compact spacing at 27rem. [Workspace](../../apps/web/src/App.tsx) · [Responsive CSS](../../apps/web/src/index.css#L672) |
| Controls | [CONFIRMED] Native trip radios, retry buttons and source segment select, with named groups, live state text, keyboard-visible focus, skip link, and focus return from closed segment detail. [App](../../apps/web/src/App.tsx) · [Evidence panel](../../apps/web/src/discovery/DiscoveryPanel.tsx) |
| Feedback | [CONFIRMED] Separate notice for unverified parking, map renderer/no-style messaging, backend state, and evidence visibility/failure. Source segments display attribution and constrained source details. Reduced-motion and forced-colors styles are checked in. [Status](../../apps/web/src/BackendStatus.tsx) · [Viewport](../../apps/web/src/MapViewport.tsx) · [CSS adaptations](../../apps/web/src/index.css#L653) |

[CONFIRMED] The map is opt-in. Styles are restricted to permitted URI forms, with tiles, fonts, sprites and attribution governed by the chosen style/provider. The code bundles a worker, removes the map and listeners at teardown, and distinguishes renderer startup failure or lost context. The fallback graphic carries no measured curb data. [Map implementation](../../apps/web/src/MapViewport.tsx) · [Provider configuration](../../README.md#optional-basemap)

[PARTIAL] Unit and existing Chromium evidence cover bounded state, viewport, keyboard interaction and synthetic MapLibre behavior. Formal WCAG conformance, multi-browser parity, provider reliability and a separate external design-system record were not established. [Frontend tests](../../apps/web/src/App.test.tsx) · [Browser gate](../../apps/web/tests/readiness.e2e.mjs) · [Known issues](KNOWN_ISSUES.md)
