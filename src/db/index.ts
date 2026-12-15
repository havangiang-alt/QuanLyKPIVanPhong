import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../lib/env";
import * as schema from "./schema";

type Db = NodePgDatabase<typeof schema>;
const g = globalThis as unknown as { __kpiPool?: Pool; __kpiDb?: Db };

export function getPool(): Pool {
  return (g.__kpiPool ??= new Pool({ connectionString: env.databaseUrl, max: env.poolMax, idleTimeoutMillis: 30_000 }));
}

export function getDb(): Db {
  return (g.__kpiDb ??= drizzle(getPool(), { schema, casing: "snake_case" }));
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Chấp nhận cả kết nối thường lẫn giao dịch. */
export type Conn = Db | Tx;

export async function closeDb() {
  await g.__kpiPool?.end();
  g.__kpiPool = undefined;
  g.__kpiDb = undefined;
}
