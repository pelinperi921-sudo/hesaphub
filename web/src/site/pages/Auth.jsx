import { useState } from "react";
import { sb, go, toast } from "../../lib.jsx";

const redirect = () => location.origin + location.pathname;

function Shell({ title, sub, children }) {
  return (
    <div className="center-page">
      <div className="card glow auth">
        <div className="logo" style={{ textAlign: "center" }}><img src="/img/logo.png" alt="HesapHub" /></div>
        <h2 style={{ textAlign: "center" }}>{title}</h2>
        {sub && <p className="muted" style={{ textAlign: "center", marginTop: -4 }}>{sub}</p>}
        {children}
      </div>
    </div>
  );
}

function GoogleBtn() {
  const google = () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirect() } });
  return (
    <button className="btn block google" onClick={google} type="button">
      <svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      Google (Gmail) ile devam et
    </button>
  );
}

export function Login({ next }) {
  const [id, setId] = useState(""); const [pw, setPw] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    let email = id.trim();
    if (!email.includes("@")) {
      const { data } = await sb.rpc("email_for_username", { uname: email });
      if (!data) { setBusy(false); return toast("Kullanıcı bulunamadı", "err"); }
      email = data;
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    setBusy(false);
    if (error) return toast(error.message.includes("confirm") ? "E-postanızı doğrulayın (gelen kutunuza bakın)" : "Kullanıcı adı/e-posta veya şifre hatalı", "err");
    toast("Hoş geldiniz!"); go(next || "/");
  };
  return (
    <Shell title="Giriş Yap" sub="Hesabına giriş yap, alışverişe devam et">
      <GoogleBtn />
      <div className="or">veya</div>
      <form onSubmit={submit}>
        <label className="f"><span>Kullanıcı adı veya e-posta</span><input className="input" value={id} onChange={(e) => setId(e.target.value)} required autoComplete="username" /></label>
        <label className="f"><span>Şifre</span><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></label>
        <div className="row between mb"><span /><a href="#/sifremi-unuttum" style={{ color: "var(--cyan)", fontSize: 14 }}>Şifremi unuttum</a></div>
        <button className="btn block" disabled={busy}>{busy ? "Giriş yapılıyor..." : "Giriş Yap"}</button>
      </form>
      <p className="muted" style={{ textAlign: "center" }}>Hesabın yok mu? <a href="#/kayit" style={{ color: "var(--cyan)" }}>Kayıt ol</a></p>
    </Shell>
  );
}

export function Register() {
  const [f, setF] = useState({ username: "", email: "", password: "", password2: "", terms: false });
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(f.username)) return toast("Kullanıcı adı 3-20 karakter; harf, rakam, _ ve . olabilir", "err");
    if (f.password.length < 8) return toast("Şifre en az 8 karakter olmalı", "err");
    if (f.password !== f.password2) return toast("Şifreler eşleşmiyor", "err");
    setBusy(true);
    const { data: taken } = await sb.from("profiles").select("id").ilike("username", f.username).maybeSingle();
    if (taken) { setBusy(false); return toast("Bu kullanıcı adı alınmış", "err"); }
    const { error } = await sb.auth.signUp({ email: f.email, password: f.password,
      options: { data: { username: f.username, full_name: f.username }, emailRedirectTo: redirect() } });
    setBusy(false);
    if (error) return toast(error.message, "err");
    setDone(true);
  };
  if (done) return <Shell title="E-postanı kontrol et 📩" sub={`${f.email} adresine bir doğrulama bağlantısı gönderdik. Bağlantıya tıklayınca hesabın aktif olur.`}><a className="btn block" href="#/giris">Girişe dön</a></Shell>;
  return (
    <Shell title="Kayıt Ol" sub="Ücretsiz hesap oluştur">
      <GoogleBtn />
      <div className="or">veya e-posta ile</div>
      <form onSubmit={submit}>
        <label className="f"><span>Kullanıcı adı</span><input className="input" value={f.username} onChange={set("username")} required /></label>
        <label className="f"><span>E-posta (Gmail)</span><input className="input" type="email" value={f.email} onChange={set("email")} required autoComplete="email" /></label>
        <label className="f"><span>Şifre</span><input className="input" type="password" value={f.password} onChange={set("password")} required autoComplete="new-password" /></label>
        <label className="f"><span>Şifre tekrar</span><input className="input" type="password" value={f.password2} onChange={set("password2")} required autoComplete="new-password" /></label>
        <label className="row mb" style={{ fontSize: 14 }}><input type="checkbox" checked={f.terms} onChange={set("terms")} required /> Kullanım koşullarını ve gizlilik politikasını kabul ediyorum</label>
        <button className="btn block" disabled={busy}>{busy ? "Kaydediliyor..." : "Kayıt Ol"}</button>
      </form>
      <p className="muted" style={{ textAlign: "center" }}>Zaten üye misin? <a href="#/giris" style={{ color: "var(--cyan)" }}>Giriş yap</a></p>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect() + "?reset=1" });
    setBusy(false);
    if (error) return toast(error.message, "err");
    setSent(true);
  };
  if (sent) return <Shell title="E-posta gönderildi 📩" sub="Şifre sıfırlama bağlantısı e-postana gönderildi. Gelen kutunu (ve spam klasörünü) kontrol et."><a className="btn block" href="#/giris">Girişe dön</a></Shell>;
  return (
    <Shell title="Şifremi Unuttum" sub="E-postanı yaz, sana sıfırlama bağlantısı gönderelim">
      <form onSubmit={submit}>
        <label className="f"><span>E-posta</span><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <button className="btn block" disabled={busy}>Sıfırlama Bağlantısı Gönder</button>
      </form>
      <p style={{ textAlign: "center" }}><a href="#/giris" style={{ color: "var(--cyan)" }}>Girişe dön</a></p>
    </Shell>
  );
}

export function ResetPassword() {
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8) return toast("Şifre en az 8 karakter olmalı", "err");
    if (pw !== pw2) return toast("Şifreler eşleşmiyor", "err");
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return toast(error.message, "err");
    toast("Şifreniz güncellendi"); go("/");
  };
  return (
    <Shell title="Yeni Şifre Belirle">
      <form onSubmit={submit}>
        <label className="f"><span>Yeni şifre</span><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" /></label>
        <label className="f"><span>Yeni şifre tekrar</span><input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required autoComplete="new-password" /></label>
        <button className="btn block">Şifreyi Kaydet</button>
      </form>
    </Shell>
  );
}
