import { useState } from "react";
import { sb, useRoute, useAuth, useNotifications, Toaster, Icon, go, tl, useInstallPrompt, askNotificationPermission } from "../lib.jsx";
import { Home, Listings, ListingDetail } from "./pages/Listings.jsx";
import { Login, Register, Forgot, ResetPassword } from "./pages/Auth.jsx";
import { Wallet, Orders, OrderDetail, MyListings, NewListing, Favorites, Profile } from "./pages/Account.jsx";
import { Support, TicketDetail, Notifications, About } from "./pages/Support.jsx";

export default function App() {
  const route = useRoute();
  const { user, profile } = useAuth();
  const notif = useNotifications(user);
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);
  const [q, setQ] = useState("");
  const install = useInstallPrompt();
  const [p0, p1] = route.parts;

  const needAuth = ["cuzdan", "siparisler", "siparis", "ilanlarim", "ilan-ekle", "favoriler", "destek", "bildirimler", "profil"];
  let page;
  if (needAuth.includes(p0) && !user) page = <Login next={route.path} />;
  else switch (p0) {
    case undefined: page = <Home />; break;
    case "ilanlar": page = <Listings query={route.query} />; break;
    case "ilan": page = <ListingDetail id={p1} />; break;
    case "giris": page = <Login next={route.query.next} />; break;
    case "kayit": page = <Register />; break;
    case "sifremi-unuttum": page = <Forgot />; break;
    case "sifre-yenile": page = <ResetPassword />; break;
    case "cuzdan": page = <Wallet query={route.query} />; break;
    case "siparisler": page = <Orders />; break;
    case "siparis": page = <OrderDetail id={p1} />; break;
    case "ilanlarim": page = <MyListings />; break;
    case "ilan-ekle": page = <NewListing id={p1} />; break;
    case "favoriler": page = <Favorites />; break;
    case "destek": page = p1 ? <TicketDetail id={p1} /> : <Support query={route.query} />; break;
    case "bildirimler": page = <Notifications notif={notif} />; break;
    case "profil": page = <Profile />; break;
    case "hakkimizda": page = <About />; break;
    default: page = <div className="empty">Sayfa bulunamadı</div>;
  }
  const search = (e) => { e.preventDefault(); go("/ilanlar?q=" + encodeURIComponent(q)); };
  const navs = [["/", "home", "Ana Sayfa"], ["/ilanlar", "list", "İlanlar"], ["/ilanlar?kategori=oyun", "grid", "Kategoriler"], ["/destek?yeni=1&konu=Takas", "swap", "Takas"], ["/destek", "support", "Destek"]];
  const on = (h) => (h === "/" ? !p0 : route.path === h.split("?")[0] && !route.query.kategori === !h.includes("kategori"));

  return (
    <>
      <header className="topbar"><div className="in">
        <a href="#/" className="logo"><img src="/img/logo.png" alt="HesapHub" /></a>
        <nav className="nav">{navs.map(([h, i, t]) => <a key={h} href={"#" + h} className={on(h) ? "on" : ""}><Icon n={i} />{t}</a>)}</nav>
        <form className="searchbox desk" onSubmit={search}>
          <input className="input" placeholder="Hesap, oyun veya kategori ara..." value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="icon-btn"><Icon n="search" /></button>
        </form>
        <div className="grow" />
        {install && <button className="btn sm ghost" onClick={install}><Icon n="download" s={16} />Uygulamayı Yükle</button>}
        {user ? <>
          <div style={{ position: "relative" }}>
            <button className="icon-btn" onClick={() => { setBell(!bell); askNotificationPermission(); }}>
              <Icon n="bell" s={26} />{notif.unread > 0 && <span className="dot">{notif.unread}</span>}
            </button>
            {bell && <NotifPanel notif={notif} close={() => setBell(false)} />}
          </div>
          <a href="#/destek" className="icon-btn top-mail"><Icon n="mail" s={26} /></a>
          <button className="icon-btn" onClick={() => setMenu(true)}><Avatar p={profile} /></button>
        </> : <>
          <a className="btn ghost sm" href="#/giris">Giriş</a>
          <a className="btn sm" href="#/kayit">Kayıt Ol</a>
        </>}
      </div></header>

      {page}

      {menu && <><div className="drawer-bg" onClick={() => setMenu(false)} />
        <div className="drawer" onClick={(e) => e.target.closest("a") && setMenu(false)}>
          <div className="row between mb"><a href="#/" className="logo"><img src="/img/logo.png" alt="" style={{ height: 46 }} /></a>
            <button className="icon-btn" onClick={() => setMenu(false)}><Icon n="x" s={28} /></button></div>
          <UserPanel />
        </div></>}

      <nav className="bottom-nav" onPointerDown={(e) => { if (e.target.closest("a")) try { navigator.vibrate?.(15); } catch { /* */ } }}>
        <a href="#/" className={!p0 ? "on" : ""}><span className="nb"><Icon n="home" s={22} /></span>Ana Sayfa</a>
        <a href="#/ilanlar" className={p0 === "ilanlar" ? "on" : ""}><span className="nb"><Icon n="grid" s={22} /></span>İlanlar</a>
        <a href="#/ilan-ekle" className="add-wrap">
          <span className="add3d"><span className="ring" /><span className="ball"><Icon n="plus" s={34} /></span></span><span className="lbl">İlan Ekle</span></a>
        <a href="#/destek" className={p0 === "destek" ? "on" : ""}><span className="nb"><Icon n="chat" s={22} />{notif.unread > 0 && <span className="dot">{notif.unread}</span>}</span>Mesajlar</a>
        <a href={user ? "#" : "#/giris"} onClick={(e) => { if (user) { e.preventDefault(); setMenu(true); } }}><span className="nb"><Icon n="user" s={22} /></span>Profil</a>
      </nav>
      <Toaster />
    </>
  );
}

