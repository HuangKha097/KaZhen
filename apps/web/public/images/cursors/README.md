# KaZhen cursors

Original SVGs drawn directly for the user's custom-cursor request, 2026-10-03. Both have a natural 32×32 px size, warm orange/peach fill, dark orange outline and cream rim to stay visible on light/dark surfaces. No scripts, embedded assets, external resources or animation.

- `arrow.svg`: normal cursor, hotspot (4, 4).
- `hand.svg`: interactive elements, hotspot (10, 4).

Applied by the fine-pointer/hover media query in `app/globals.css`. Native fallback keywords remain. Text, disabled/busy controls, resizing and the banner's grab/grabbing cursors keep their intended states. No JS cursor overlay or dependency is added.
