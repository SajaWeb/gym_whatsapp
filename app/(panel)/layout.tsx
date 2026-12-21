import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { loggedIn } from "../../lib/api.ts";
import { Nav } from "./nav.tsx";
export default async function Panel({ children }: { children: ReactNode }) {
  if (!(await loggedIn())) redirect("/login");
  return <div className="shell"><Nav /><main>{children}</main></div>;
}
