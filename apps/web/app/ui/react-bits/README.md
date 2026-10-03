# React Bits components used by KaZhen

Installed on 2026-10-03 with the user-requested commands in `apps/web`:

```powershell
pnpm dlx shadcn@latest add @react-bits/ShapeGrid-TS-CSS --yes
pnpm dlx shadcn@latest add @react-bits/MorphSlider-TS-CSS --yes
```

Sources: [ShapeGrid registry](https://reactbits.dev/r/ShapeGrid-TS-CSS.json), [MorphSlider registry](https://reactbits.dev/r/MorphSlider-TS-CSS.json), [upstream repository](https://github.com/DavidHDev/react-bits). Original source hashes and retrieval timestamp are in `source-manifest.json`. Upstream **MIT + Commons Clause License Condition v1.0** is preserved in `LICENSE.txt`; these files are adapted upstream components, not original KaZhen artwork.

Local adaptations:

- ShapeGrid: configurable cream fade color, transparent gradient center, reduced-motion static rendering, redraw on resize. Used only as decorative auth background; it does not intercept form controls.
- MorphSlider: expose index-change callback and localized labels; indicators jump to the requested index instead of advancing one step; composite transparent PNGs on peach with optional contain fit. Static image and keyboard navigation for reduced motion or unavailable WebGL. Pause GPU rendering when offscreen/hidden; guard asynchronous texture loads after destroy.
- Homepage uses three local `/images/mo-kem` illustrations as a full-width decorative banner, following the user's later instruction: no text, CTA, arrows or indicators. Autoplay every 6 seconds, paused by hover/focus and disabled with reduced motion. Arrow keys/pointer drag remain available. No default external demo images are used by the app; banner changes do not alter lesson/history/practice data.

Runtime dependencies added for MorphSlider: `ogl` 1.0.11 and `gsap` 3.15.0, pinned in `apps/web/package.json` and the workspace lockfile. The shadcn CLI is a transient install tool, not an app runtime dependency. `components.json` and the web `@/*` alias resolve registry output into this directory without replacing the app theme.
