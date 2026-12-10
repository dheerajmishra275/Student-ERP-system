"use server";

import { redirect } from "next/navigation";
import { clearAdminSessionCookie } from "./auth";

export async function logoutAction(): Promise<void> {
  await clearAdminSessionCookie();
  redirect("/login");
}
