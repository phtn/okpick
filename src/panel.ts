import {
  COLOR_FORMAT_OPTIONS,
  buildColorFormats,
  formatsToRows,
  isColorFormatKey,
  rgbaToCss,
  type ColorFormatKey,
} from "./color";
import {
  AUTO_COPY_FORMAT_KEY,
  DEFAULT_AUTO_COPY_FORMAT,
  HISTORY_KEY,
  LATEST_PICK_KEY,
  type PickedColor,
  type RuntimeMessage,
  type RuntimeResponse,
} from "./messages";

type Surface = "popup" | "sidepanel";

type PanelState = {
  latest: PickedColor | null;
  history: PickedColor[];
  autoCopyFormat: ColorFormatKey;
  status: string;
  error: string;
};

const initialState: PanelState = {
  latest: null,
  history: [],
  autoCopyFormat: DEFAULT_AUTO_COPY_FORMAT,
  status: "",
  error: "",
};

export function initPanel(surface: Surface): void {
  const app = document.querySelector<HTMLElement>("#app");

  if (!app) {
    return;
  }

  const state = { ...initialState };

  const render = () => {
    app.replaceChildren(createShell(surface, state, render));
  };

  void loadState(state).then(render);
  render();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }

    if (changes[LATEST_PICK_KEY]) {
      state.latest = sanitizePick(changes[LATEST_PICK_KEY].newValue);
    }

    if (changes[HISTORY_KEY]) {
      state.history = sanitizeHistory(changes[HISTORY_KEY].newValue);
    }

    if (changes[AUTO_COPY_FORMAT_KEY]) {
      state.autoCopyFormat = sanitizeAutoCopyFormat(changes[AUTO_COPY_FORMAT_KEY].newValue);
    }

    render();
  });
}

async function loadState(state: PanelState): Promise<void> {
  const stored = await chrome.storage.local.get([
    LATEST_PICK_KEY,
    HISTORY_KEY,
    AUTO_COPY_FORMAT_KEY,
  ]);
  state.latest = sanitizePick(stored[LATEST_PICK_KEY]);
  state.history = sanitizeHistory(stored[HISTORY_KEY]);
  state.autoCopyFormat = sanitizeAutoCopyFormat(stored[AUTO_COPY_FORMAT_KEY]);
}

function createShell(surface: Surface, state: PanelState, render: () => void): HTMLElement {
  const shell = el("section", "shell");
  const latest = state.latest;
  const formats = latest?.formats ?? (latest ? buildColorFormats(latest.rgba) : null);
  const swatchCss = latest ? rgbaToCss(latest.rgba) : "transparent";

  shell.append(
    header(surface, state, render),
    hero(latest, swatchCss),
    actions(surface, state, render),
    autoCopyControl(state, render),
    statusLine(state),
  );

  if (formats) {
    shell.append(formatList(formats));
  } else {
    shell.append(emptyState());
  }

  if (state.history.length > 1) {
    shell.append(history(state, render));
  }

  return shell;
}

function header(surface: Surface, state: PanelState, render: () => void): HTMLElement {
  const topbar = el("header", "topbar");
  const brand = el("div", "brand");
  const title = el("h1", "brand-title", "OkPick");
  const subtitle = el(
    "div",
    "brand-subtitle",
    surface === "popup" ? "Pixel color picker" : "Side panel color picker",
  );
  brand.append(title, subtitle);

  const clear = button("icon-button", "", trashIcon());
  clear.setAttribute("aria-label", "Clear history");
  clear.title = "Clear history";
  clear.addEventListener("click", () => {
    state.latest = null;
    state.history = [];
    state.status = "";
    state.error = "";
    void chrome.storage.local.remove([LATEST_PICK_KEY, HISTORY_KEY]).then(render);
    render();
  });

  topbar.append(brand, clear);
  return topbar;
}

function hero(latest: PickedColor | null, swatchCss: string): HTMLElement {
  const wrap = el("section", "hero");
  const swatch = el("div", "swatch");
  const fill = el("div", "swatch-fill");
  fill.style.backgroundColor = swatchCss;
  swatch.append(fill);

  const current = el("div", "current");
  current.append(
    el("p", "current-hex", latest?.formats?.hex ?? "#------"),
    el("div", "current-meta", latest ? formatMeta(latest) : "No color selected"),
  );

  wrap.append(swatch, current);
  return wrap;
}

function actions(surface: Surface, state: PanelState, render: () => void): HTMLElement {
  const wrap = el("div", "actions");
  const pick = button("primary-button", "Pick Pixel", targetIcon());
  pick.addEventListener("click", () => {
    state.status = "Select a pixel in the active tab.";
    state.error = "";
    render();

    void chrome.runtime
      .sendMessage({ type: "START_PICK" } satisfies RuntimeMessage)
      .then((response: RuntimeResponse | undefined) => {
        if (!response?.ok) {
          state.status = "";
          state.error = response?.error ?? "Could not start the picker.";
          render();
          return;
        }

        if (surface === "popup") {
          window.close();
        }
      });
  });

  wrap.append(pick);

  if (surface === "popup") {
    const sidepanel = button("secondary-button", "Open Sidebar", panelIcon());
    sidepanel.addEventListener("click", () => {
      state.status = "Opening side panel.";
      state.error = "";
      render();

      void openSidePanel()
        .then(() => {
          state.status = "";
          render();
        })
        .catch((error: unknown) => {
          state.status = "";
          state.error =
            error instanceof Error ? error.message : "Could not open the side panel.";
          render();
        });
    });
    wrap.append(sidepanel);
  }

  return wrap;
}

