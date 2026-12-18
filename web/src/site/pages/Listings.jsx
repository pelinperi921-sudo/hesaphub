import { useState, useEffect } from "react";
import { sb, useQuery, useAuth, Icon, tl, go, toast, CATEGORIES } from "../../lib.jsx";
import { UserPanel } from "../App.jsx";

const SELECT = "id,title,price,images,tags,status,featured,created_at,game_id,games(name,slug,icon,category)";
const PAGE = 24;

export function Sidebar() {
  return (
    <aside className="side">
      <div className="card pad">
        <h4><Icon n="menu" s={24} />Kategoriler</h4>
        {CATEGORIES.map((c) => <a key={c.key} className="item" href={"#/ilanlar?kategori=" + c.key}><span className="ic">{c.icon}</span>{c.name}</a>)}
        <h4 className="mt"><Icon n="bolt" s={22} />Hızlı İşlemler</h4>
        {[["#/ilan-ekle", "➕", "İlan Oluştur"], ["#/cuzdan", "👛", "Cüzdanım"], ["#/favoriler", "🤍", "Favorilerim"], ["#/siparisler", "🛍️", "Siparişlerim"]]
          .map(([h, e, t]) => <a key={h} className="item" href={h}><span className="ic">{e}</span>{t}</a>)}
      </div>
      <div className="card glow trust">
        <span className="shield"><Icon n="shield" s={56} /></span>
        <div><b style={{ fontSize: 18 }}>%100 Güvenli Alışveriş</b><div className="muted" style={{ fontSize: 13 }}>Güvenli ödeme ve alıcı koruma sistemi.</div></div>
      </div>
    </aside>
  );
}

function useFavs() {
  const { user } = useAuth();
  const [favs, setFavs] = useState(new Set());
  useEffect(() => {
    if (!user) return setFavs(new Set());
    sb.from("favorites").select("listing_id").then(({ data }) => setFavs(new Set((data || []).map((f) => f.listing_id))));
  }, [user]);
  const toggle = async (id) => {
    if (!user) return go("/giris");
    const has = favs.has(id);
    const n = new Set(favs); has ? n.delete(id) : n.add(id); setFavs(n);
    if (has) await sb.from("favorites").delete().eq("listing_id", id).eq("user_id", user.id);
    else await sb.from("favorites").insert({ listing_id: id, user_id: user.id });
  };
  return { favs, toggle };
}

const TAG_COLORS = ["c0", "c1", "c2", "c3"];
export function ListingCard({ l, fav }) {
  const img = l.images?.[0];
  return (
    <a className="card lcard" href={"#/ilan/" + l.id}>
      <div className="img" style={{ backgroundImage: img ? `url("${img}")` : "none" }}>
        {!img && <span style={{ fontSize: 44, display: "grid", placeItems: "center", height: "100%" }}>{l.games?.icon || "🎮"}</span>}
        {fav && <button className={"icon-btn fav" + (fav.favs.has(l.id) ? " on" : "")} onClick={(e) => { e.preventDefault(); fav.toggle(l.id); }}><Icon n="heart" /></button>}
      </div>
      <div className="body">
        <div className="title">{l.title}</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {l.games && <span className="tag c2">{l.games.name}</span>}
          {(l.tags || []).slice(0, 2).map((t, i) => <span key={t} className={"tag " + TAG_COLORS[(i + 1) % 4]}>{t}</span>)}
          {l.status === "sold" && <span className="badge">Satıldı</span>}
        </div>
        <div className="foot"><span className="price">{tl(l.price)}</span><span className="cart-btn"><Icon n="cart" /></span></div>
      </div>
    </a>
  );
}

