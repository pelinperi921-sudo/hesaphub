import { useState, useEffect } from "react";
import { sb, useQuery, useAuth, Icon, tl, date, go, toast, Badge } from "../../lib.jsx";
import { Sidebar, ListingCard } from "./Listings.jsx";
import { Avatar } from "../App.jsx";

const Page = ({ title, children, action }) => (
  <div className="layout two"><Sidebar /><main>
    <div className="row between mb"><h2 style={{ margin: 0 }}>{title}</h2>{action}</div>{children}
  </main></div>
);

export function Wallet({ query }) {
  const { user, profile, refresh } = useAuth();
  const [amt, setAmt] = useState(query.tutar || "250");
  const [busy, setBusy] = useState(false);
  const { data: tx, reload } = useQuery(() => sb.from("wallet_tx").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50), [user.id]);
  useEffect(() => {
    if (query.odeme === "basarili") { toast("Ödeme alındı, bakiyeniz yüklendi 🎉"); refresh(); reload(); }
    if (query.odeme && query.odeme !== "basarili") toast("Ödeme tamamlanamadı", "err");
    // eslint-disable-next-line
  }, [query.odeme]);
  const pay = async () => {
    setBusy(true);
    const { data, error } = await sb.functions.invoke("shopier-pay", { body: { amount: Number(amt) } });
    setBusy(false);
    if (error || data?.error) return toast(data?.error || "Ödeme başlatılamadı", "err");
    document.open(); document.write(data.html); document.close();
  };
  const TYPES = { topup: "Bakiye yükleme", purchase: "Satın alma", refund: "İade", sale: "Satış geliri", adjust: "Düzenleme", withdraw: "Çekim" };
  return (
    <Page title="Cüzdanım">
      <div className="card glow pad mb">
        <div className="row wrap">
          <span style={{ fontSize: 48 }}>👛</span>
          <div className="grow"><div className="muted">Mevcut bakiye</div><div style={{ fontSize: 34, fontWeight: 800 }}>{tl(profile?.balance)}</div></div>
        </div>
        <div className="divider" />
        <h3>Bakiye Yükle</h3>
        <div className="row wrap mb">{[100, 250, 500, 1000, 2500].map((v) => <button key={v} className={"btn sm " + (Number(amt) === v ? "" : "ghost")} onClick={() => setAmt(String(v))}>{tl(v)}</button>)}</div>
        <div className="row wrap">
          <input className="input" style={{ maxWidth: 200 }} type="number" min="10" value={amt} onChange={(e) => setAmt(e.target.value)} />
          <button className="btn" disabled={busy || !(Number(amt) >= 10)} onClick={pay}><Icon n="plus" />{busy ? "Yönlendiriliyor..." : "Kartla Öde"}</button>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>🔒 Ödeme, kart bilgileriniz sitemizde saklanmadan güvenli ödeme sayfasında alınır. Ödeme sonrası bakiyeniz otomatik yüklenir.</p>
      </div>
      <div className="card pad">
        <h3>Cüzdan Hareketleri</h3>
        {!tx?.length ? <div className="empty">Henüz hareket yok</div> :
          <div className="scroll-x"><table className="t"><thead><tr><th>Tarih</th><th>İşlem</th><th>Açıklama</th><th style={{ textAlign: "right" }}>Tutar</th></tr></thead>
            <tbody>{tx.map((t) => <tr key={t.id}><td>{date(t.created_at)}</td><td>{TYPES[t.type]}</td><td className="muted">{t.note}</td>
              <td style={{ textAlign: "right", fontWeight: 700, color: t.amount > 0 ? "var(--green)" : "var(--red)" }}>{t.amount > 0 ? "+" : ""}{tl(t.amount)}</td></tr>)}</tbody></table></div>}
      </div>
    </Page>
  );
}

export function Orders() {
  const { user } = useAuth();
  const { data } = useQuery(() => sb.from("orders").select("*, listings(images)").eq("buyer_id", user.id).order("created_at", { ascending: false }), [user.id]);
  return (
    <Page title="Siparişlerim">
      {!data ? <div className="spinner" /> : !data.length ? <div className="card empty">Henüz siparişiniz yok. <a href="#/ilanlar" style={{ color: "var(--cyan)" }}>İlanlara göz at</a></div> :
        <div className="card">{data.map((o) => (
          <a key={o.id} href={"#/siparis/" + o.id} className="row" style={{ padding: 14, borderBottom: "1px solid #10234a" }}>
            <div style={{ width: 64, height: 48, borderRadius: 8, background: `center/cover url("${o.listings?.images?.[0] || ""}") #0d1c3d`, flexShrink: 0 }} />
            <div className="grow"><b>{o.title}</b><div className="muted" style={{ fontSize: 13 }}>#{o.id} · {date(o.created_at)}</div></div>
            <div style={{ textAlign: "right" }}><div style={{ fontWeight: 800 }}>{tl(o.price)}</div><Badge s={o.status} /></div>
          </a>))}</div>}
    </Page>
  );
}

