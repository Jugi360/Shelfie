// Shelfie "notify" Edge Function — sends phone notifications.
// Paste this into Supabase → Edge Functions → Deploy a new function → Via Editor, name it: notify
// It needs 3 secrets (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// All the "who may notify whom" rules live in the database (push_targets), so this file stays tiny.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function publishableKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    if (keys.default) return keys.default;
  } catch (_) { /* fall back */ }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "not signed in" }, 401);

  let type = "";
  try { type = String((await req.json()).type ?? ""); } catch (_) { return json({ error: "bad body" }, 400); }
  if (!["opened", "love", "test"].includes(type)) return json({ error: "unknown type" }, 400);

  // Acts as the signed-in person, so the database rules decide what's allowed.
  const db = createClient(Deno.env.get("SUPABASE_URL")!, publishableKey(), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: targets, error } = await db.rpc("push_targets", { p_type: type });
  if (error) return json({ error: error.message }, 400);
  if (!targets || !targets.length) return json({ sent: 0 });

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") ?? "mailto:shelfie@example.com",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  let sent = 0;
  for (const t of targets) {
    const payload = JSON.stringify({ title: t.title, body: t.body, url: t.url, tag: "shelfie-" + type });
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, { TTL: 60 * 60 * 6, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.rpc("push_gone", { p_endpoint: t.endpoint }); // phone unsubscribed
    }
  }
  return json({ sent });
});
