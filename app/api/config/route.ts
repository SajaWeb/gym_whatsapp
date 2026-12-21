import { api, body } from "../../../lib/api.ts";
import { Config, spreadsheetIdFrom } from "../../../lib/config.ts";
import { getConfig, setSetting } from "../../../lib/store.ts";

export const GET = api(async () => getConfig());
export const PUT = api(async (req) => {
  const cfg = await body(req, Config);
  cfg.google.spreadsheetId = spreadsheetIdFrom(cfg.google.spreadsheetId);
  cfg.google.calendarId = cfg.google.calendarId.trim();
  await setSetting("config", cfg);
  return cfg;
});