export function OrderDetail({ id }) {
  const { data: o } = useQuery(() => sb.from("orders").select("*").eq("id", id).single(), [id]);
  if (!o) return <div className="spinner" />;
  return (
    <Page title={"Sipariş #" + o.id}>
      <div className="card glow pad">
        <div className="row between wrap"><h3 style={{ margin: 0 }}>{o.title}</h3><Badge s={o.status} /></div>
        <div className="price mt">{tl(o.price)}</div>
        <div className="muted">{date(o.created_at)}</div>
        <div className="divider" />
        <h3>Teslimat Bilgileri</h3>
        {o.delivery_info ? <div className="card pad desc" style={{ fontFamily: "monospace" }}>{o.delivery_info}</div>
          : <div className="muted">⏳ Siparişiniz hazırlanıyor. Hesap bilgileri hazır olduğunda burada görünecek ve size bildirim gelecek.</div>}
        {o.delivery_info && <p className="muted" style={{ fontSize: 13 }}>⚠️ Teslim aldıktan sonra hesabın şifresini ve e-postasını hemen değiştirin.</p>}
        <div className="row wrap mt">
          <a className="btn ghost" href={"#/destek?yeni=1&siparis=" + o.id + "&konu=" + encodeURIComponent("Sipariş #" + o.id + " ile ilgili sorun")}><Icon n="support" />Sorun Bildir</a>
        </div>
      </div>
    </Page>
  );
}

export function MyListings() {
  const { user } = useAuth();
  const { data, reload } = useQuery(() => sb.from("listings").select("*, games(name,icon)").eq("seller_id", user.id).order("created_at", { ascending: false }), [user.id]);
  const del = async (l) => {
    if (!confirm("İlan silinsin mi?")) return;
    await sb.from("listings").delete().eq("id", l.id); reload();
  };
  return (
    <Page title="İlanlarım" action={<a className="btn" href="#/ilan-ekle"><Icon n="plus" />İlan Oluştur</a>}>
      {!data ? <div className="spinner" /> : !data.length ? <div className="card empty">Henüz ilanınız yok</div> :
        <div className="card">{data.map((l) => (
          <div key={l.id} className="row" style={{ padding: 14, borderBottom: "1px solid #10234a" }}>
            <div style={{ width: 64, height: 48, borderRadius: 8, background: `center/cover url("${l.images?.[0] || ""}") #0d1c3d`, flexShrink: 0 }} />
            <a className="grow" href={"#/ilan/" + l.id}><b>{l.title}</b><div className="muted" style={{ fontSize: 13 }}>{l.games?.name} · {tl(l.price)}</div></a>
            <Badge s={l.status} />
            {l.status !== "sold" && <a className="icon-btn" href={"#/ilan-ekle/" + l.id}><Icon n="edit" /></a>}
            <button className="icon-btn" onClick={() => del(l)}><Icon n="trash" /></button>
          </div>))}</div>}
    </Page>
  );
}

