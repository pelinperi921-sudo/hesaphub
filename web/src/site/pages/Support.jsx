import { useState, useEffect, useRef } from "react";
import { sb, useQuery, useAuth, Icon, date, go, toast, Badge } from "../../lib.jsx";
import { Sidebar } from "./Listings.jsx";

export function Support({ query }) {
  const { user } = useAuth();
  const { data } = useQuery(() => sb.from("tickets").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }), [user.id]);
  const [open, setOpen] = useState(!!query.yeni);
  const [subject, setSubject] = useState(query.konu || "");
  const [body, setBody] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    const { data: t, error } = await sb.from("tickets").insert({ user_id: user.id, subject, order_id: Number(query.siparis) || null }).select().single();
    if (error) return toast(error.message, "err");
    await sb.from("ticket_messages").insert({ ticket_id: t.id, sender_id: user.id, body });
    toast("Destek talebiniz oluşturuldu"); go("/destek/" + t.id);
  };
  return (
    <div className="layout two"><Sidebar /><main>
      <div className="row between mb"><h2 style={{ margin: 0 }}>Destek Taleplerim</h2>
        <button className="btn" onClick={() => setOpen(!open)}><Icon n="plus" />Yeni Talep</button></div>
      {open && <form className="card glow pad mb" onSubmit={submit}>
        <label className="f"><span>Konu</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} required /></label>
        <label className="f"><span>Mesajınız</span><textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} required /></label>
        <button className="btn">Gönder</button>
      </form>}
      {!data ? <div className="spinner" /> : !data.length ? <div className="card empty">Henüz destek talebiniz yok</div> :
        <div className="card">{data.map((t) => (
          <a key={t.id} href={"#/destek/" + t.id} className="row" style={{ padding: 14, borderBottom: "1px solid #10234a" }}>
            <Icon n="chat" s={24} /><div className="grow"><b>{t.subject}</b><div className="muted" style={{ fontSize: 13 }}>#{t.id} · {date(t.updated_at)}</div></div><Badge s={t.status} />
          </a>))}</div>}
    </main></div>
  );
}

export function Chat({ ticketId, staff }) {
  const { user } = useAuth();
  const [msgs, setMsgs] = useState([]);
  const [body, setBody] = useState("");
  const end = useRef();
  useEffect(() => {
    sb.from("ticket_messages").select("*").eq("ticket_id", ticketId).order("created_at").then(({ data }) => setMsgs(data || []));
    const ch = sb.channel("t" + ticketId).on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_messages", filter: `ticket_id=eq.${ticketId}` },
      (p) => setMsgs((m) => m.some((x) => x.id === p.new.id) ? m : [...m, p.new])).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [ticketId]);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs]);
  const send = async (e) => {
    e.preventDefault(); if (!body.trim()) return;
    const { data, error } = await sb.from("ticket_messages").insert({ ticket_id: ticketId, sender_id: user.id, body, is_staff: !!staff }).select().single();
    if (error) return toast(error.message, "err");
    setMsgs((m) => [...m, data]); setBody("");
  };
  return (
    <>
      <div className="chat">
        {msgs.map((m) => <div key={m.id} className={"msg" + (m.is_staff === !!staff ? " me" : "")}>
          {m.is_staff && !staff && <b style={{ color: "var(--cyan)", fontSize: 13 }}>HesapHub Destek<br /></b>}{m.body}<small>{date(m.created_at)}</small></div>)}
        <div ref={end} />
      </div>
      <form className="row mt" onSubmit={send}>
        <input className="input grow" placeholder="Mesajınızı yazın..." value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn">Gönder</button>
      </form>
    </>
  );
}

export function TicketDetail({ id }) {
  const { data: t, reload } = useQuery(() => sb.from("tickets").select("*").eq("id", id).single(), [id]);
  if (!t) return <div className="spinner" />;
  const close = async () => { await sb.from("tickets").update({ status: "closed" }).eq("id", t.id); reload(); };
  return (
    <div className="layout two"><Sidebar /><main>
      <div className="card glow pad">
        <div className="row between wrap mb"><div><a href="#/destek" className="muted">‹ Taleplerim</a><h2 style={{ margin: "6px 0 0" }}>{t.subject}</h2></div>
          <div className="row"><Badge s={t.status} />{t.order_id && <a className="btn sm ghost" href={"#/siparis/" + t.order_id}>Sipariş #{t.order_id}</a>}
            {t.status !== "closed" && <button className="btn sm ghost" onClick={close}>Kapat</button>}</div></div>
        <Chat ticketId={t.id} />
      </div>
    </main></div>
  );
}

export function Notifications({ notif }) {
  useEffect(() => { notif.markAll(); /* eslint-disable-next-line */ }, []);
  return (
    <div className="layout two"><Sidebar /><main>
      <h2>Bildirimler</h2>
      <div className="card">{!notif.items.length ? <div className="empty">Bildirim yok</div> :
        notif.items.map((n) => <a key={n.id} href={n.link || "#/"} className={"notif" + (n.read ? "" : " new")}><b>{n.title}</b><span className="muted">{n.body}</span><br /><small>{date(n.created_at)}</small></a>)}</div>
    </main></div>
  );
}

export function About() {
  return (
    <div className="layout two"><Sidebar /><main>
      <div className="card glow pad desc">
        <h2>Hakkımızda</h2>
        HesapHub; PUBG Mobile, Call of Duty Mobile, Valorant ve sosyal medya hesaplarının güvenle alınıp satıldığı bir platformdur.
        {"\n\n"}• Ödemeler bakiye sistemiyle yapılır, kart bilgileriniz sitemizde saklanmaz.
        {"\n"}• Satın aldığınız hesabın bilgileri siparişler sayfanıza teslim edilir.
        {"\n"}• Sorun yaşarsanız 7/24 destek talebi açabilirsiniz.
        {"\n\n"}Not: Oyun hesaplarının alım satımı bazı oyun yapımcılarının kullanım koşullarına aykırı olabilir; satın alma öncesi ilgili oyunun kurallarını incelemenizi öneririz.
      </div>
    </main></div>
  );
}
