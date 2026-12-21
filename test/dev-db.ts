// Postgres local en memoria para desarrollo: npm run dev:db
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
const server = new PGLiteSocketServer({ db: await PGlite.create(process.env.PGDATA_DIR ?? "memory://"), port: 54329, host: "127.0.0.1", maxConnections: 20 });
await server.start();
console.log("DATABASE_URL=postgres://postgres@127.0.0.1:54329/postgres");
