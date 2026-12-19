import { useState, useEffect } from "react";
import { sb, useRoute, useAuth, useQuery, useNotifications, Toaster, Icon, tl, date, toast, Badge, CATEGORIES, useInstallPrompt, askNotificationPermission } from "../lib.jsx";
import { Chat } from "../site/pages/Support.jsx";
import Importer from "./Importer.jsx";

export default function Admin() {
  const { session, user, profile } = useAuth();
  const route = useRoute();
  const notif = useNotifications(profile?.role === "admin" ? user : null, true);
  const [open, setOpen] = useState(false);
  const install = useInstallPrompt();
  const counts = useCounts(profile?.role === "admin", notif.items.length);
  useEffect(() => { askNotificationPermission(); }, []);

  if (session === undefined || (user && !profile)) return <div className="spinner" />;
  if (!user) return <AdminLogin />;
  if (profile.role !== "admin") return (
    <div className="center-page"><div className="card pad"><h2>Yetkiniz yok</h2><p className="muted">Bu hesap admin değil.</p>
      <button className="btn" onClick={() => sb.auth.signOut()}>Çıkış</button></div><Toaster /></div>);

  const p0 = route.parts[0] || "ozet";
  const menu = [
    ["ozet", "home", "Özet"], ["ice-aktar", "download", "İlan İçe Aktar"], ["siparisler", "cart", "Siparişler", counts.orders], ["ilanlar", "grid", "İlanlar", counts.pending], ["teslimat", "bolt", "Otomatik Teslimat"],
    ["destek", "support", "Destek", counts.tickets], ["kullanicilar", "user", "Kullanıcılar"], ["yuklemeler", "wallet", "Bakiye Yüklemeleri"],
    ["oyunlar", "star", "Oyunlar / Kategoriler"], ["botlar", "bot", "Botlar (Siteler)"], ["bildirimler", "bell", "Bildirimler", notif.unread],
  ];
  const pages = { ozet: <Dashboard />, "ice-aktar": <Importer query={route.query} />, siparisler: <OrdersA />, ilanlar: <ListingsA />, teslimat: <AutoDeliveryA />, destek: route.parts[1] ? <TicketA id={route.parts[1]} /> : <TicketsA />,
    kullanicilar: <UsersA />, yuklemeler: <TopupsA />, oyunlar: <GamesA />, botlar: <SourcesA />, bildirimler: <NotifA notif={notif} /> };
  return (
    <div className="adm">
      {open && <div className="drawer-bg" onClick={() => setOpen(false)} />}
      <aside className={"adm-side" + (open ? " open" : "")} onClick={(e) => e.target.closest("a") && setOpen(false)}>
        <img src="/img/logo.png" alt="" style={{ height: 44, margin: "0 6px 4px" }} />
        <div className="badge bad" style={{ margin: "0 8px 14px" }}>ADMIN PANELİ</div>
        {menu.map(([k, i, t, c]) => <a key={k} href={"#/" + k} className={p0 === k ? "on" : ""}><Icon n={i} />{t}{c > 0 && <span className="cnt">{c}</span>}</a>)}
        <div className="divider" />
        {install && <a href="#" onClick={(e) => { e.preventDefault(); install(); }}><Icon n="download" />Uygulamayı Yükle</a>}
        <a href="/" target="_blank"><Icon n="store" />Siteyi Aç</a>
        <a href="#" onClick={(e) => { e.preventDefault(); sb.auth.signOut(); }} style={{ color: "var(--red)" }}><Icon n="logout" />Çıkış</a>
      </aside>
      <div style={{ minWidth: 0 }}>
        <div className="adm-top"><button className="icon-btn" onClick={() => setOpen(true)}><Icon n="menu" s={26} /></button>
          <img src="/img/logo.png" alt="" style={{ height: 36 }} /><div className="grow" />
          <a className="icon-btn" href="#/bildirimler"><Icon n="bell" s={24} />{notif.unread > 0 && <span className="dot">{notif.unread}</span>}</a></div>
        <main className="adm-main">{pages[p0] || <div className="empty">Bulunamadı</div>}</main>
      </div>
      <Toaster />
    </div>
  );
}

function useCounts(isAdmin, tick) {
  const [c, setC] = useState({});
  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([
      sb.from("orders").select("id", { count: "exact", head: true }).eq("status", "paid"),
      sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    ]).then(([o, l, t]) => setC({ orders: o.count, pending: l.count, tickets: t.count }));
  }, [isAdmin, tick]);
  return c;
}

function AdminLogin() {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) toast("Giriş başarısız", "err");
  };
  return (
    <div className="center-page"><form className="card glow auth" onSubmit={submit}>
      <div style={{ textAlign: "center" }}><img src="/img/logo.png" alt="" style={{ height: 56 }} /><h2>Admin Girişi</h2></div>
      <label className="f"><span>E-posta</span><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
      <label className="f"><span>Şifre</span><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></label>
      <button className="btn block">Giriş</button>
      <button type="button" className="btn ghost block mt" onClick={() => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/admin/" } })}>Google ile giriş</button>
    </form><Toaster /></div>
  );
}

const H = ({ t, children }) => <div className="row between wrap mb"><h2 style={{ margin: 0 }}>{t}</h2><div className="row wrap">{children}</div></div>;
const Modal = ({ title, close, children }) => (
  <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && close()}>
    <div className="card glow pad modal"><div className="row between mb"><h3 style={{ margin: 0 }}>{title}</h3><button className="icon-btn" onClick={close}><Icon n="x" /></button></div>{children}</div>
  </div>
);

