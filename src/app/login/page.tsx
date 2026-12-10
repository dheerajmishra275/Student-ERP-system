import { redirect } from "next/navigation";
import {
  getAdminSession,
  setAdminSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import { sbSelect } from "@/lib/supabase";
import LoginForm, { LoginState } from "./LoginForm";

export const dynamic = "force-dynamic";

interface AdminRow {
  id: number;
  username: string;
  password_hash: string;
}

export default async function LoginPage() {
  const session = await getAdminSession();
  if (session) {
    redirect("/dashboard");
  }

  const schemaReady = await ensureSeeded();

  async function loginAction(
    _prevState: LoginState,
    formData: FormData
  ): Promise<LoginState> {
    "use server";
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");

    if (!username || !password) {
      return {
        error: "Please enter both username and password.",
        username,
      };
    }

    const ready = await ensureSeeded();
    if (!ready) {
      return {
        error: "Supabase tables are not created yet.",
        username,
      };
    }

    const admins = await sbSelect<AdminRow>("admins", {
      select: "id,username,password_hash",
      filters: [["username", `eq.${username}`]],
      limit: 1,
    });

    const admin = admins[0];
    if (!admin || !verifyPassword(password, admin.password_hash)) {
      return {
        error: "Invalid username or password. Please try again.",
        username,
      };
    }

    await setAdminSessionCookie(admin.id, admin.username);
    redirect("/dashboard");
  }

  return <LoginForm loginAction={loginAction} schemaReady={schemaReady} />;
}
