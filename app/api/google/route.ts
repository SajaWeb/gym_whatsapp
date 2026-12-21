import { api } from "../../../lib/api.ts";
import { googleError } from "../../../lib/google.ts";
import { getConfig, getGoogle } from "../../../lib/store.ts";

/** Comprueba el acceso real a la hoja y al calendario. */
export const GET = api(async () => {
  const { sheets, calendar } = await getGoogle(await getConfig());
  const attempt = async <T>(p: Promise<T> | undefined) =>
    p ? p.then((value) => ({ ok: true as const, value }), (e) => ({ ok: false as const, error: googleError(e) })) : null;
  const [s, c] = await Promise.all([
    attempt(sheets?.tabs().then((tabs) => Promise.all(tabs.map(async (tab) => ({ tab, columns: (await sheets.rows(tab))[0] ?? [] }))))),
    attempt(calendar?.list(new Date(), new Date(Date.now() + 864e5)).then(() => true)),
  ]);
  return { sheets: s, calendar: c };
});