/* ---------------- ÖZET ---------------- */
function Dashboard() {
  const { data } = useQuery(async () => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const [l, u, o, ot, tp, s] = await Promise.all([
      sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "active"),
      sb.from("profiles").select("id", { count: "exact", head: true }),
      sb.from("orders").select("price,status,created_at").gte("created_at", new Date(Date.now() - 30 * 864e5).toISOString()),
      sb.from("orders").select("id", { count: "exact", head: true }).eq("status", "paid"),
      sb.from("topups").select("amount").eq("status", "paid").gte("created_at", today.toISOString()),
      sb.from("sources").select("name,last_run,last_status,last_count,active"),
    ]);
    const orders = o.data || [];
    return { data: {
      listings: l.count, users: u.count, waiting: ot.count,
      sales30: orders.filter((x) => x.status !== "refunded").reduce((a, x) => a + Number(x.price), 0),
      salesToday: orders.filter((x) => new Date(x.created_at) >= today && x.status !== "refunded").reduce((a, x) => a + Number(x.price), 0),
      topToday: (tp.data || []).reduce((a, x) => a + Number(x.amount), 0), sources: s.data || [],
    } };
  });
  if (!data) return <div className="spinner" />;
  return (
    <>
      <H t="Özet" />
      <div className="stats">
        {[["Bugünkü satış", tl(data.salesToday)], ["Son 30 gün satış", tl(data.sales30)], ["Bugün yüklenen bakiye", tl(data.topToday)],
          ["Teslim bekleyen sipariş", data.waiting], ["Aktif ilan", data.listings], ["Kullanıcı", data.users]]
          .map(([k, v]) => <div key={k} className="card stat"><div className="muted">{k}</div><div className="v">{v}</div></div>)}
      </div>
      <div className="card pad"><h3>Bot durumu</h3>
        <table className="t"><thead><tr><th>Site</th><th>Son çalışma</th><th>İlan</th><th>Durum</th></tr></thead>
          <tbody>{data.sources.map((s) => <tr key={s.name}><td>{s.name} {!s.active && <span className="badge">Kapalı</span>}</td>
            <td>{s.last_run ? date(s.last_run) : "—"}</td><td>{s.last_count ?? "—"}</td>
            <td><span className={"badge " + (s.last_status === "ok" ? "ok" : s.last_status ? "bad" : "")}>{s.last_status || "Henüz çalışmadı"}</span></td></tr>)}</tbody></table>
      </div>
    </>
  );
}

