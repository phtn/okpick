export type Rgba = {
  r: number;
  g: number;
  b: number;
  a: number;
};

export type ColorFormat = {
  label: string;
  value: string;
};

export type ColorFormats = {
  hex: string;
  hexa: string;
  rgb: string;
  rgba: string;
  hsl: string;
  hsla: string;
  hsv: string;
  hwb: string;
  cmyk: string;
  xyz: string;
  lab: string;
  lch: string;
  oklab: string;
  oklch: string;
};

export const COLOR_FORMAT_OPTIONS = [
  { key: "hex", label: "HEX" },
  { key: "hexa", label: "HEXA" },
  { key: "rgb", label: "RGB" },
  { key: "rgba", label: "RGBA" },
  { key: "hsl", label: "HSL" },
  { key: "hsla", label: "HSLA" },
  { key: "hsv", label: "HSV" },
  { key: "hwb", label: "HWB" },
  { key: "cmyk", label: "CMYK" },
  { key: "xyz", label: "XYZ" },
  { key: "lab", label: "LAB" },
  { key: "lch", label: "LCH" },
  { key: "oklab", label: "OKLAB" },
  { key: "oklch", label: "OKLCH" },
] as const satisfies ReadonlyArray<{ key: keyof ColorFormats; label: string }>;

export type ColorFormatKey = (typeof COLOR_FORMAT_OPTIONS)[number]["key"];

const D65 = {
  x: 0.95047,
  y: 1,
  z: 1.08883,
};

export function normalizeRgba(input: Rgba): Rgba {
  return {
    r: clampInt(input.r, 0, 255),
    g: clampInt(input.g, 0, 255),
    b: clampInt(input.b, 0, 255),
    a: clamp(input.a, 0, 1),
  };
}

export function buildColorFormats(input: Rgba): ColorFormats {
  const rgba = normalizeRgba(input);
  const { r, g, b, a } = rgba;
  const [h, s, l] = rgbToHsl(r, g, b);
  const [hsvH, hsvS, hsvV] = rgbToHsv(r, g, b);
  const [hwbH, whiteness, blackness] = rgbToHwb(r, g, b);
  const [c, m, y, k] = rgbToCmyk(r, g, b);
  const xyz = rgbToXyz(r, g, b);
  const lab = xyzToLab(xyz.x, xyz.y, xyz.z);
  const lch = labToLch(lab.l, lab.a, lab.b);
  const oklab = rgbToOklab(r, g, b);
  const oklch = labToLch(oklab.l, oklab.a, oklab.b);

  return {
    hex: rgbToHex(r, g, b),
    hexa: rgbaToHex(r, g, b, a),
    rgb: `rgb(${r}, ${g}, ${b})`,
    rgba: `rgba(${r}, ${g}, ${b}, ${formatAlpha(a)})`,
    hsl: `hsl(${formatHue(h)}, ${formatPct(s)}, ${formatPct(l)})`,
    hsla: `hsla(${formatHue(h)}, ${formatPct(s)}, ${formatPct(l)}, ${formatAlpha(a)})`,
    hsv: `hsv(${formatHue(hsvH)}, ${formatPct(hsvS)}, ${formatPct(hsvV)})`,
    hwb: `hwb(${formatHue(hwbH)} ${formatPct(whiteness)} ${formatPct(blackness)} / ${formatAlpha(a)})`,
    cmyk: `cmyk(${formatPct(c)}, ${formatPct(m)}, ${formatPct(y)}, ${formatPct(k)})`,
    xyz: `xyz(${formatNumber(xyz.x * 100)} ${formatNumber(xyz.y * 100)} ${formatNumber(xyz.z * 100)})`,
    lab: `lab(${formatNumber(lab.l)}% ${formatNumber(lab.a)} ${formatNumber(lab.b)} / ${formatAlpha(a)})`,
    lch: `lch(${formatNumber(lch.l)}% ${formatNumber(lch.c)} ${formatHue(lch.h)} / ${formatAlpha(a)})`,
    oklab: `oklab(${formatNumber(oklab.l)} ${formatNumber(oklab.a)} ${formatNumber(oklab.b)} / ${formatAlpha(a)})`,
    oklch: `oklch(${formatNumber(oklch.l)} ${formatNumber(oklch.c)} ${formatNumber(oklch.h, 2)}${formatOptionalAlpha(a)})`,
  };
}

