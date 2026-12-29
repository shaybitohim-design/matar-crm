// Supabase Edge Function: users — מנהל פותח משתמש חדש (אימייל + סיסמה שהמנהל מקליד), עם שם ותפקיד
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    let sk: string | undefined; try { const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); sk = o.default || Object.values(o)[0] as string; } catch { sk = undefined; }
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, sk || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "not signed in" }, 401);
    const { data: prof } = await admin.from("profiles").select("role,active").eq("id", user.id).single();
    if (!prof?.active || prof.role !== "admin") return json({ error: "admin only" }, 403);
    const b = await req.json().catch(() => ({}));
    // 29/12: manager sets a new password for an existing employee
    if (b.action === "set_password") {
      const pw = String(b.password || "");
      if (!b.id || pw.length < 6) return json({ error: "סיסמה של לפחות 6 תווים" }, 400);
      const { error } = await admin.auth.admin.updateUserById(String(b.id), { password: pw });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    const email = String(b.email || "").trim().toLowerCase();
    const password = String(b.password || "");
    const full_name = String(b.full_name || "").trim();
    const role = ["surveyor", "seller", "admin"].includes(b.role) ? b.role : "surveyor";
    if (!email.includes("@") || password.length < 6 || !full_name) return json({ error: "חסר אימייל, שם או סיסמה (לפחות 6 תווים)" }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
    if (error) return json({ error: error.message }, 400);
    const { error: e2 } = await admin.from("profiles").upsert({ id: data.user.id, full_name, role, also_seller: !!b.also_seller, active: true });
    if (e2) return json({ error: e2.message }, 500);
    return json({ ok: true, id: data.user.id });
  } catch (e) { return json({ error: String(e) }, 500); }
});
