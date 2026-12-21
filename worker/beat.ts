import { db } from "../lib/db.ts";

/** Marca de vida y candado (dos servicios a la vez dañarían la sesión). Devuelve la orden pendiente del panel, o null si otro tiene el control. */
export async function beat(owner: string) {
  const [row] = await db()<{ command: string | null }[]>`
    with prev as (select id, command from gym.worker where id = 1 for update)
    update gym.worker w set owner = ${owner}, beat = now(), command = null from prev
    where w.id = prev.id and (w.owner = ${owner} or w.owner is null or w.beat is null or w.beat < now() - interval '45 seconds')
    returning prev.command as command`;
  return row ?? null;
}
