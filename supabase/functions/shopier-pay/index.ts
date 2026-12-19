// Bakiye yükleme: Shopier ödeme formunu oluşturur ve kullanıcıyı Shopier'e yönlendirir.
// Gerekli gizli değişkenler: SHOPIER_API_KEY, SHOPIER_API_SECRET, SITE_URL
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey" };

async function hmacB64(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return new Response(JSON.stringify({ error: "Giriş yapın" }), { status: 401, headers: cors });

  const { amount } = await req.json();
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt >= 10 && amt <= 50000)) return new Response(JSON.stringify({ error: "Tutar 10 - 50.000 ₺ olmalı" }), { status: 400, headers: cors });

  const { data: prof } = await sb.from("profiles").select("full_name, username").eq("id", user.id).single();
  const { data: top } = await sb.from("topups").insert({ user_id: user.id, amount: amt, method: "card" }).select().single();
  if (!Deno.env.get("SHOPIER_API_KEY") || !Deno.env.get("SHOPIER_API_SECRET")) return new Response(JSON.stringify({ error: "Kartla ödeme henüz aktif değil" }), { status: 503, headers: cors });

  const apiKey = Deno.env.get("SHOPIER_API_KEY")!, secret = Deno.env.get("SHOPIER_API_SECRET")!;
  const random_nr = String(Math.floor(100000 + Math.random() * 900000));
  const total = amt.toFixed(2);
  const currency = "0"; // 0 = TL
  const signature = await hmacB64(secret, random_nr + top.id + total + currency);
  const [name, ...rest] = (prof?.full_name || prof?.username || "Musteri").split(" ");

  const fields: Record<string, string> = {
    API_key: apiKey, website_index: "1", platform_order_id: String(top.id),
    product_name: `HesapHub Bakiye ${total} TL`, product_type: "1",
    buyer_name: name, buyer_surname: rest.join(" ") || "-", buyer_email: user.email!, buyer_phone: "05000000000",
    buyer_account_age: "0", buyer_id_nr: "0",
    billing_address: "Türkiye", billing_city: "Istanbul", billing_country: "TR", billing_postcode: "34000",
    shipping_address: "Türkiye", shipping_city: "Istanbul", shipping_country: "TR", shipping_postcode: "34000",
    total_order_value: total, currency, platform: "0", is_in_frame: "0", current_language: "0",
    modul_version: "1.0.4", random_nr, signature,
    callback_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/shopier-callback`,
  };
  const inputs = Object.entries(fields).map(([k, v]) =>
    `<input type="hidden" name="${k}" value="${String(v).replace(/"/g, "&quot;")}">`).join("");
  const html = `<!doctype html><meta charset="utf-8"><body style="background:#050b1a;color:#fff;font-family:sans-serif;text-align:center;padding-top:20vh">
    <p>Güvenli ödeme sayfasına yönlendiriliyorsunuz…</p>
    <form id="f" method="post" action="https://www.shopier.com/ShowProduct/api_pay4.php">${inputs}</form>
    <script>document.getElementById('f').submit()</script>`;
  return new Response(JSON.stringify({ html, topup_id: top.id }), { headers: { ...cors, "Content-Type": "application/json" } });
});
