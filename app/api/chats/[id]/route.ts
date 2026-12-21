import { z } from "zod";
import { api, body, UserError } from "../../../../lib/api.ts";
import { db } from "../../../../lib/db.ts";
import { getConfig, staffTookOver } from "../../../../lib/store.ts";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => z.coerce.number().int().positive().parse((await ctx.params).id);

export const GET = api(async (_req, ctx: Ctx) => {
  const id = await idOf(ctx);
  const [chat] = await db()`select id, name, phone, data, attention, ai_enabled, ai_paused_until,
    (ai_enabled and (ai_paused_until is null or ai_paused_until < now())) as ai_on from gym.chats where id = ${id}`;
  if (!chat) throw new UserError("Chat no encontrado", 404);
  const messages = await db()`select * from (select id, role, text, status, created_at from gym.messages where chat_id = ${id} order by id desc limit 100) t order by id`;
  await db()`update gym.chats set unread = 0 where id = ${id} and unread > 0`;
  return { chat, messages };
});

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), text: z.string().trim().min(1).max(4000) }),
  z.object({ action: z.literal("ai"), on: z.boolean() }),
]);
export const POST = api(async (req, ctx: Ctx) => {
  const id = await idOf(ctx);
  const a = await body(req, Action);
  const [chat] = await db()`select id from gym.chats where id = ${id}`;
  if (!chat) throw new UserError("Chat no encontrado", 404);
  if (a.action === "send") {
    await db()`insert into gym.messages (chat_id, role, text, status) values (${id}, 'staff', ${a.text}, 'pending')`;
    await staffTookOver(id, (await getConfig()).assistant.pauseMinutes);
  } else if (a.on) {
    await db()`update gym.chats set ai_enabled = true, ai_paused_until = null, attention = null where id = ${id}`;
  } else {
    await db()`update gym.chats set ai_enabled = false where id = ${id}`;
  }
});