export function Home() {
  const fav = useFavs();
  const { data: featured } = useQuery(() => sb.from("listings").select(SELECT).eq("status", "active").order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(8));
  const { data: games } = useQuery(() => sb.from("games").select("*").eq("active", true).order("sort"));
  const quick = [
    ...CATEGORIES.slice(0, 2).map((c) => ({ h: "/ilanlar?kategori=" + c.key, e: c.icon, t: c.name })),
    { h: "/ilanlar?kategori=eposta", e: "✉️", t: "E-posta Hesapları" },
    { h: "/ilanlar?kategori=yayin", e: "📺", t: "Dijital Platformlar" },
    { h: "/ilanlar?kategori=premium", e: "👑", t: "Premium Hesaplar" },
    { h: "/destek?yeni=1&konu=Takas", e: "🔁", t: "Takas İşlemleri" },
    { h: "/ilanlar?one=1", e: "⭐", t: "Öne Çıkan İlanlar" },
  ];
  return (
    <div className="layout">
      <Sidebar />
      <main>
        <MobileSearch />
        <section className="hero card glow">
          <h1>Güvenli ve Hızlı<br />Hesap <span className="b">Alışverişi</span></h1>
          <p>Oyun, sosyal medya ve premium hesaplarda en iyi fiyatlar <b>HESAPHUB</b>'ta!</p>
          <div className="feats"><span><Icon n="shield" />%100 Güvenli</span><span><Icon n="bolt" />Hızlı Teslimat</span><span><Icon n="support" />7/24 Destek</span></div>
          <a className="btn" href="#/ilanlar" style={{ fontSize: 18, padding: "13px 26px" }}>Hemen Keşfet →</a>
          <div className="dots"><i /><i /><i /></div>
        </section>
        <div className="cats">
          {quick.map((c) => <a key={c.t} className="card cat" href={"#" + c.h}><span className="e">{c.e}</span>{c.t}</a>)}
        </div>
        {games?.length > 0 && <div className="row wrap mb" style={{ gap: 8 }}>
          {games.map((g) => <a key={g.id} className="badge" style={{ padding: "8px 14px", fontSize: 14 }} href={"#/ilanlar?oyun=" + g.slug}>{g.icon} {g.name}</a>)}
        </div>}
        <section className="card pad">
          <div className="sec-h"><h2>👑 Öne Çıkan İlanlar</h2><a href="#/ilanlar">Tüm İlanları Gör <Icon n="chev" s={16} /></a></div>
          {!featured ? <div className="spinner" /> : featured.length === 0 ? <div className="empty">Henüz ilan yok. Botlar çalışınca burada görünecek.</div> :
            <div className="grid-cards">{featured.map((l) => <ListingCard key={l.id} l={l} fav={fav} />)}</div>}
        </section>
      </main>
      <aside className="right"><UserPanel /></aside>
    </div>
  );
}

function MobileSearch({ initial = "" }) {
  const [q, setQ] = useState(initial);
  return (
    <form className="mob-search" onSubmit={(e) => { e.preventDefault(); go("/ilanlar?q=" + encodeURIComponent(q)); }}>
      <input className="input grow" placeholder="Hesap ara..." value={q} onChange={(e) => setQ(e.target.value)} />
      <a className="btn ghost" href="#/ilanlar"><Icon n="filter" /></a>
    </form>
  );
}

export function Listings({ query }) {
  const fav = useFavs();
  const { data: games } = useQuery(() => sb.from("games").select("*").eq("active", true).order("sort"));
  const [sort, setSort] = useState("new");
  const [min, setMin] = useState(""); const [max, setMax] = useState("");
  const [page, setPage] = useState(0);
  const cat = query.kategori, gslug = query.oyun, q = query.q || "";
  useEffect(() => setPage(0), [cat, gslug, q, sort, min, max]);

  const gameIds = (games || []).filter((g) => (gslug ? g.slug === gslug : cat ? g.category === cat : true)).map((g) => g.id);
  const { data, count, loading } = useQuery(() => {
    if (!games) return Promise.resolve({ data: null });
    let r = sb.from("listings").select(SELECT, { count: "exact" }).eq("status", "active");
    if (gslug || cat) r = r.in("game_id", gameIds.length ? gameIds : [-1]);
    if (q) r = r.ilike("title", `%${q}%`);
    if (query.one) r = r.eq("featured", true);
    if (min) r = r.gte("price", min); if (max) r = r.lte("price", max);
    r = sort === "cheap" ? r.order("price") : sort === "exp" ? r.order("price", { ascending: false }) : r.order("created_at", { ascending: false });
    return r.range(page * PAGE, page * PAGE + PAGE - 1);
  }, [games, cat, gslug, q, sort, min, max, page, query.one]);

  const title = gslug ? games?.find((g) => g.slug === gslug)?.name : cat ? CATEGORIES.find((c) => c.key === cat)?.name : q ? `"${q}" için sonuçlar` : "Tüm İlanlar";
  return (
    <div className="layout two">
      <Sidebar />
      <main>
        <MobileSearch initial={q} />
        <div className="card pad mb">
          <div className="row wrap between">
            <h2 style={{ margin: 0 }}>{title} {count != null && <span className="muted" style={{ fontSize: 15 }}>({count})</span>}</h2>
            <div className="row wrap">
              <input className="input" style={{ width: 110 }} placeholder="Min ₺" type="number" value={min} onChange={(e) => setMin(e.target.value)} />
              <input className="input" style={{ width: 110 }} placeholder="Max ₺" type="number" value={max} onChange={(e) => setMax(e.target.value)} />
              <select className="input" style={{ width: 170 }} value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="new">En yeni</option><option value="cheap">En ucuz</option><option value="exp">En pahalı</option>
              </select>
            </div>
          </div>
          <div className="tabs mt" style={{ marginBottom: 0 }}>
            <button className={!gslug && !cat ? "on" : ""} onClick={() => go("/ilanlar")}>Tümü</button>
            {(games || []).map((g) => <button key={g.id} className={gslug === g.slug ? "on" : ""} onClick={() => go("/ilanlar?oyun=" + g.slug)}>{g.icon} {g.name}</button>)}
          </div>
        </div>
        {loading && !data ? <div className="spinner" /> : !data?.length ? <div className="card empty">İlan bulunamadı</div> :
          <div className="grid-cards">{data.map((l) => <ListingCard key={l.id} l={l} fav={fav} />)}</div>}
        {count > PAGE && <div className="row mt" style={{ justifyContent: "center" }}>
          <button className="btn ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Önceki</button>
          <span className="muted">{page + 1} / {Math.ceil(count / PAGE)}</span>
          <button className="btn ghost" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Sonraki ›</button>
        </div>}
      </main>
    </div>
  );
}

