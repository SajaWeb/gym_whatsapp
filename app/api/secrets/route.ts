import OpenAI from "openai";
import { z } from "zod";
import { api, body, UserError } from "../../../lib/api.ts";
import { ServiceAccount } from "../../../lib/google.ts";
import { PROVIDERS } from "../../../lib/providers.ts";
import { aiClient, getConfig, setSecret, setSetting } from "../../../lib/store.ts";

// Las claves se guardan cifradas y nunca se devuelven al navegador.
export const PUT = api(async (req) => {
  const { key, value } = await body(req, z.object({ key: z.enum(["openai", "kimi", "google"]), value: z.string().trim().max(20_000) }));
  if (value && key !== "google") {
    const p = PROVIDERS[key];
    try { await aiClient(key, value, 15_000).models.list(); }
    catch (e) {
      if (e instanceof OpenAI.AuthenticationError) throw new UserError(`${p.name} rechazó la clave. Debe ser una clave de API creada en ${p.keysAt}`);
      throw new UserError(`No se pudo comprobar la clave con ${p.name}: ${(e as Error).message}`);
    }
    await setSecret(key, value);
    // La última clave guardada define qué IA responde.
    const cfg = await getConfig();
    if (cfg.assistant.provider !== key) {
      cfg.assistant.provider = key;
      cfg.assistant.model = p.models[0]!;
      await setSetting("config", cfg);
    }
    return;
  }
  if (value && key === "google") {
    let json: unknown;
    try { json = JSON.parse(value); } catch { throw new UserError("Pega el contenido completo del archivo JSON"); }
    const sa = ServiceAccount.safeParse(json);
    if (!sa.success) throw new UserError("Ese JSON no es de una cuenta de servicio de Google");
    await setSecret("google", JSON.stringify(sa.data));
    return;
  }
  await setSecret(key, value);
});
