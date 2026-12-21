import { cookies } from "next/headers";
import { api, COOKIE } from "../../../lib/api.ts";
export const POST = api(async () => { (await cookies()).delete(COOKIE); });
