// Dev-only mock data (enabled by VITE_MOCK=1, see .env.development and config.mock).
// Lets the signed-in screens render with realistic content without a real sign-in, API or CORS.
// NEVER on in the production build (mode=production does not load .env.development).

import type {
  AlertStatus,
  CreateItemBody,
  CreateReportBody,
  CreatedItem,
  CreatedReport,
  ItemDetail,
  ItemList,
  ItemSummary,
  ListItemsParams,
  ListReportsParams,
  Match,
  NewItem,
  PhotoLink,
  Report,
  ReportDetail,
  ReportList,
} from "./api";
import type { Category, Color } from "./vocab";

const delay = (ms = 220) => new Promise<void>((r) => setTimeout(r, ms));

const HEX: Record<Color, string> = {
  black: "#2b2b2b", white: "#e7e7e4", gray: "#9aa0a6", red: "#c0392b", orange: "#d98032",
  yellow: "#e0b321", green: "#2e9e63", blue: "#2e6fb0", purple: "#8e55b8", pink: "#d96a97",
  brown: "#8a5a34", multicolor: "#51607d",
};

function photo(title: string, color: Color): PhotoLink {
  const bg = HEX[color] ?? "#51607d";
  const fg = color === "white" || color === "yellow" ? "rgba(0,0,0,0.62)" : "rgba(255,255,255,0.9)";
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='240'>` +
    `<rect width='320' height='240' fill='${bg}'/>` +
    `<text x='160' y='126' font-family='system-ui,sans-serif' font-size='17' fill='${fg}' text-anchor='middle'>${title}</text>` +
    `</svg>`;
  return { url: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, expiresAt: "2030-01-01T00:00:00.000Z" };
}

let counter = 0;
const newId = () => `mock-${(++counter).toString().padStart(4, "0")}-aaaa-bbbb-cccccccccccc`;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

function makeItem(
  title: string,
  category: Category,
  colors: Color[],
  foundLocation: string,
  opts: { mine?: boolean; noPhoto?: boolean; days?: number } = {},
): ItemSummary {
  const when = daysAgo(opts.days ?? 1);
  return {
    itemId: newId(),
    title,
    category,
    colors,
    foundLocation,
    foundAt: when,
    createdAt: when,
    status: "LISTED",
    tagStatus: "TAGGED",
    isMine: !!opts.mine,
    photo: opts.noPhoto ? undefined : photo(title, colors[0]),
  };
}

const items: ItemSummary[] = [
  makeItem("Black Hydro Flask, dented", "water-bottle", ["black", "green"], "Roy O. West Library, 2F", { days: 1 }),
  makeItem("iPhone 14, blue case", "phone", ["blue"], "Julian Science Center", { days: 1, mine: true }),
  makeItem("AirPods Pro case", "headphones", ["white"], "Hoover Dining Hall", { days: 2 }),
  makeItem("Navy JanSport backpack", "bag", ["blue", "black"], "Lilly Center gym", { days: 2 }),
  makeItem("Car keys on a red lanyard", "keys", ["red", "black"], "East College lawn", { days: 3 }),
  makeItem("Silver MacBook Air", "laptop-tablet", ["gray"], "Prindle Institute", { days: 3, mine: true }),
  makeItem("Brown leather wallet", "wallet-id", ["brown"], "Memorial Student Union", { days: 4, noPhoto: true }),
  makeItem("Tortoiseshell glasses", "glasses", ["brown"], "Asbury Hall", { days: 5 }),
];

const reports: Report[] = [
  {
    reportId: newId(),
    category: "water-bottle",
    colors: ["black"],
    description: "Black 32oz Hydro Flask with a dent near the base and a faded sticker.",
    lostLocation: "The library",
    lostAt: daysAgo(2),
    status: "OPEN",
    createdAt: daysAgo(2),
  },
  {
    reportId: newId(),
    category: "keys",
    colors: ["red", "black"],
    description: "House and car keys on a red lanyard.",
    status: "OPEN",
    createdAt: daysAgo(1),
  },
  {
    reportId: newId(),
    category: "glasses",
    colors: ["brown"],
    description: "Tortoiseshell prescription glasses in a black case.",
    status: "CLOSED",
    createdAt: daysAgo(6),
    closedAt: daysAgo(5),
  },
];

function detailOf(it: ItemSummary): ItemDetail {
  return {
    ...it,
    description: "Left on a table by the window; looks well used. Handed in at the front desk.",
    clipTags: {
      categories: [{ value: it.category, score: 84 }],
      colors: [{ value: it.colors[0], score: 71 }],
    },
  };
}

const find = <T extends { itemId?: string; reportId?: string }>(list: T[], key: "itemId" | "reportId", v: string) =>
  list.find((x) => x[key] === v) ?? list[0];

export const mockApi = {
  listItems: async (params: ListItemsParams = {}): Promise<ItemList> => {
    await delay();
    const list = params.category ? items.filter((i) => i.category === params.category) : items;
    return { items: list };
  },
  createItem: async (body: CreateItemBody): Promise<CreatedItem> => {
    await delay();
    // Echo the submitted item (not a canned fallback) and add it to the in-memory list, so Browse,
    // getItem and the confirmation screen all reflect what was just posted during a dev session.
    const nowIso = new Date().toISOString();
    const summary: ItemSummary = {
      itemId: newId(),
      title: body.title,
      category: body.category,
      colors: body.colors,
      foundLocation: body.foundLocation,
      foundAt: body.foundAt,
      createdAt: nowIso,
      status: "LISTED",
      tagStatus: "PENDING",
      isMine: true,
      photo: photo(body.title, body.colors[0]),
    };
    items.unshift(summary);
    const { photo: _photo, ...rest } = summary;
    const item: NewItem = body.description ? { ...rest, description: body.description } : rest;
    return {
      itemId: summary.itemId,
      item,
      upload: { url: "https://mock.invalid/upload", fields: {}, expiresAt: "2030-01-01T00:00:00.000Z" },
    };
  },
  getItem: async (itemId: string): Promise<ItemDetail> => {
    await delay();
    return detailOf(find(items, "itemId", itemId));
  },
  markItemReturned: async (itemId: string): Promise<ItemDetail> => {
    await delay();
    return { ...detailOf(find(items, "itemId", itemId)), status: "RETURNED", returnedAt: new Date().toISOString() };
  },
  listReports: async (_params: ListReportsParams = {}): Promise<ReportList> => {
    await delay();
    return { reports };
  },
  createReport: async (body: CreateReportBody): Promise<CreatedReport> => {
    await delay();
    // Echo the submitted report (not a canned one) and add it to the list, so My reports, getReport
    // and the "Report filed" links all reflect what was just filed during a dev session.
    const report: Report = {
      reportId: newId(),
      category: body.category,
      colors: body.colors,
      description: body.description,
      status: "OPEN",
      createdAt: new Date().toISOString(),
      ...(body.lostLocation ? { lostLocation: body.lostLocation } : {}),
      ...(body.lostAt ? { lostAt: body.lostAt } : {}),
    };
    reports.unshift(report);
    return { report, alerts: "started" };
  },
  getReport: async (reportId: string): Promise<ReportDetail> => {
    await delay();
    const report = find(reports, "reportId", reportId);
    const matches: Match[] =
      report.category === "water-bottle"
        ? [{ item: items[0], score: 91, why: ["Same category: Water bottle or mug", "Shared color: black"], createdAt: daysAgo(1) }]
        : [];
    return { report, matches };
  },
  closeReport: async (reportId: string): Promise<Report> => {
    await delay();
    return { ...find(reports, "reportId", reportId), status: "CLOSED", closedAt: new Date().toISOString() };
  },
  getMyAlerts: async (): Promise<AlertStatus> => {
    await delay();
    return { state: "NONE" };
  },
  subscribeMyAlerts: async (): Promise<AlertStatus> => {
    await delay();
    return { state: "UNCONFIRMED" };
  },
};
