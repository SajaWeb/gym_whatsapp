import OpenAI from "openai";
import { z } from "zod";
import { api, body, UserError } from "../../../lib/api.ts";
import { ServiceAccount } from "../../../lib/google.ts";
import { setSecret } from "../../../lib/store.ts";

// Las claves se guardan cifradas y nunca se devuelven al navegador.
export const PUT = api(async (req) => {
  const { key, value } = await body(req, z.object({ key: z.enum(["openai", "google"]), value: z.string().trim().max(20_000) }));
  if (value && key === "openai") {
    try { await new OpenAI({ apiKey: value, timeout: 15_000, maxRetries: 1 }).models.list(); }
    catch (e) {
      if (e instanceof OpenAI.AuthenticationError) throw new UserError("OpenAI rechazó la clave");
      throw new UserError(`No se pudo comprobar la clave con OpenAI: ${(e as Error).message}`);
    }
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