export const MAX_IMAGES = 5;
export function ImageUploader({ images, setImages, userId }) {
  const [busy, setBusy] = useState(false);
  const add = async (e) => {
    const files = [...e.target.files].slice(0, MAX_IMAGES - images.length);
    e.target.value = "";
    if (!files.length) return toast(`En fazla ${MAX_IMAGES} resim ekleyebilirsiniz`, "err");
    setBusy(true);
    const urls = [];
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) { toast(f.name + " 5 MB'tan büyük", "err"); continue; }
      const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${f.name.split(".").pop()}`;
      const { error } = await sb.storage.from("listing-images").upload(path, f, { contentType: f.type });
      if (error) { toast(error.message, "err"); continue; }
      urls.push(sb.storage.from("listing-images").getPublicUrl(path).data.publicUrl);
    }
    setImages([...images, ...urls].slice(0, MAX_IMAGES)); setBusy(false);
  };
  return (
    <div className="uploader">
      {images.map((u, i) => <div key={u} className="slot" style={{ backgroundImage: `url("${u}")` }}>
        <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))}>×</button></div>)}
      {images.length < MAX_IMAGES && <label className="slot">
        {busy ? "..." : <><Icon n="image" s={26} /></>}
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={add} disabled={busy} /></label>}
    </div>
  );
}

export function NewListing({ id }) {
  const { user } = useAuth();
  const { data: games } = useQuery(() => sb.from("games").select("*").eq("active", true).order("sort"));
  const [f, setF] = useState({ title: "", description: "", price: "", game_id: "", tags: "" });
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    sb.from("listings").select("*").eq("id", id).single().then(({ data }) => {
      if (data) { setF({ title: data.title, description: data.description || "", price: data.price, game_id: data.game_id || "", tags: (data.tags || []).join(", ") }); setImages(data.images || []); }
    });
  }, [id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!images.length) return toast("En az 1 resim ekleyin", "err");
    setBusy(true);
    const row = { title: f.title.trim(), description: f.description.trim(), price: Number(f.price), game_id: Number(f.game_id) || null,
      tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5), images: images.slice(0, MAX_IMAGES) };
    const { error } = id ? await sb.from("listings").update({ ...row, status: "pending", updated_at: new Date().toISOString() }).eq("id", id)
      : await sb.from("listings").insert({ ...row, seller_id: user.id, status: "pending" });
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("İlanınız gönderildi, onaydan sonra yayınlanacak."); go("/ilanlarim");
  };
  return (
    <Page title={id ? "İlanı Düzenle" : "İlan Oluştur"}>
      <form className="card glow pad" onSubmit={submit} style={{ maxWidth: 760 }}>
        <label className="f"><span>Oyun / Kategori</span>
          <select className="input" value={f.game_id} onChange={set("game_id")} required>
            <option value="">Seçin</option>{(games || []).map((g) => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}
          </select></label>
        <label className="f"><span>İlan başlığı</span><input className="input" value={f.title} onChange={set("title")} maxLength={120} required placeholder="Örn: Lv.88 Destansı Full Hesap" /></label>
        <label className="f"><span>Açıklama</span><textarea className="input" value={f.description} onChange={set("description")} maxLength={4000} placeholder="Skinler, seviye, bağlı hesaplar, teslimat şekli..." /></label>
        <div className="row wrap">
          <label className="f grow"><span>Fiyat (₺)</span><input className="input" type="number" min="1" step="0.01" value={f.price} onChange={set("price")} required /></label>
          <label className="f grow"><span>Etiketler (virgülle)</span><input className="input" value={f.tags} onChange={set("tags")} placeholder="Lv.88, Destansı, Full Hesap" /></label>
        </div>
        <label className="f"><span>Resimler ({images.length}/{MAX_IMAGES}) — en fazla 5 resim, her biri en fazla 5 MB</span></label>
        <ImageUploader images={images} setImages={setImages} userId={user.id} />
        <button className="btn block mt" disabled={busy}>{busy ? "Kaydediliyor..." : id ? "Kaydet" : "İlanı Yayınla"}</button>
      </form>
    </Page>
  );
}

export function Favorites() {
  const { user } = useAuth();
  const { data } = useQuery(() => sb.from("favorites").select("listings(id,title,price,images,tags,status,games(name,icon))").eq("user_id", user.id), [user.id]);
  return (
    <Page title="Favorilerim">
      {!data ? <div className="spinner" /> : !data.length ? <div className="card empty">Favori ilanınız yok</div> :
        <div className="grid-cards">{data.filter((x) => x.listings).map((x) => <ListingCard key={x.listings.id} l={x.listings} />)}</div>}
    </Page>
  );
}

export function Profile() {
  const { user, profile, refresh } = useAuth();
  const [f, setF] = useState({ full_name: profile?.full_name || "", username: profile?.username || "" });
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile) setF({ full_name: profile.full_name || "", username: profile.username || "" }); }, [profile]);
  const save = async (e) => {
    e.preventDefault();
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(f.username)) return toast("Geçersiz kullanıcı adı", "err");
    setBusy(true);
    const { error } = await sb.from("profiles").update(f).eq("id", user.id);
    setBusy(false);
    if (error) return toast(error.message.includes("unique") ? "Bu kullanıcı adı alınmış" : error.message, "err");
    toast("Profil kaydedildi"); refresh();
  };
  const avatar = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const path = `${user.id}/avatar-${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await sb.storage.from("listing-images").upload(path, file);
    if (error) return toast(error.message, "err");
    await sb.from("profiles").update({ avatar_url: sb.storage.from("listing-images").getPublicUrl(path).data.publicUrl }).eq("id", user.id);
    refresh();
  };
  const changePw = async () => {
    if (pw.length < 8) return toast("Şifre en az 8 karakter", "err");
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return toast(error.message, "err");
    setPw(""); toast("Şifre değiştirildi");
  };
  return (
    <Page title="Profil & Ayarlar">
      <form className="card glow pad mb" onSubmit={save} style={{ maxWidth: 640 }}>
        <div className="row mb"><Avatar p={profile} lg />
          <label className="btn ghost sm">Fotoğraf değiştir<input type="file" accept="image/*" hidden onChange={avatar} /></label></div>
        <label className="f"><span>Ad Soyad</span><input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
        <label className="f"><span>Kullanıcı adı</span><input className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
        <label className="f"><span>E-posta</span><input className="input" value={user.email} disabled /></label>
        <button className="btn" disabled={busy}>Kaydet</button>
      </form>
      <div className="card pad" style={{ maxWidth: 640 }}>
        <h3>Şifre Değiştir</h3>
        <div className="row"><input className="input" type="password" placeholder="Yeni şifre" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
          <button className="btn" onClick={changePw}>Değiştir</button></div>
      </div>
    </Page>
  );
}