export function formatsToRows(formats: ColorFormats): ColorFormat[] {
  return COLOR_FORMAT_OPTIONS.map(({ key, label }) => ({ label, value: formats[key] }));
}

export function isColorFormatKey(value: unknown): value is ColorFormatKey {
  return COLOR_FORMAT_OPTIONS.some((option) => option.key === value);
}

export function rgbaToCss({ r, g, b, a }: Rgba): string {
  return `rgba(${r}, ${g}, ${b}, ${formatAlpha(a)})`;
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbaToHex(r: number, g: number, b: number, a: number): string {
  return `${rgbToHex(r, g, b)}${toHex(Math.round(a * 255))}`;
}

function toHex(value: number): string {
  return clampInt(value, 0, 255).toString(16).padStart(2, "0");
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return [0, 0, l];
  }

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;

  if (max === rn) {
    h = 60 * (((gn - bn) / delta) % 6);
  } else if (max === gn) {
    h = 60 * ((bn - rn) / delta + 2);
  } else {
    h = 60 * ((rn - gn) / delta + 4);
  }

  return [normalizeHue(h), s, l];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const s = max === 0 ? 0 : delta / max;

  if (delta === 0) {
    return [0, s, max];
  }

  let h: number;
  if (max === rn) {
    h = 60 * (((gn - bn) / delta) % 6);
  } else if (max === gn) {
    h = 60 * ((bn - rn) / delta + 2);
  } else {
    h = 60 * ((rn - gn) / delta + 4);
  }

  return [normalizeHue(h), s, max];
}

function rgbToHwb(r: number, g: number, b: number): [number, number, number] {
  const [h] = rgbToHsl(r, g, b);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  return [h, Math.min(rn, gn, bn), 1 - Math.max(rn, gn, bn)];
}

function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);

  if (k === 1) {
    return [0, 0, 0, 1];
  }

  return [
    (1 - rn - k) / (1 - k),
    (1 - gn - k) / (1 - k),
    (1 - bn - k) / (1 - k),
    k,
  ];
}

function rgbToXyz(r: number, g: number, b: number): { x: number; y: number; z: number } {
  const rn = srgbToLinear(r / 255);
  const gn = srgbToLinear(g / 255);
  const bn = srgbToLinear(b / 255);

  return {
    x: rn * 0.4124564 + gn * 0.3575761 + bn * 0.1804375,
    y: rn * 0.2126729 + gn * 0.7151522 + bn * 0.072175,
    z: rn * 0.0193339 + gn * 0.119192 + bn * 0.9503041,
  };
}

function xyzToLab(x: number, y: number, z: number): { l: number; a: number; b: number } {
  const fx = labPivot(x / D65.x);
  const fy = labPivot(y / D65.y);
  const fz = labPivot(z / D65.z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

function rgbToOklab(r: number, g: number, b: number): { l: number; a: number; b: number } {
  const rn = srgbToLinear(r / 255);
  const gn = srgbToLinear(g / 255);
  const bn = srgbToLinear(b / 255);

  const l = Math.cbrt(0.4122214708 * rn + 0.5363325363 * gn + 0.0514459929 * bn);
  const m = Math.cbrt(0.2119034982 * rn + 0.6806995451 * gn + 0.1073969566 * bn);
  const s = Math.cbrt(0.0883024619 * rn + 0.2817188376 * gn + 0.6299787005 * bn);

  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function labToLch(l: number, a: number, b: number): { l: number; c: number; h: number } {
  return {
    l,
    c: Math.sqrt(a * a + b * b),
    h: normalizeHue((Math.atan2(b, a) * 180) / Math.PI),
  };
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function labPivot(value: number): number {
  return value > 216 / 24389 ? Math.cbrt(value) : ((24389 / 27) * value + 16) / 116;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(value: number): number {
  return ((value % 360) + 360) % 360;
}

function formatPct(value: number): string {
  return `${formatNumber(value * 100)}%`;
}

function formatHue(value: number): string {
  return `${formatNumber(value)}deg`;
}

function formatAlpha(value: number): string {
  return formatNumber(value, 3);
}

function formatOptionalAlpha(value: number): string {
  return value < 1 ? ` / ${formatAlpha(value)}` : "";
}

function formatNumber(value: number, maxDigits = 3): string {
  return Number(value.toFixed(maxDigits)).toString();
}
