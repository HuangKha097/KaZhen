# React Bits components used by KaZhen

Installed on 2026-10-03 with the user-requested commands in `apps/web`:

```powershell
pnpm dlx shadcn@latest add @react-bits/ShapeGrid-TS-CSS --yes
pnpm dlx shadcn@latest add @react-bits/MorphSlider-TS-CSS --yes
```

Sources: [ShapeGrid registry](https://reactbits.dev/r/ShapeGrid-TS-CSS.json), [MorphSlider registry](https://reactbits.dev/r/MorphSlider-TS-CSS.json), [upstream repository](https://github.com/DavidHDev/react-bits). Original source hashes and retrieval timestamp are in `source-manifest.json`. Upstream **MIT + Commons Clause License Condition v1.0** is preserved in `LICENSE.txt`; these files are adapted upstream components, not original KaZhen artwork.

Local adaptations:

- ShapeGrid: configurable cream fade color, transparent gradient center, reduced-motion static rendering, redraw on resize. Used only as decorative auth background; it does not intercept form controls.
- MorphSlider uses the WebGL melt transition, with a CSS fade if WebGL is unavailable or the context is lost. Reduced motion uses static frames with keyboard navigation. GPU rendering pauses when the slider is offscreen or its tab is hidden.
- The homepage rotates four local `/images/banners` images every 6 seconds. Hover, focus, a hidden tab and reduced motion pause autoplay. The left and right arrow keys change the image. Dragging is supported with WebGL.

Runtime dependencies added for MorphSlider: `ogl` 1.0.11 and `gsap` 3.15.0, pinned in `apps/web/package.json` and the workspace lockfile. The shadcn CLI is a transient install tool, not an app runtime dependency. `components.json` and the web `@/*` alias resolve registry output into this directory without replacing the app theme.