export function ListingDetail({ id }) {
  const { user, profile, refresh } = useAuth();
  const fav = useFavs();
  const { data: l, loading } = useQuery(() => sb.from("listings").select("*, games(name,slug,icon), seller:profiles!listings_seller_id_fkey(username,avatar_url)").eq("id", id).single(), [id]);
  const [img, setImg] = useState(0);
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="spinner" />;
  if (!l) return <div className="empty">İlan bulunamadı</div>;

  const buy = async () => {
    if (!user) return go("/giris?next=/ilan/" + id);
    if (Number(profile?.balance) < Number(l.price)) { toast("Yetersiz bakiye, önce bakiye yükleyin", "err"); return go("/cuzdan?tutar=" + Math.ceil(l.price - profile.balance)); }
    if (!confirm(`${l.title}\n\n${tl(l.price)} bakiyenizden düşülecek. Onaylıyor musunuz?`)) return;
    setBusy(true);
    const { data, error } = await sb.rpc("buy_listing", { p_listing: l.id });
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("Satın alındı! Teslimat bilgisi siparişlerinize gelecek.");
    refresh(); go("/siparis/" + data);
  };
  const imgs = l.images || [];
  return (
    <div className="layout two">
      <Sidebar />
      <main className="detail">
        <div className="card pad gallery">
          <div className="main" style={{ backgroundImage: imgs[img] ? `url("${imgs[img]}")` : "none" }}>
            {!imgs.length && <div style={{ fontSize: 80, display: "grid", placeItems: "center", height: "100%" }}>{l.games?.icon || "🎮"}</div>}
          </div>
          {imgs.length > 1 && <div className="thumbs">{imgs.map((s, i) => <div key={s} className={i === img ? "on" : ""} style={{ backgroundImage: `url("${s}")` }} onClick={() => setImg(i)} />)}</div>}
          <h3 className="mt">Açıklama</h3>
          <div className="desc">{l.description || "Açıklama eklenmemiş."}</div>
        </div>
        <div>
          <div className="card glow pad">
            {l.games && <a href={"#/ilanlar?oyun=" + l.games.slug} className="tag c2">{l.games.icon} {l.games.name}</a>}
            <h2 className="mt">{l.title}</h2>
            <div className="row wrap" style={{ gap: 6 }}>{(l.tags || []).map((t, i) => <span key={t} className={"tag " + TAG_COLORS[i % 4]}>{t}</span>)}</div>
            <div className="price mt" style={{ fontSize: 36 }}>{tl(l.price)}</div>
            <div className="row mt">
              {l.status === "active" ? <button className="btn grow" disabled={busy} onClick={buy}><Icon n="cart" />{busy ? "İşleniyor..." : "Bakiye ile Satın Al"}</button>
                : <button className="btn grow" disabled>Bu ilan satıldı</button>}
              <button className={"btn ghost"} onClick={() => fav.toggle(l.id)} style={{ color: fav.favs.has(l.id) ? "var(--red)" : undefined }}><Icon n="heart" /></button>
            </div>
            {user && <div className="muted mt" style={{ fontSize: 14 }}>Bakiyeniz: <b>{tl(profile?.balance)}</b> · <a href="#/cuzdan" style={{ color: "var(--cyan)" }}>Yükle</a></div>}
            <div className="divider" />
            <div className="muted" style={{ fontSize: 14 }}>Satıcı: <b style={{ color: "var(--text)" }}>{l.seller?.username ? "@" + l.seller.username : "HesapHub Mağaza"}</b></div>
            <div className="muted" style={{ fontSize: 14 }}>İlan no: #{l.id} · {new Date(l.created_at).toLocaleDateString("tr-TR")}</div>
          </div>
          <div className="mini-feats">
            <div className="card"><Icon n="shield" s={30} /><div>Alıcı Koruma</div></div>
            <div className="card"><Icon n="bolt" s={30} /><div>Hızlı Teslimat</div></div>
            <a className="card" href={"#/destek?yeni=1&konu=" + encodeURIComponent("İlan #" + l.id + " hakkında")}><Icon n="support" s={30} /><div>Soru Sor</div></a>
          </div>
        </div>
      </main>
    </div>
  );
}
