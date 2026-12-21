import postgres from "postgres";

const g = globalThis as { __sql?: postgres.Sql };
/** Conexión perezosa: `next build` no necesita base de datos. */
export function db(): postgres.Sql {
  if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
  // Sin esta revisión, el error de conexión mostraría parte de la contraseña.
  if (!URL.canParse(process.env.DATABASE_URL)) throw new Error("DATABASE_URL no es válida: la contraseña tiene símbolos sin codificar. Ejecuta: npm run clave-db");
  // prepare:false porque el pooler de Supabase (modo transacción) no admite sentencias preparadas.
  // max_pipeline:1 porque ese mismo pooler se queda colgado si llegan varias consultas encadenadas por una conexión.
  return (g.__sql ??= postgres(process.env.DATABASE_URL, { prepare: false, max_pipeline: 1, max: 3, idle_timeout: 30, connect_timeout: 15, onnotice: () => {} }));
}

// Esquema propio, fuera de "public", para que la API REST de Supabase no lo exponga.
export async function migrate() {
  await db().unsafe(`
    create schema if not exists gym;
    create table if not exists gym.settings (key text primary key, value jsonb not null);
    create table if not exists gym.secrets (key text primary key, value text not null);
    create table if not exists gym.chats (
      id integer generated always as identity primary key,
      jid text unique not null,
      alt_jid text,
      phone text not null default '',
      name text not null default '',
      ai_enabled boolean not null default true,
      ai_paused_until timestamptz,
      attention text,
      unread integer not null default 0,
      answered_id integer not null default 0,
      data jsonb not null default '{}',
      updated_at timestamptz not null default now()
    );
    create index if not exists chats_updated on gym.chats (updated_at desc);
    create table if not exists gym.messages (
      id integer generated always as identity primary key,
      chat_id integer not null references gym.chats(id) on delete cascade,
      wa_id text unique,
      role text not null check (role in ('customer','ai','staff')),
      text text not null,
      status text not null check (status in ('received','pending','sending','sent','failed')),
      created_at timestamptz not null default now()
    );
    create index if not exists messages_chat on gym.messages (chat_id, id desc);
    create index if not exists messages_outbox on gym.messages (id) where status in ('pending','sending');
    create index if not exists messages_recent on gym.messages (created_at) where role = 'customer';
    create table if not exists gym.worker (
      id integer primary key check (id = 1),
      owner text, beat timestamptz,
      status text not null default 'disconnected', qr text, me text, detail text, command text
    );
    insert into gym.worker (id) values (1) on conflict do nothing;
    create table if not exists gym.login_failures (ip text not null, at timestamptz not null default now());
  `);
}
