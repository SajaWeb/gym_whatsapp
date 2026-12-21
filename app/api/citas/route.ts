import { api } from "../../../lib/api.ts";
import { googleError } from "../../../lib/google.ts";
import { getConfig, getGoogle } from "../../../lib/store.ts";

export const GET = api(async () => {
  const cfg = await getConfig();
  const { calendar } = await getGoogle(cfg);
  if (!calendar) return { connected: false, items: [] };
  try {
    const items = await calendar.list(new Date(), new Date(Date.now() + (cfg.booking.maxDaysAhead + 1) * 864e5));
    return { connected: true, timezone: cfg.gym.timezone, items: items.sort((a, b) => +a.start - +b.start).map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, chat: e.chat ?? null })) };
  } catch (e) { return { connected: true, error: googleError(e), items: [] }; }
});