function autoCopyControl(state: PanelState, render: () => void): HTMLElement {
  const row = el("label", "setting-row");
  const label = el("span", "setting-label", "Auto copy");
  const select = el("select", "setting-select");

  for (const option of COLOR_FORMAT_OPTIONS) {
    const item = document.createElement("option");
    item.value = option.key;
    item.textContent = option.label;
    item.selected = option.key === state.autoCopyFormat;
    select.append(item);
  }

  select.addEventListener("change", () => {
    const nextFormat = sanitizeAutoCopyFormat(select.value);
    state.autoCopyFormat = nextFormat;
    state.status = `Auto copying ${formatLabel(nextFormat)}.`;
    state.error = "";
    void chrome.storage.local.set({ [AUTO_COPY_FORMAT_KEY]: nextFormat }).then(render);
    render();
  });

  row.append(label, select);
  return row;
}

function statusLine(state: PanelState): HTMLElement {
  const status = el("div", "status", state.error || state.status);
  if (state.error) {
    status.dataset.tone = "error";
  }
  return status;
}

function formatList(formats: NonNullable<PickedColor["formats"]>): HTMLElement {
  const list = el("section", "formats");

  for (const format of formatsToRows(formats)) {
    const row = el("div", "format-row");
    const label = el("div", "format-label", format.label);
    const value = el("div", "format-value", format.value);
    value.title = format.value;

    const copy = button("copy-button", "Copy");
    copy.addEventListener("click", () => {
      void navigator.clipboard.writeText(format.value);
      copy.textContent = "Done";
      window.setTimeout(() => {
        copy.textContent = "Copy";
      }, 900);
    });

    row.append(label, value, copy);
    list.append(row);
  }

  return list;
}

function emptyState(): HTMLElement {
  return el("section", "empty", "Pick a pixel to see conversions.");
}

function history(state: PanelState, render: () => void): HTMLElement {
  const section = el("section", "history");
  section.append(el("h2", "section-title", "Recent"));
  const grid = el("div", "history-grid");

  for (const pick of state.history.slice(1)) {
    const item = button("history-swatch", "");
    item.style.background = rgbaToCss(pick.rgba);
    item.title = pick.formats.hex;
    item.addEventListener("click", () => {
      state.latest = pick;
      state.status = "";
      state.error = "";
      void chrome.storage.local.set({ [LATEST_PICK_KEY]: pick });
      render();
    });
    grid.append(item);
  }

  section.append(grid);
  return section;
}

async function openSidePanel(): Promise<void> {
  if (!chrome.sidePanel?.open) {
    throw new Error("Side panel is not available in this browser.");
  }

  const currentWindow = await chrome.windows.getCurrent();

  if (!currentWindow.id) {
    throw new Error("Could not find the current browser window.");
  }

  await chrome.sidePanel.open({ windowId: currentWindow.id });
}

function sanitizePick(value: unknown): PickedColor | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const pick = value as PickedColor;
  if (!pick.rgba || !pick.formats) {
    return null;
  }

  return pick;
}

function sanitizeHistory(value: unknown): PickedColor[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is PickedColor => Boolean(sanitizePick(item)));
}

function sanitizeAutoCopyFormat(value: unknown): ColorFormatKey {
  return isColorFormatKey(value) ? value : DEFAULT_AUTO_COPY_FORMAT;
}

function formatLabel(format: ColorFormatKey): string {
  return COLOR_FORMAT_OPTIONS.find((option) => option.key === format)?.label ?? "HEX";
}

function formatMeta(pick: PickedColor): string {
  const source = pick.title || pick.url || "Current tab";
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(pick.sampledAt));

  return `${source} · ${time}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function button(className: string, text: string, icon?: SVGElement): HTMLButtonElement {
  const node = document.createElement("button");
  node.className = className;
  node.type = "button";
  if (icon) {
    node.append(icon);
  }
  if (text) {
    node.append(document.createTextNode(text));
  }
  return node;
}

function icon(path: string): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("button-icon");
  svg.innerHTML = path;
  return svg;
}

function targetIcon(): SVGElement {
  return icon(
    '<circle cx="12" cy="12" r="8"></circle><path d="M12 2v4"></path><path d="M12 18v4"></path><path d="M2 12h4"></path><path d="M18 12h4"></path><circle cx="12" cy="12" r="2"></circle>',
  );
}

function panelIcon(): SVGElement {
  return icon(
    '<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M15 4v16"></path>',
  );
}

function trashIcon(): SVGElement {
  return icon(
    '<path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5"></path><path d="M14 11v5"></path>',
  );
}