/* ---------------- OTOMATİK TESLİMAT MERKEZİ ---------------- */
function AutoDeliveryA() {
  const [tab, setTab] = useState("teslimat");
  const [stockOf, setStockOf] = useState(null);
  const [stock, setStock] = useState(null);
  const { data: st, reload: rs } = useQuery(() => sb.rpc("auto_delivery_stats"));
  const { data: dels, reload: rd } = useQuery(() => sb.from("deliveries").select("*, orders(title,price,buyer_id,status,profiles!orders_buyer_id_fkey(username))").order("id", { ascending: false }).limit(100));
  const { data: lst } = useQuery(() => sb.from("listings").select("id,title,status,stock_count,auto_paused").eq("delivery_type", "auto").order("id", { ascending: false }));
  const { data: logs } = useQuery(() => sb.from("delivery_logs").select("*").order("id", { ascending: false }).limit(150));
  const openStock = async (l) => { setStockOf(l); setStock(null); const { data, error } = await sb.rpc("list_stock", { p_listing: l.id }); if (error) toast(error.message, "err"); else setStock(data); };
  const resolve = async (d, ok) => {
    if (ok) { await sb.from("orders").update({ status: "delivered" }).eq("id", d.order_id); await sb.from("deliveries").update({ status: "viewed", error: null }).eq("id", d.id); }
    else { const { error } = await sb.rpc("admin_refund_order", { p_order: d.order_id }); if (error) return toast(error.message, "err"); await sb.from("deliveries").update({ status: "failed" }).eq("id", d.id); }
    toast("Güncellendi"); rd(); rs();
  };
  const DS = { ready: ["Hazır", ""], viewed: ["Görüntülendi", ""], confirmed: ["Onaylandı", "ok"], failed: ["Başarısız", "bad"], review: ["İncelemede", "bad"] };
  return (
    <>
      <H t="⚡ Otomatik Teslimat Merkezi" />
      <div className="stats">
        {[["Otomatik ilan", st?.auto_listings], ["Hazır stok", st?.stock_ready], ["Tamamlanan", st?.completed], ["Başarısız / İnceleme", st?.failed], ["Onay bekleyen", st?.waiting]]
          .map(([k, v]) => <div key={k} className="card stat"><div className="muted">{k}</div><div className="v">{v ?? "—"}</div></div>)}
      </div>
      <div className="tabs">{[["teslimat", "Teslimat Geçmişi"], ["stok", "Stok Yönetimi"], ["log", "Erişim & Hata Kayıtları"]].map(([k, t]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === "teslimat" && <div className="card scroll-x"><table className="t"><thead><tr><th>#</th><th>Sipariş</th><th>Alıcı</th><th>Durum</th><th>Görüntüleme</th><th>Son tarih</th><th></th></tr></thead>
        <tbody>{(dels || []).map((d) => <tr key={d.id}><td>{d.id}</td><td>#{d.order_id} {d.orders?.title}<div className="muted" style={{ fontSize: 12 }}>{tl(d.orders?.price)}</div></td>
          <td>@{d.orders?.profiles?.username || "—"}</td><td><span className={"badge " + (DS[d.status]?.[1] || "")}>{DS[d.status]?.[0] || d.status}</span>{d.error && <div className="muted" style={{ fontSize: 12 }}>{d.error}</div>}</td>
          <td>{d.view_count}×</td><td>{date(d.expires_at)}</td>
          <td>{d.status === "review" && <div className="row" style={{ gap: 4 }}><button className="btn sm green" onClick={() => resolve(d, true)}>Geçerli</button><button className="btn sm red" onClick={() => resolve(d, false)}>İade et</button></div>}</td></tr>)}</tbody></table>
        {dels && !dels.length && <div className="empty">Henüz otomatik teslimat yok</div>}</div>}
      {tab === "stok" && <div className="card scroll-x"><table className="t"><thead><tr><th>İlan</th><th>Durum</th><th>Hazır stok</th><th></th></tr></thead>
        <tbody>{(lst || []).map((l) => <tr key={l.id}><td>#{l.id} {l.title}</td><td>{l.status}{l.auto_paused && <span className="badge bad" style={{ marginLeft: 4 }}>Stok bitti</span>}</td><td>{l.stock_count}</td>
          <td><button className="btn sm ghost" onClick={() => openStock(l)}>Stok kayıtları</button></td></tr>)}</tbody></table>
        {lst && !lst.length && <div className="empty">Otomatik teslimatlı ilan yok</div>}
        {stockOf && <div className="pad"><b>#{stockOf.id} stok kayıtları (maskeli)</b>
          {!stock ? <div className="spinner" /> : stock.map((x) => <div key={x.id} className="row" style={{ padding: "6px 0", borderBottom: "1px solid #10234a" }}>
            <code className="grow">{x.hint}</code><span className="badge">{x.status === "assigned" ? "Sipariş #" + x.order_id : x.status}</span><span className="muted" style={{ fontSize: 12 }}>{date(x.created_at)}</span></div>)}</div>}
      </div>}
      {tab === "log" && <div className="card scroll-x"><table className="t"><thead><tr><th>Zaman</th><th>İşlem</th><th>Sipariş</th><th>Not</th></tr></thead>
        <tbody>{(logs || []).map((g) => <tr key={g.id}><td>{date(g.at)}</td><td><span className={"badge " + (["denied", "reported", "failed"].includes(g.action) ? "bad" : "")}>{g.action}</span></td><td>{g.order_id ? "#" + g.order_id : "—"}</td><td style={{ fontSize: 13 }}>{g.note}</td></tr>)}</tbody></table></div>}
    </>
  );
}

/* ---------------- SİPARİŞLER ---------------- */
function OrdersA() {
  const [st, setSt] = useState("paid");
  const { data, reload } = useQuery(() => {
    let q = sb.from("orders").select("*, buyer:profiles!orders_buyer_id_fkey(username), listings(source_url,images)").order("created_at", { ascending: false }).limit(200);
    return st ? q.eq("status", st) : q;
  }, [st]);
  const [sel, setSel] = useState(null);
  const [info, setInfo] = useState("");
  const deliver = async () => {
    const { error } = await sb.rpc("admin_deliver_order", { p_order: sel.id, p_info: info });
    if (error) return toast(error.message, "err");
    toast("Teslim edildi, kullanıcıya bildirim gitti"); setSel(null); reload();
  };
  const refund = async (o) => {
    if (!confirm(`#${o.id} için ${tl(o.price)} iade edilsin mi?`)) return;
    const { error } = await sb.rpc("admin_refund_order", { p_order: o.id });
    if (error) return toast(error.message, "err"); toast("İade edildi"); setSel(null); reload();
  };
  return (
    <>
      <H t="Siparişler"><div className="tabs" style={{ margin: 0 }}>{[["paid", "Teslim bekleyen"], ["delivered", "Teslim edilen"], ["refunded", "İade"], ["", "Tümü"]]
        .map(([k, t]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{t}</button>)}</div></H>
      <div className="card scroll-x"><table className="t"><thead><tr><th>#</th><th>İlan</th><th>Alıcı</th><th>Tutar</th><th>Tarih</th><th>Durum</th><th /></tr></thead>
        <tbody>{(data || []).map((o) => <tr key={o.id}><td>{o.id}</td><td style={{ maxWidth: 320 }}>{o.title}</td><td>@{o.buyer?.username}</td><td><b>{tl(o.price)}</b></td>
          <td>{date(o.created_at)}</td><td><Badge s={o.status} /></td>
          <td><button className="btn sm" onClick={() => { setSel(o); setInfo(o.delivery_info || ""); }}>Aç</button></td></tr>)}</tbody></table>
        {data && !data.length && <div className="empty">Sipariş yok</div>}</div>
      {sel && <Modal title={"Sipariş #" + sel.id} close={() => setSel(null)}>
        <p><b>{sel.title}</b> — {tl(sel.price)} — @{sel.buyer?.username}</p>
        {sel.listings?.source_url && <p>Kaynak ilan: <a href={sel.listings.source_url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan)" }}>{sel.listings.source_url}</a></p>}
        <label className="f"><span>Teslimat bilgisi (hesap e-posta / şifre / notlar) — sadece alıcı görür</span>
          <textarea className="input json" value={info} onChange={(e) => setInfo(e.target.value)} /></label>
        <div className="row wrap"><button className="btn green" onClick={deliver} disabled={!info.trim()}><Icon n="check" />Teslim Et</button>
          {sel.status !== "refunded" && <button className="btn danger" onClick={() => refund(sel)}>İade Et</button>}</div>
      </Modal>}
    </>
  );
}

/* ---------------- İLANLAR ---------------- */
function ListingsA() {
  const [st, setSt] = useState("pending"); const [q, setQ] = useState(""); const [src, setSrc] = useState("");
  const { data: sources } = useQuery(() => sb.from("sources").select("id,name"));
  const { data: games } = useQuery(() => sb.from("games").select("id,name"));
  const { data, reload } = useQuery(() => {
    let r = sb.from("listings").select("*, games(name), sources(name), seller:profiles!listings_seller_id_fkey(username)").order("created_at", { ascending: false }).limit(200);
    if (st) r = r.eq("status", st); if (q) r = r.ilike("title", `%${q}%`);
    if (src === "user") r = r.is("source_id", null); else if (src) r = r.eq("source_id", src);
    return r;
  }, [st, q, src]);
  const [edit, setEdit] = useState(null);
  const upd = async (id, patch) => { const { error } = await sb.from("listings").update(patch).eq("id", id); if (error) toast(error.message, "err"); reload(); };
  const del = async (id) => { if (confirm("Silinsin mi?")) { await sb.from("listings").delete().eq("id", id); reload(); } };
  const save = async () => {
    const { id, title, description, price, game_id, tags, featured, status } = edit;
    await upd(id, { title, description, price: Number(price), game_id: Number(game_id) || null, featured, status,
      tags: typeof tags === "string" ? tags.split(",").map((x) => x.trim()).filter(Boolean) : tags });
    setEdit(null); toast("Kaydedildi");
  };
  return (
    <>
      <H t="İlanlar">
        <input className="input" style={{ width: 200 }} placeholder="Ara..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 170 }} value={src} onChange={(e) => setSrc(e.target.value)}>
          <option value="">Tüm kaynaklar</option><option value="user">Kullanıcı ilanları</option>
          {(sources || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </H>
      <div className="tabs">{[["pending", "Onay bekleyen"], ["active", "Satışta"], ["hidden", "Gizli"], ["sold", "Satılan"], ["", "Tümü"]]
        .map(([k, t]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{t}</button>)}</div>
      <div className="card scroll-x"><table className="t"><thead><tr><th /><th>Başlık</th><th>Oyun</th><th>Fiyat</th><th>Kaynak</th><th>Durum</th><th /></tr></thead>
        <tbody>{(data || []).map((l) => <tr key={l.id}>
          <td><div style={{ width: 56, height: 40, borderRadius: 6, background: `center/cover url("${l.images?.[0] || ""}") #0d1c3d` }} /></td>
          <td style={{ maxWidth: 340 }}><a href={"/#/ilan/" + l.id} target="_blank" rel="noreferrer">{l.featured && "⭐ "}{l.title}</a></td>
          <td>{l.games?.name}</td><td><b>{tl(l.price)}</b>{l.price_changed && l.old_price != null && <div style={{ fontSize: 11, color: "var(--warn, #ffb020)" }}>eski: {tl(l.old_price)}</div>}</td>
          <td>{l.sources?.name ? <a href={l.source_url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan)" }}>{l.sources.name}</a> : "@" + (l.seller?.username || "-")}</td>
          <td><Badge s={l.status} />{l.price_changed && <div><span className="badge warn">fiyat değişti</span></div>}{l.source_status === "removed" && <div><span className="badge bad">kaynakta yok</span></div>}</td>
          <td className="row" style={{ gap: 4 }}>
            {l.status === "pending" && <button className="btn sm green" onClick={() => upd(l.id, { status: "active", price_changed: false })}>Onayla</button>}
            {l.price_changed && l.status !== "pending" && <button className="btn sm ghost" onClick={() => upd(l.id, { price_changed: false })}>Gördüm</button>}
            {l.status === "active" && <button className="btn sm ghost" onClick={() => upd(l.id, { status: "hidden" })}>Gizle</button>}
            {l.status === "hidden" && <button className="btn sm ghost" onClick={() => upd(l.id, { status: "active" })}>Yayınla</button>}
            <button className="icon-btn" onClick={() => setEdit({ ...l, tags: (l.tags || []).join(", ") })}><Icon n="edit" /></button>
            <button className="icon-btn" onClick={() => del(l.id)}><Icon n="trash" /></button></td></tr>)}</tbody></table>
        {data && !data.length && <div className="empty">İlan yok</div>}</div>
      {edit && <Modal title={"İlan #" + edit.id} close={() => setEdit(null)}>
        <label className="f"><span>Başlık</span><input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
        <label className="f"><span>Açıklama</span><textarea className="input" value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
        <div className="row wrap">
          <label className="f grow"><span>Fiyat</span><input className="input" type="number" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></label>
          <label className="f grow"><span>Oyun</span><select className="input" value={edit.game_id || ""} onChange={(e) => setEdit({ ...edit, game_id: e.target.value })}>
            <option value="">—</option>{(games || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="f grow"><span>Durum</span><select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
            {["active", "pending", "hidden", "sold"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        </div>
        <label className="f"><span>Etiketler</span><input className="input" value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></label>
        <label className="row mb"><input type="checkbox" checked={edit.featured} onChange={(e) => setEdit({ ...edit, featured: e.target.checked })} /> Öne çıkan ilan</label>
        <div className="row wrap mb">{(edit.images || []).map((u) => <img key={u} src={u} alt="" style={{ width: 90, height: 64, objectFit: "cover", borderRadius: 8 }} />)}</div>
        <h4 style={{ margin: "14px 0 6px" }}>İzin ve erişim</h4>
        <p className="muted" style={{ fontSize: 12 }}>İzin doğrulanmadan bot bu siteye hiç girmez. Cloudflare / CAPTCHA / 403 görülürse aktarım durur ve size bildirim gelir; engel aşılmaya çalışılmaz.</p>
        <label className="row"><input type="checkbox" checked={!!f.permission_verified} onChange={(e) => setF({ ...f, permission_verified: e.target.checked })} /> Site sahibinin izni doğrulandı</label>
        <label className="f"><span>İzin notu (kim, ne zaman verdi)</span><input className="input" value={f.permission_note || ""} onChange={(e) => setF({ ...f, permission_note: e.target.value })} /></label>
        <label className="row"><input type="checkbox" checked={!!f.images_allowed} onChange={(e) => setF({ ...f, images_allowed: e.target.checked })} /> Görsellerin kullanım izni var</label>
        <div className="row wrap"><label className="f grow"><span>Geçici erişim başlangıcı</span><input className="input" type="datetime-local" value={dl(f.access_from)} onChange={(e) => setF({ ...f, access_from: e.target.value })} /></label>
          <label className="f grow"><span>Geçici erişim bitişi</span><input className="input" type="datetime-local" value={dl(f.access_until)} onChange={(e) => setF({ ...f, access_until: e.target.value })} /></label></div>
        <div className="row wrap"><label className="f grow"><span>Kategori (isteğe bağlı)</span><input className="input" value={f.category || ""} onChange={(e) => setF({ ...f, category: e.target.value })} /></label>
          <label className="f"><span>Sayfalar arası bekleme (sn)</span><input className="input" type="number" min="1" style={{ width: 120 }} value={f.delay_sec} onChange={(e) => setF({ ...f, delay_sec: e.target.value })} /></label></div>
        <button className="btn" onClick={save}>Kaydet</button>
      </Modal>}
      <H t="Aktarım Geçmişi" />
      <div className="card scroll-x"><table className="t"><thead><tr><th>Tarih</th><th>Site</th><th>Durum</th><th>Bulunan</th><th>Yeni</th><th>Güncel.</th><th>Tekrar</th><th>Başarısız</th><th>Kaldırılan</th><th>Mesaj</th></tr></thead>
        <tbody>{(runs.data || []).map((r) => <tr key={r.id}><td>{date(r.started_at)}</td><td>{r.sources?.name || "—"}</td>
          <td><span className={"badge " + (r.status === "ok" ? "ok" : r.status === "running" ? "" : "bad")}>{r.status}</span></td>
          <td>{r.found}</td><td>{r.new}</td><td>{r.updated}</td><td>{r.duplicates}</td><td>{r.failed}</td><td>{r.removed}</td><td style={{ fontSize: 12 }}>{r.message}</td></tr>)}</tbody></table></div>
    </>
  );
}

/* ---------------- DESTEK ---------------- */
function TicketsA() {
  const [st, setSt] = useState("open");
  const { data } = useQuery(() => { let q = sb.from("tickets").select("*, profiles(username)").order("updated_at", { ascending: false }).limit(200); return st ? q.eq("status", st) : q; }, [st]);
  return (
    <>
      <H t="Destek Talepleri" />
      <div className="tabs">{[["open", "Açık"], ["answered", "Yanıtlanan"], ["closed", "Kapalı"], ["", "Tümü"]].map(([k, t]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{t}</button>)}</div>
      <div className="card">{(data || []).map((t) => <a key={t.id} href={"#/destek/" + t.id} className="row" style={{ padding: 14, borderBottom: "1px solid #10234a" }}>
        <Icon n="chat" s={22} /><div className="grow"><b>{t.subject}</b><div className="muted" style={{ fontSize: 13 }}>#{t.id} · @{t.profiles?.username} · {date(t.updated_at)}</div></div><Badge s={t.status} /></a>)}
        {data && !data.length && <div className="empty">Talep yok</div>}</div>
    </>
  );
}
function TicketA({ id }) {
  const { data: t, reload } = useQuery(() => sb.from("tickets").select("*, profiles(username)").eq("id", id).single(), [id]);
  if (!t) return <div className="spinner" />;
  const close = async () => { await sb.from("tickets").update({ status: "closed" }).eq("id", t.id); reload(); };
  return (
    <div className="card glow pad">
      <div className="row between wrap mb"><div><a href="#/destek" className="muted">‹ Talepler</a><h2 style={{ margin: "6px 0 0" }}>{t.subject}</h2>
        <span className="muted">@{t.profiles?.username}</span></div>
        <div className="row"><Badge s={t.status} />{t.order_id && <a className="btn sm ghost" href="#/siparisler">Sipariş #{t.order_id}</a>}
          {t.status !== "closed" && <button className="btn sm ghost" onClick={close}>Kapat</button>}</div></div>
      <Chat ticketId={t.id} staff />
    </div>
  );
}

/* ---------------- KULLANICILAR ---------------- */
function UsersA() {
  const [q, setQ] = useState("");
  const { data, reload } = useQuery(() => { let r = sb.from("profiles").select("*").order("created_at", { ascending: false }).limit(200); return q ? r.ilike("username", `%${q}%`) : r; }, [q]);
  const [sel, setSel] = useState(null); const [amt, setAmt] = useState(""); const [note, setNote] = useState("");
  const adjust = async () => {
    const { error } = await sb.rpc("admin_adjust_balance", { p_user: sel.id, p_amount: Number(amt), p_note: note || "Admin düzenlemesi" });
    if (error) return toast(error.message, "err"); toast("Bakiye güncellendi"); setSel(null); setAmt(""); setNote(""); reload();
  };
  const upd = async (id, patch) => { const { error } = await sb.from("profiles").update(patch).eq("id", id); if (error) toast(error.message, "err"); reload(); };
  return (
    <>
      <H t="Kullanıcılar"><input className="input" style={{ width: 220 }} placeholder="Kullanıcı adı ara..." value={q} onChange={(e) => setQ(e.target.value)} /></H>
      <div className="card scroll-x"><table className="t"><thead><tr><th>Kullanıcı</th><th>Ad</th><th>Bakiye</th><th>Rol</th><th>Premium</th><th>Kayıt</th><th /></tr></thead>
        <tbody>{(data || []).map((u) => <tr key={u.id}><td>@{u.username}</td><td>{u.full_name}</td><td><b>{tl(u.balance)}</b></td>
          <td><select className="input" style={{ padding: 6, width: 100 }} value={u.role} onChange={(e) => confirm("Rol değiştirilsin mi?") && upd(u.id, { role: e.target.value })}>
            <option value="user">user</option><option value="admin">admin</option></select></td>
          <td><input type="checkbox" checked={u.premium} onChange={(e) => upd(u.id, { premium: e.target.checked })} /></td>
          <td>{date(u.created_at)}</td><td><button className="btn sm" onClick={() => setSel(u)}>Bakiye</button></td></tr>)}</tbody></table></div>
      {sel && <Modal title={"@" + sel.username + " — " + tl(sel.balance)} close={() => setSel(null)}>
        <label className="f"><span>Tutar (eksi yazarsanız düşer, örn. -50)</span><input className="input" type="number" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
        <label className="f"><span>Açıklama</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn: Havale ile yükleme" /></label>
        <button className="btn" onClick={adjust} disabled={!Number(amt)}>Uygula</button>
      </Modal>}
    </>
  );
}

function TopupsA() {
  const { data, reload } = useQuery(() => sb.from("topups").select("*, profiles(username)").order("created_at", { ascending: false }).limit(200));
  const { data: st, reload: rs } = useQuery(() => sb.from("app_settings").select("key,value").in("key", ["bank_name", "bank_holder", "bank_iban", "commission_percent"]));
  const [f, setF] = useState(null);
  useEffect(() => { if (st) setF(Object.fromEntries(st.map((x) => [x.key, x.value]))); }, [st]);
  const save = async () => {
    const rows = Object.entries(f).map(([key, value]) => ({ key, value: String(value ?? "") }));
    const { error } = await sb.from("app_settings").upsert(rows);
    if (error) return toast(error.message, "err");
    toast("Kaydedildi"); rs();
  };
  const approve = async (t) => { if (!confirm(`@${t.profiles?.username} hesabına ${tl(t.amount)} yüklensin mi? Önce bankada ödemeyi kontrol edin.`)) return;
    const { error } = await sb.rpc("admin_approve_topup", { p_id: t.id }); if (error) return toast(error.message, "err"); toast("Bakiye yüklendi"); reload(); };
  const reject = async (t) => { const n = prompt("Red sebebi:", "Ödeme bulunamadı"); if (n === null) return;
    const { error } = await sb.rpc("admin_reject_topup", { p_id: t.id, p_note: n }); if (error) return toast(error.message, "err"); reload(); };
  return (
    <>
      <H t="Bakiye Yüklemeleri" />
      {f && <div className="card pad mb"><h3 style={{ marginTop: 0 }}>Havale / EFT bilgileri ve komisyon</h3>
        <div className="row wrap">
          <label className="f grow"><span>Banka adı</span><input className="input" value={f.bank_name || ""} onChange={(e) => setF({ ...f, bank_name: e.target.value })} /></label>
          <label className="f grow"><span>Alıcı ad soyad</span><input className="input" value={f.bank_holder || ""} onChange={(e) => setF({ ...f, bank_holder: e.target.value })} /></label>
          <label className="f grow"><span>IBAN</span><input className="input" value={f.bank_iban || ""} onChange={(e) => setF({ ...f, bank_iban: e.target.value.toUpperCase() })} placeholder="TR.." /></label>
          <label className="f"><span>Komisyon %</span><input className="input" type="number" min="0" max="50" style={{ width: 110 }} value={f.commission_percent || ""} onChange={(e) => setF({ ...f, commission_percent: e.target.value })} /></label>
        </div><button className="btn sm" onClick={save}>Kaydet</button></div>}
      <div className="card scroll-x"><table className="t"><thead><tr><th>#</th><th>Kullanıcı</th><th>Yöntem</th><th>Tutar</th><th>Gönderen</th><th>Durum</th><th>Tarih</th><th></th></tr></thead>
        <tbody>{(data || []).map((t) => <tr key={t.id}><td>{t.id}</td><td>@{t.profiles?.username}</td><td>{t.method === "havale" ? "Havale/EFT" : "Kart"}</td><td><b>{tl(t.amount)}</b></td>
          <td>{t.sender_name || t.provider_ref || "—"}</td>
          <td><span className={"badge " + (t.status === "paid" ? "ok" : t.status === "failed" ? "bad" : "warn")}>{{ paid: "Ödendi", failed: "Reddedildi", pending: "Bekliyor" }[t.status]}</span>{t.note && <div className="muted" style={{ fontSize: 12 }}>{t.note}</div>}</td>
          <td>{date(t.created_at)}</td>
          <td>{t.status === "pending" && t.method === "havale" && <div className="row" style={{ gap: 4 }}><button className="btn sm green" onClick={() => approve(t)}>Onayla</button><button className="btn sm red" onClick={() => reject(t)}>Reddet</button></div>}</td></tr>)}</tbody></table>
        {data && !data.length && <div className="empty">Henüz yükleme yok</div>}</div>
    </>
  );
}

/* ---------------- OYUNLAR ---------------- */
function GamesA() {
  const { data, reload } = useQuery(() => sb.from("games").select("*").order("sort"));
  const empty = { name: "", slug: "", category: "oyun", icon: "🎮", keywords: "", active: true, sort: 0 };
  const [f, setF] = useState(null);
  const save = async () => {
    const row = { ...f, slug: f.slug || f.name.toLowerCase().replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      keywords: (typeof f.keywords === "string" ? f.keywords.split(",") : f.keywords).map((k) => k.trim().toLowerCase()).filter(Boolean), sort: Number(f.sort) || 0 };
    if (!row.keywords.length) row.keywords = [row.name.toLowerCase()];
    const { error } = row.id ? await sb.from("games").update(row).eq("id", row.id) : await sb.from("games").insert(row);
    if (error) return toast(error.message, "err"); toast("Kaydedildi"); setF(null); reload();
  };
  const del = async (g) => { if (confirm(g.name + " silinsin mi? (İlanlar silinmez, oyunsuz kalır)")) { await sb.from("games").delete().eq("id", g.id); reload(); } };
  const toggle = async (g) => { await sb.from("games").update({ active: !g.active }).eq("id", g.id); reload(); };
  return (
    <>
      <H t="Oyunlar / Kategoriler"><button className="btn" onClick={() => setF(empty)}><Icon n="plus" />Oyun Ekle</button></H>
      <p className="muted">Botlar sadece <b>aktif</b> oyunların anahtar kelimelerini ilan başlıklarında arar. Örn. Valorant için <code>valorant</code>, Instagram için <code>instagram, insta</code>.</p>
      <div className="card scroll-x"><table className="t"><thead><tr><th /><th>Ad</th><th>Kategori</th><th>Bot anahtar kelimeleri</th><th>Aktif</th><th /></tr></thead>
        <tbody>{(data || []).map((g) => <tr key={g.id}><td style={{ fontSize: 22 }}>{g.icon}</td><td><b>{g.name}</b></td>
          <td>{CATEGORIES.find((c) => c.key === g.category)?.name}</td><td>{g.keywords.map((k) => <span key={k} className="badge" style={{ marginRight: 4 }}>{k}</span>)}</td>
          <td><input type="checkbox" checked={g.active} onChange={() => toggle(g)} /></td>
          <td className="row" style={{ gap: 4 }}><button className="icon-btn" onClick={() => setF({ ...g, keywords: g.keywords.join(", ") })}><Icon n="edit" /></button>
            <button className="icon-btn" onClick={() => del(g)}><Icon n="trash" /></button></td></tr>)}</tbody></table></div>
      {f && <Modal title={f.id ? "Oyunu düzenle" : "Oyun ekle"} close={() => setF(null)}>
        <div className="row wrap">
          <label className="f" style={{ width: 90 }}><span>İkon</span><input className="input" value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} /></label>
          <label className="f grow"><span>Ad</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Valorant" /></label>
          <label className="f grow"><span>Kategori</span><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
        </div>
        <label className="f"><span>Bot anahtar kelimeleri (virgülle)</span><input className="input" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} placeholder="valorant, vp" /></label>
        <div className="row wrap"><label className="f grow"><span>Sıra</span><input className="input" type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} /></label>
          <label className="row"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Aktif</label></div>
        <button className="btn" onClick={save} disabled={!f.name}>Kaydet</button>
      </Modal>}
    </>
  );
}

/* ---------------- BOTLAR / SİTELER ---------------- */
const DEFAULT_SEL = { item: "a[href*=\"/ilan/\"]", title: "h3", price: "strong", image: "img", detail_description: "[class*=description]", detail_images: "[class*=gallery] img" };
function SourcesA() {
  const { data, reload } = useQuery(() => sb.from("sources").select("*").order("id"));
  const runs = useQuery(() => sb.from("import_runs").select("*, sources(name)").order("id", { ascending: false }).limit(30));
  const [f, setF] = useState(null);
  const open = (s) => setF(s ? { ...s, list_urls: s.list_urls.join("\n"), selectors: JSON.stringify(s.selectors, null, 2) }
    : { name: "", base_url: "https://", list_urls: "", selectors: JSON.stringify(DEFAULT_SEL, null, 2), max_pages: 3, active: true,
        permission_verified: false, permission_note: "", images_allowed: true, category: "", delay_sec: 3, access_from: null, access_until: null });
  const dl = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");
  const save = async () => {
    let selectors; try { selectors = JSON.parse(f.selectors); } catch { return toast("Seçici JSON hatalı", "err"); }
    const row = { name: f.name, base_url: f.base_url, active: f.active, max_pages: Number(f.max_pages) || 1, selectors,
      list_urls: f.list_urls.split("\n").map((x) => x.trim()).filter(Boolean),
      permission_verified: !!f.permission_verified, permission_note: f.permission_note || null, images_allowed: !!f.images_allowed,
      category: f.category || null, delay_sec: Number(f.delay_sec) || 3,
      access_from: f.access_from ? new Date(f.access_from).toISOString() : null, access_until: f.access_until ? new Date(f.access_until).toISOString() : null };
    const { error } = f.id ? await sb.from("sources").update(row).eq("id", f.id) : await sb.from("sources").insert(row);
    if (error) return toast(error.message, "err"); toast("Kaydedildi — bir sonraki bot çalışmasında kullanılacak"); setF(null); reload();
  };
  const del = async (s) => {
    if (!confirm(s.name + " silinsin mi? Bu siteden çekilen ilanlar da gizlenecek.")) return;
    await sb.from("listings").update({ status: "hidden" }).eq("source_id", s.id).eq("status", "active");
    await sb.from("sources").delete().eq("id", s.id); reload();
  };
  const toggle = async (s) => { await sb.from("sources").update({ active: !s.active }).eq("id", s.id); reload(); };
  return (
    <>
      <H t="Botlar — Veri Çekilen Siteler"><button className="btn" onClick={() => open(null)}><Icon n="plus" />Site Ekle</button></H>
      <p className="muted">Botlar her 30 dakikada bir otomatik çalışır. Hemen çalıştırmak için GitHub deposunda <b>Actions → Bot → Run workflow</b>. Bir siteyi kapatırsanız o siteden ilan çekilmez.</p>
      <div className="card scroll-x"><table className="t"><thead><tr><th>Site</th><th>Liste sayfaları</th><th>Son çalışma</th><th>İlan</th><th>Durum</th><th>Aktif</th><th /></tr></thead>
        <tbody>{(data || []).map((s) => <tr key={s.id}><td><b>{s.name}</b><div className="muted" style={{ fontSize: 12 }}>{s.base_url}</div>
            {s.permission_verified ? <span className="badge ok">İzin doğrulandı</span> : <span className="badge warn">İzin doğrulanmadı</span>}
            {s.last_block && <span className="badge bad" style={{ marginLeft: 4 }}>Engel: {s.last_block}</span>}</td>
          <td>{s.list_urls.length}</td><td>{s.last_run ? date(s.last_run) : "—"}</td><td>{s.last_count ?? "—"}</td>
          <td><span className={"badge " + (s.last_status === "ok" ? "ok" : s.last_status ? "bad" : "")} style={{ maxWidth: 260, whiteSpace: "normal" }}>{s.last_status || "Bekliyor"}</span></td>
          <td><input type="checkbox" checked={s.active} onChange={() => toggle(s)} /></td>
          <td className="row" style={{ gap: 4 }}><button className="icon-btn" onClick={() => open(s)}><Icon n="edit" /></button><button className="icon-btn" onClick={() => del(s)}><Icon n="trash" /></button></td></tr>)}</tbody></table></div>
      {f && <Modal title={f.id ? f.name : "Yeni site"} close={() => setF(null)}>
        <div className="row wrap"><label className="f grow"><span>Site adı</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="f grow"><span>Ana adres</span><input className="input" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} /></label></div>
        <label className="f"><span>Liste sayfaları (her satıra bir adres; sayfa numarası için {"{page}"} yazın)</span>
          <textarea className="input json" value={f.list_urls} onChange={(e) => setF({ ...f, list_urls: e.target.value })} placeholder={"https://site.com/kategori/pubg-mobile?page={page}"} /></label>
        <div className="row wrap"><label className="f"><span>Kaç sayfa taransın</span><input className="input" type="number" style={{ width: 120 }} value={f.max_pages} onChange={(e) => setF({ ...f, max_pages: e.target.value })} /></label>
          <label className="row"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Aktif</label></div>
        <label className="f"><span>CSS seçicileri (gelişmiş) — item: ilan kartı, title/price/image: kart içindeki alanlar, detail_*: ilan sayfasındaki açıklama ve resimler</span>
          <textarea className="input json" value={f.selectors} onChange={(e) => setF({ ...f, selectors: e.target.value })} /></label>
        <h4 style={{ margin: "14px 0 6px" }}>İzin ve erişim</h4>
        <p className="muted" style={{ fontSize: 12 }}>İzin doğrulanmadan bot bu siteye hiç girmez. Cloudflare / CAPTCHA / 403 görülürse aktarım durur ve size bildirim gelir; engel aşılmaya çalışılmaz.</p>
        <label className="row"><input type="checkbox" checked={!!f.permission_verified} onChange={(e) => setF({ ...f, permission_verified: e.target.checked })} /> Site sahibinin izni doğrulandı</label>
        <label className="f"><span>İzin notu (kim, ne zaman verdi)</span><input className="input" value={f.permission_note || ""} onChange={(e) => setF({ ...f, permission_note: e.target.value })} /></label>
        <label className="row"><input type="checkbox" checked={!!f.images_allowed} onChange={(e) => setF({ ...f, images_allowed: e.target.checked })} /> Görsellerin kullanım izni var</label>
        <div className="row wrap"><label className="f grow"><span>Geçici erişim başlangıcı</span><input className="input" type="datetime-local" value={dl(f.access_from)} onChange={(e) => setF({ ...f, access_from: e.target.value })} /></label>
          <label className="f grow"><span>Geçici erişim bitişi</span><input className="input" type="datetime-local" value={dl(f.access_until)} onChange={(e) => setF({ ...f, access_until: e.target.value })} /></label></div>
        <div className="row wrap"><label className="f grow"><span>Kategori (isteğe bağlı)</span><input className="input" value={f.category || ""} onChange={(e) => setF({ ...f, category: e.target.value })} /></label>
          <label className="f"><span>Sayfalar arası bekleme (sn)</span><input className="input" type="number" min="1" style={{ width: 120 }} value={f.delay_sec} onChange={(e) => setF({ ...f, delay_sec: e.target.value })} /></label></div>
        <button className="btn" onClick={save}>Kaydet</button>
      </Modal>}
      <H t="Aktarım Geçmişi" />
      <div className="card scroll-x"><table className="t"><thead><tr><th>Tarih</th><th>Site</th><th>Durum</th><th>Bulunan</th><th>Yeni</th><th>Güncel.</th><th>Tekrar</th><th>Başarısız</th><th>Kaldırılan</th><th>Mesaj</th></tr></thead>
        <tbody>{(runs.data || []).map((r) => <tr key={r.id}><td>{date(r.started_at)}</td><td>{r.sources?.name || "—"}</td>
          <td><span className={"badge " + (r.status === "ok" ? "ok" : r.status === "running" ? "" : "bad")}>{r.status}</span></td>
          <td>{r.found}</td><td>{r.new}</td><td>{r.updated}</td><td>{r.duplicates}</td><td>{r.failed}</td><td>{r.removed}</td><td style={{ fontSize: 12 }}>{r.message}</td></tr>)}</tbody></table></div>
    </>
  );
}

function NotifA({ notif }) {
  useEffect(() => { notif.markAll(); /* eslint-disable-next-line */ }, []);
  return (
    <>
      <H t="Bildirimler"><button className="btn sm ghost" onClick={() => Notification.requestPermission?.()}>Telefon bildirimlerini aç</button></H>
      <div className="card">{!notif.items.length ? <div className="empty">Bildirim yok</div> :
        notif.items.map((n) => <a key={n.id} href={n.link || "#/"} className={"notif" + (n.read ? "" : " new")}><b>{n.title}</b><span className="muted">{n.body}</span><br /><small>{date(n.created_at)}</small></a>)}</div>
    </>
  );
}
