# OkPick

Chrome extension for picking a visible pixel from the active tab and copying it
as HEX, RGB, RGBA, HSL, HSLA, HSV, HWB, CMYK, XYZ, LAB, LCH, OKLAB, and OKLCH.

## Develop

```sh
bun install
bun run build
```

Load `dist/` in Chrome from `chrome://extensions` with Developer mode enabled.
You can also load the project root after running `bun run build`.

## Commands

```sh
bun run build
bun run typecheck
bun test
```
