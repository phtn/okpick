import { expect, test } from "bun:test";
import { buildColorFormats, normalizeRgba } from "./color";

test("normalizes rgba channel bounds", () => {
  expect(normalizeRgba({ r: 300, g: -5, b: 12.4, a: 2 })).toEqual({
    r: 255,
    g: 0,
    b: 12,
    a: 1,
  });
});

test("formats pure red across common color spaces", () => {
  const formats = buildColorFormats({ r: 255, g: 0, b: 0, a: 1 });

  expect(formats.hex).toBe("#ff0000");
  expect(formats.hexa).toBe("#ff0000ff");
  expect(formats.rgb).toBe("rgb(255, 0, 0)");
  expect(formats.rgba).toBe("rgba(255, 0, 0, 1)");
  expect(formats.hsl).toBe("hsl(0deg, 100%, 50%)");
  expect(formats.hsv).toBe("hsv(0deg, 100%, 100%)");
  expect(formats.hwb).toBe("hwb(0deg 0% 0% / 1)");
  expect(formats.cmyk).toBe("cmyk(0%, 100%, 100%, 0%)");
  expect(formats.oklch).toBe("oklch(0.628 0.258 29.23)");
});

test("preserves alpha in alpha-capable formats", () => {
  const formats = buildColorFormats({ r: 10, g: 20, b: 30, a: 0.5 });

  expect(formats.hexa).toBe("#0a141e80");
  expect(formats.rgba).toBe("rgba(10, 20, 30, 0.5)");
  expect(formats.oklch).toEndWith("/ 0.5)");
});
