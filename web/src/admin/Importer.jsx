import { useState, useEffect } from "react";
import { sb, useQuery, useAuth, Icon, toast, go } from "../lib.jsx";

// Yer imi düğmesi: açık olan ilan sayfasından bilgileri toplar, admin panelinde taslak olarak açar.
const BOOKMARKLET = `javascript:(()=>{const q=s=>document.querySelector(s),m=n=>(q('meta[property="'+n+'"]')||q('meta[name="'+n+'"]'))?.content||'';
const t=(q('h1')?.innerText||m('og:title')||document.title).trim();
let d=['[class*=description]','[class*=aciklama]','[class*=detail] p','article'].map(s=>q(s)?.innerText||'').sort((a,b)=>b.length-a.length)[0]||m('og:description');
const txt=document.body.innerText,pm=txt.match(/(\\d{1,3}(?:[.\\s]\\d{3})*(?:,\\d{1,2})?)\\s*(?:₺|TL)/);
const im=[m('og:image'),...[...document.images].filter(i=>i.naturalWidth>=300&&i.naturalHeight>=200).map(i=>i.currentSrc||i.src)].filter((v,i,a)=>v&&!v.startsWith('data:')&&a.indexOf(v)===i).slice(0,5);
const o={t,d:(d||'').slice(0,4000),p:pm?pm[1]:'',i:im,u:location.href};
window.open('${location.origin}/admin/#/ice-aktar?d='+encodeURIComponent(JSON.stringify(o)),'_blank');})();`;

function parsePrice(s) {
  if (!s) return "";
  const t = s.replace(/\s/g, "");
  return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}$)/, "");
}

export default function Importer({ query }) {
  const { user } = useAuth();
  const { data: games } = useQuery(() => sb.from("games").select("*").eq("active", true).order("sort"));
  const [f, setF] = useState(null);
  const [markup, setMarkup] = useState(() => localStorage.getItem("hh_markup") || "10");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!query.d) return setF(null);
    try {
      const o = JSON.parse(query.d);
      const base = Number(parsePrice(o.p)) || "";
      setF({ title: o.t || "", description: o.d || "", base, images: (o.i || []).slice(0, 5), url: o.u, game_id: "", tags: "" });
    } catch { toast("Veri okunamadı", "err"); }
  }, [query.d]);

  useEffect(() => {
    if (!f || f.game_id || !games) return;
    const low = (f.title + " " + f.url).toLowerCase().replace(/-/g, " ");
    const g = games.find((g) => g.keywords.some((k) => low.includes(k)));
    if (g) setF((x) => ({ ...x, game_id: g.id }));
  }, [games, f]);

  if (!f) return (
    <>
      <h2>İlan İçe Aktar</h2>
      <div className="card glow pad desc">
        <b style={{ fontSize: 18 }}>1. Kurulum (bir kere)</b>{"\n"}
        Aşağıdaki mavi düğmeyi tarayıcının <b>yer imleri çubuğuna sürükle</b>. Telefonda: düğmeye uzun bas, bağlantıyı kopyala, yeni bir yer imi oluştur ve adresine yapıştır.
        {"\n\n"}
        <a className="btn" href={BOOKMARKLET} onClick={(e) => { e.preventDefault(); toast("Bu düğmeyi yer imleri çubuğuna sürükleyin"); }}>⚡ HesapHub'a Ekle</a>
        {"\n\n"}<b style={{ fontSize: 18 }}>2. Kullanım</b>{"\n"}
        Kabasakal, İtemSatış vb. sitede beğendiğin ilanı aç → yer imindeki <b>⚡ HesapHub'a Ekle</b>'ye bas → bu panelde bilgileri dolu bir form açılır → fiyatı kontrol et → <b>Yayınla</b>.
        {"\n\n"}<button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(BOOKMARKLET).then(() => toast("Kopyalandı"))}>Kodu kopyala (telefon için)</button>
      </div>
    </>
  );

  const price = f.base ? Math.round(Number(f.base) * (1 + Number(markup || 0) / 100) * 100) / 100 : "";
  const publish = async () => {
    if (!f.title || !price) return toast("Başlık ve fiyat gerekli", "err");
    setBusy(true);
    const { data: ex } = await sb.from("listings").select("id").eq("source_url", f.url).maybeSingle();
    if (ex) { setBusy(false); return toast("Bu ilan zaten eklenmiş (#" + ex.id + ")", "err"); }
    const { data, error } = await sb.from("listings").insert({
      title: f.title.slice(0, 200), description: f.description, price, game_id: Number(f.game_id) || null,
      images: f.images.slice(0, 5), tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5),
      seller_id: user.id, status: "pending",
    }).select("id").single();
    if (!error) await sb.from("listings").update({ status: "active", seller_id: null, source_url: f.url }).eq("id", data.id);
    setBusy(false);
    if (error) return toast(error.message, "err");
    localStorage.setItem("hh_markup", markup);
    toast("Yayınlandı ✅ #" + data.id);
    go("/ice-aktar");
  };
  return (
    <>
      <h2>İçe Aktarılan İlan</h2>
      <div className="card glow pad" style={{ maxWidth: 820 }}>
        <p className="muted" style={{ marginTop: 0 }}>Kaynak: <a href={f.url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan)" }}>{f.url}</a></p>
        <label className="f"><span>Başlık</span><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <div className="row wrap">
          <label className="f grow"><span>Oyun</span><select className="input" value={f.game_id} onChange={(e) => setF({ ...f, game_id: e.target.value })}>
            <option value="">Seçin</option>{(games || []).map((g) => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}</select></label>
          <label className="f"><span>Kaynak fiyat (₺)</span><input className="input" type="number" style={{ width: 140 }} value={f.base} onChange={(e) => setF({ ...f, base: e.target.value })} /></label>
          <label className="f"><span>Kâr %</span><input className="input" type="number" style={{ width: 90 }} value={markup} onChange={(e) => setMarkup(e.target.value)} /></label>
          <div className="f"><span className="muted" style={{ fontSize: 13 }}>Satış fiyatı</span><div className="price">{price ? "₺" + price.toLocaleString("tr-TR") : "—"}</div></div>
        </div>
        <label className="f"><span>Etiketler (virgülle)</span><input className="input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="Lv.88, Destansı" /></label>
        <label className="f"><span>Açıklama</span><textarea className="input" style={{ minHeight: 160 }} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <label className="f"><span>Resimler ({f.images.length}/5) — kaldırmak için üzerine tıkla</span></label>
        <div className="row wrap mb">{f.images.map((u) => <img key={u} src={u} alt="" referrerPolicy="no-referrer" title="Kaldır"
          style={{ width: 120, height: 84, objectFit: "cover", borderRadius: 8, cursor: "pointer" }} onClick={() => setF({ ...f, images: f.images.filter((x) => x !== u) })} />)}</div>
        <div className="row"><button className="btn green" onClick={publish} disabled={busy}><Icon n="check" />{busy ? "Yayınlanıyor..." : "Yayınla"}</button>
          <button className="btn ghost" onClick={() => go("/ice-aktar")}>Vazgeç</button></div>
      </div>
    </>
  );
}
