import type { ColorFormatKey, ColorFormats, Rgba } from "./color";

export const LATEST_PICK_KEY = "okpick.latestPick";
export const HISTORY_KEY = "okpick.history";
export const AUTO_COPY_FORMAT_KEY = "okpick.autoCopyFormat";
export const DEFAULT_AUTO_COPY_FORMAT: ColorFormatKey = "hex";
export const MAX_HISTORY = 12;

export type PickPosition = {
  clientX: number;
  clientY: number;
  viewportWidth: number;
  viewportHeight: number;
};

export type PickSample = {
  rgba: Rgba;
  screenshot: {
    width: number;
    height: number;
    x: number;
    y: number;
  };
};

export type PickedColor = {
  id: string;
  rgba: Rgba;
  formats: ColorFormats;
  sampledAt: number;
  url?: string;
  title?: string;
  position: PickPosition;
  screenshot: {
    width: number;
    height: number;
    x: number;
    y: number;
  };
};

export type RuntimeMessage =
  | { type: "START_PICK" }
  | {
      type: "ACTIVATE_PICKER";
      screenshotDataUrl?: string;
      autoCopyFormat: ColorFormatKey;
    }
  | { type: "PICK_PIXEL"; position: PickPosition; sample?: PickSample }
  | { type: "PICK_CANCELLED" };

export type RuntimeResponse =
  | { ok: true; pick?: PickedColor }
  | { ok: false; error: string };
