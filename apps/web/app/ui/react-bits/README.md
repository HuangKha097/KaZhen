# React Bits components used by KaZhen

Installed on 2026-10-03 with the user-requested command in `apps/web`:

```powershell
pnpm dlx shadcn@latest add @react-bits/ShapeGrid-TS-CSS --yes
```

Source: [ShapeGrid registry](https://reactbits.dev/r/ShapeGrid-TS-CSS.json), [upstream repository](https://github.com/DavidHDev/react-bits). Original source hashes and retrieval timestamp are in `source-manifest.json`. Upstream **MIT + Commons Clause License Condition v1.0** is preserved in `LICENSE.txt`; these files are adapted upstream components, not original KaZhen artwork.

Local adaptations:

- ShapeGrid: configurable cream fade color, transparent gradient center, reduced-motion static rendering, redraw on resize. Used only as decorative auth background (sign-in and sign-up); it does not intercept form controls and uses a plain 2D canvas with no extra runtime dependency.
- The homepage renders a static banner with a link to the lesson list. The unused MorphSlider component (and its `ogl`/`gsap` dependencies) was removed on 2026-12-07.

The shadcn CLI is a transient install tool, not an app runtime dependency. `components.json` and the web `@/*` alias resolve registry output into this directory without replacing the app theme.
