// Shopier ödeme sonucu buraya gelir. İmza doğrulanırsa bakiye otomatik yüklenir
// ve kullanıcı sitedeki cüzdan sayfasına geri gönderilir.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function hmacB64(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

Deno.serve(async (req) => {
  const site = Deno.env.get("SITE_URL") || "/";
  const back = (s: string) => Response.redirect(`${site}/#/cuzdan?odeme=${s}`, 303);
  if (req.method !== "POST") return back("hata");

  const form = await req.formData();
  const orderId = String(form.get("platform_order_id") || "");
  const status = String(form.get("status") || "").toLowerCase();
  const randomNr = String(form.get("random_nr") || "");
  const signature = String(form.get("signature") || "");
  const paymentId = String(form.get("payment_id") || "");

  const expected = await hmacB64(Deno.env.get("SHOPIER_API_SECRET")!, randomNr + orderId);
  if (!signature || signature !== expected) return back("gecersiz");

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: top } = await sb.from("topups").select("*").eq("id", orderId).single();
  if (!top) return back("hata");
  if (top.status === "paid") return back("basarili");

  if (status !== "success") {
    await sb.from("topups").update({ status: "failed", provider_ref: paymentId }).eq("id", top.id);
    return back("basarisiz");
  }
  // Tek seferlik, atomik bakiye yükleme (aynı ödeme iki kez gelirse ikinci sefer hiçbir şey yapmaz)
  const { error } = await sb.rpc("credit_topup", { p_id: top.id, p_ref: paymentId });
  if (error) return back("hata");
  return back("basarili");
});
