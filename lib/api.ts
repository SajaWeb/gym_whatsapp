import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_DAYS, validSession } from "./crypto.ts";

export const COOKIE = "gym_session";
export const cookieOptions = {
  httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86400,
};
export const loggedIn = async () => validSession((await cookies()).get(COOKIE)?.value);

export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

type Handler<C> = (req: Request, ctx: C) => Promise<unknown>;
/** Exige sesión y convierte los errores en respuestas JSON. */
export function api<C>(handler: Handler<C>, opts: { open?: boolean } = {}) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (!opts.open && !(await loggedIn())) return Response.json({ error: "Inicia sesión" }, { status: 401 });
      return Response.json((await handler(req, ctx)) ?? { ok: true });
    } catch (e) {
      if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status });
      if (e instanceof z.ZodError) {
        const i = e.issues[0]!;
        return Response.json({ error: `${i.path.join(" › ")}: ${i.message}` }, { status: 400 });
      }
      console.error(e);
      return Response.json({ error: "Error interno. Revisa los registros del servidor." }, { status: 500 });
    }
  };
}
export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try { json = await req.json(); } catch { throw new UserError("JSON no válido"); }
  return schema.parse(json);
}
