// Saves one package photo. The photo name must first be reserved by a valid rider link (dl_rider_photo),
// can be used once within 30 minutes, and a saved photo is never replaced.
import { createClient } from "jsr:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const say = (status: number, message: string) => new Response(JSON.stringify({ message }), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return say(405, "Not allowed");
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return say(400, "Bad photo name");
  if (Number(req.headers.get("content-length") ?? 0) > 800000) return say(413, "Photo too large");
  const name = id + ".jpg";
  const slot = await db.rpc("dl_photo_slot", { n: name });
  if (slot.error) return say(500, "Could not check the photo");
  if (slot.data !== true) return say(403, "Photo not expected");
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length > 800000) return say(413, "Photo too large");
  if (body.length < 500 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return say(400, "Not a JPEG photo");
  const up = await db.storage.from("delivery-proof").upload(name, body, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" });
  if (up.error) return /exist|duplicate/i.test(up.error.message) ? say(409, "already exists") : say(500, "Could not save the photo");
  return say(200, "saved");
});
