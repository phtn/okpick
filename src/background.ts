import { buildColorFormats, isColorFormatKey, type Rgba } from "./color";
import {
  AUTO_COPY_FORMAT_KEY,
  DEFAULT_AUTO_COPY_FORMAT,
  HISTORY_KEY,
  LATEST_PICK_KEY,
  MAX_HISTORY,
  type PickedColor,
  type PickPosition,
  type PickSample,
  type RuntimeMessage,
  type RuntimeResponse,
} from "./messages";

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false });
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected extension error.",
      } satisfies RuntimeResponse);
    });

  return true;
});

async function handleMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
): Promise<RuntimeResponse> {
  if (message.type === "START_PICK") {
    await startPick();
    return { ok: true };
  }

  if (message.type === "PICK_PIXEL") {
    const pick = message.sample
      ? buildPick(message.position, message.sample, sender.tab)
      : await samplePixel(message.position, sender.tab);
    await storePick(pick);
    await chrome.action.setBadgeText({ text: " " });
    await chrome.action.setBadgeBackgroundColor({
      color: [pick.rgba.r, pick.rgba.g, pick.rgba.b, Math.round(pick.rgba.a * 255)],
    });
    return { ok: true, pick };
  }

  if (message.type === "PICK_CANCELLED") {
    return { ok: true };
  }

  return { ok: false, error: "Unsupported message." };
}

async function startPick(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    throw new Error("No active tab found.");
  }

  if (tab.url && !isInjectableUrl(tab.url)) {
    throw new Error("This page does not allow extension picking.");
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"],
  });

  const screenshotDataUrl = await chrome.tabs.captureVisibleTab(
    tab.windowId ?? chrome.windows.WINDOW_ID_CURRENT,
    { format: "png" },
  );
  const stored = await chrome.storage.local.get(AUTO_COPY_FORMAT_KEY);
  const autoCopyFormat = isColorFormatKey(stored[AUTO_COPY_FORMAT_KEY])
    ? stored[AUTO_COPY_FORMAT_KEY]
    : DEFAULT_AUTO_COPY_FORMAT;

  await chrome.tabs.sendMessage(tab.id, {
    type: "ACTIVATE_PICKER",
    screenshotDataUrl,
    autoCopyFormat,
  } satisfies RuntimeMessage);
}

async function samplePixel(
  position: PickPosition,
  tab: chrome.tabs.Tab | undefined,
): Promise<PickedColor> {
  const windowId = tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  const { rgba, screenshot } = await readScreenshotPixel(dataUrl, position);
  return buildPick(position, { rgba, screenshot }, tab);
}

function buildPick(
  position: PickPosition,
  sample: PickSample,
  tab: chrome.tabs.Tab | undefined,
): PickedColor {
  const { rgba, screenshot } = sample;
  const formats = buildColorFormats(rgba);

  return {
    id: crypto.randomUUID(),
    rgba,
    formats,
    sampledAt: Date.now(),
    url: tab?.url,
    title: tab?.title,
    position,
    screenshot,
  };
}

async function readScreenshotPixel(
  dataUrl: string,
  position: PickPosition,
): Promise<{
  rgba: Rgba;
  screenshot: PickedColor["screenshot"];
}> {
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) {
    bitmap.close();
    throw new Error("Could not read the captured tab image.");
  }

  context.drawImage(bitmap, 0, 0);

  const scaleX = width / position.viewportWidth;
  const scaleY = height / position.viewportHeight;
  const x = clamp(Math.floor(position.clientX * scaleX), 0, width - 1);
  const y = clamp(Math.floor(position.clientY * scaleY), 0, height - 1);
  const [r = 0, g = 0, b = 0, alpha = 255] = context.getImageData(x, y, 1, 1).data;

  bitmap.close();

  return {
    rgba: { r, g, b, a: alpha / 255 },
    screenshot: {
      width,
      height,
      x,
      y,
    },
  };
}

async function storePick(pick: PickedColor): Promise<void> {
  const stored = await chrome.storage.local.get(HISTORY_KEY);
  const history = Array.isArray(stored[HISTORY_KEY])
    ? (stored[HISTORY_KEY] as PickedColor[])
    : [];
  const nextHistory = [pick, ...history.filter((item) => item.id !== pick.id)].slice(
    0,
    MAX_HISTORY,
  );

  await chrome.storage.local.set({
    [LATEST_PICK_KEY]: pick,
    [HISTORY_KEY]: nextHistory,
  });
}

function isInjectableUrl(url: string): boolean {
  return /^(https?:|file:)/.test(url);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
