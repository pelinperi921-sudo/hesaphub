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
  // Çift yüklemeyi önlemek için önce durumu değiştir
  const { data: upd } = await sb.from("topups").update({ status: "paid", provider_ref: paymentId })
    .eq("id", top.id).eq("status", "pending").select();
  if (upd && upd.length) {
    const { data: p } = await sb.from("profiles").select("balance").eq("id", top.user_id).single();
    await sb.from("profiles").update({ balance: Number(p!.balance) + Number(top.amount) }).eq("id", top.user_id);
    await sb.from("wallet_tx").insert({ user_id: top.user_id, amount: top.amount, type: "topup", note: `Shopier ${paymentId}` });
    await sb.from("notifications").insert({ user_id: top.user_id, title: "Bakiye yüklendi", body: `${top.amount} ₺ hesabınıza eklendi`, link: "#/cuzdan" });
  }
  return back("basarili");
});
