// @ts-nocheck
// Sends Dropin emails from dl_mail_out through Resend. The database decides who gets what. The key is the secret RESEND_API_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";
import { make } from "./mail.js";

const FROM = "Dropin <hello@dropin-app.com>", HELP = "dropin.app.gh@gmail.com";
const wait = (ms) => new Promise((k) => setTimeout(k, ms));
Deno.serve(async (req) => {
  const key = req.headers.get("x-notify-key") || "";
  const sb = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const ok = key ? await sb.rpc("check_notify_key", { k: key }) : { data: false };
  if (ok.data !== true) return new Response("not allowed", { status: 401 });
  const api = (Deno.env.get("RESEND_API_KEY") || "").trim();
  if (!api) return new Response(JSON.stringify({ error: "RESEND_API_KEY is not set" }), { status: 503 });
  const { data: rows, error } = await sb.rpc("dl_mail_take");
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const res = [];
  for (const r of rows || []) {
    let why = "";
    for (let i = 0; i < 3; i++) {
      try {
        const m = make(r.kind, r.data);
        const a = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + api, "Content-Type": "application/json", "Idempotency-Key": "dropin-" + r.id }, body: JSON.stringify({ from: FROM, to: [r.to], reply_to: HELP, subject: m.subject, html: m.html, text: m.text }) });
        const t = await a.text();
        if (a.ok) { why = ""; break; }
        why = a.status + " " + t.slice(0, 200);
        if (a.status < 500 && a.status !== 429) break;
      } catch (e) {
        why = String(e.message || e).slice(0, 200);
      }
      await wait(800 * (i + 1));
    }
    res.push({ id: r.id, why });
    await wait(150);
  }
  if (res.length) await sb.rpc("dl_mail_done", { r: res });
  return new Response(JSON.stringify({ sent: res.filter((x) => !x.why).length, bad: res.filter((x) => x.why).map((x) => x.why) }), { status: 200 });
});