export function Avatar({ p, lg }) {
  const cls = "avatar" + (lg ? " lg" : "");
  if (p?.avatar_url) return <img className={cls} src={p.avatar_url} alt="" referrerPolicy="no-referrer" />;
  return <span className={cls}>{(p?.username || "?")[0].toUpperCase()}</span>;
}

function NotifPanel({ notif, close }) {
  return (
    <div className="card glow notif-panel">
      <div className="row between pad" style={{ paddingBottom: 8 }}><b>Bildirimler</b>
        <button className="btn sm ghost" onClick={notif.markAll}>Tümünü okundu yap</button></div>
      {notif.items.length === 0 && <div className="empty">Bildirim yok</div>}
      {notif.items.slice(0, 15).map((n) => (
        <a key={n.id} href={n.link || "#/bildirimler"} onClick={close} className={"notif" + (n.read ? "" : " new")}>
          <b>{n.title}</b><span className="muted">{n.body}</span><br /><small>{new Date(n.created_at).toLocaleString("tr-TR")}</small>
        </a>))}
      <a href="#/bildirimler" onClick={close} className="notif" style={{ textAlign: "center", color: "var(--cyan)" }}>Tümünü gör</a>
    </div>
  );
}

export function UserPanel() {
  const { user, profile } = useAuth();
  if (!user) return (
    <div className="card glow pad">
      <h3>Hoş geldin 👋</h3>
      <p className="muted">Hesap alıp satmak için giriş yap.</p>
      <div className="row"><a className="btn grow" href="#/giris">Giriş Yap</a><a className="btn ghost grow" href="#/kayit">Kayıt Ol</a></div>
    </div>
  );
  return (
    <>
      <div className="card glow profile-card">
        <a href="#/profil" className="row" style={{ gap: 16 }}>
          <Avatar p={profile} lg />
          <div><div className="name">{profile?.full_name || profile?.username}<span style={{ color: "var(--blue)" }}>✔</span></div>
            <div className="muted" style={{ fontSize: 13, margin: "2px 0 6px" }}>@{profile?.username}</div>
            {profile?.premium ? <span className="premium">👑 Premium Üye</span> : <span className="badge">Üye</span>}</div>
        </a>
        <div className="card wallet-box">
          <span style={{ fontSize: 38 }}>👛</span>
          <div className="grow"><div className="muted" style={{ fontSize: 14 }}>Cüzdan Bakiyeniz</div><div className="amt">{tl(profile?.balance)}</div></div>
          <a className="btn" href="#/cuzdan"><Icon n="plus" s={18} />Yükle</a>
        </div>
        <div className="card menu-list">
          {[["#/ilanlarim", "bag", "İlanlarım"], ["#/siparisler", "cart", "Siparişlerim"], ["#/favoriler", "heart", "Favorilerim"], ["#/cuzdan", "wallet", "Cüzdan Hareketleri"], ["#/profil", "gear", "Ayarlar"]]
            .map(([h, i, t]) => <a key={h} href={h}><Icon n={i} s={24} /><span className="grow">{t}</span><Icon n="chev" /></a>)}
          <a href="#/" onClick={() => sb.auth.signOut()} style={{ color: "var(--red)" }}><Icon n="logout" s={24} /><span className="grow">Çıkış Yap</span></a>
        </div>
      </div>
      <div className="card glow support-card">
        <div className="row"><span style={{ color: "var(--cyan)" }}><Icon n="support" s={36} /></span>
          <div className="grow"><b style={{ fontSize: 19 }}>Destek Ekibi</b><div style={{ color: "var(--cyan)", fontSize: 14 }}>7/24 Canlı Destek</div></div>
          <span className="online">Çevrimiçi</span></div>
        <a className="btn block mt" href="#/destek?yeni=1"><Icon n="chat" />Destek Talebi Oluştur</a>
      </div>
      <div className="mini-feats">
        <div className="card"><Icon n="shield" s={34} /><div>Güvenli Alışveriş</div></div>
        <div className="card"><Icon n="bolt" s={34} /><div>Hızlı Teslimat</div></div>
        <div className="card"><Icon n="hand" s={34} /><div>Alıcı Koruma</div></div>
      </div>
    </>
  );
}
