import { api } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { TEST_JID } from "../../../lib/store.ts";

export const GET = api(async () => db()`
  select c.id, c.name, c.phone, c.unread, c.attention, c.updated_at,
    (c.ai_enabled and (c.ai_paused_until is null or c.ai_paused_until < now())) as ai_on, l.text as last
  from gym.chats c left join lateral (select left(text, 120) as text from gym.messages where chat_id = c.id order by id desc limit 1) l on true
  where c.jid <> ${TEST_JID} order by (c.attention is not null) desc, c.updated_at desc limit 200`);
