"""HESAPHUB SMART IMPORTER – Tarayıcı motoru (Playwright + Chromium).

Bu dosya hem Windows paneli hem de GitHub Actions tarafından kullanılır.

Güvenlik kuralları (kodla uygulanır):
  * Kaynak için izin doğrulanmadıysa veya geçici erişim süresi dışındaysa hiçbir sayfa açılmaz.
  * Cloudflare / CAPTCHA / 403 / 429 gibi bir engel görülürse aktarım DURUR ve engel türü bildirilir.
  * Engeli aşmak için hiçbir yöntem (CAPTCHA çözme, proxy rotasyonu, parmak izi sahteciliği,
    gizlenme eklentisi) kullanılmaz. Tarayıcı kendi gerçek kimliğiyle çalışır.
  * Site sahibinin verdiği yetkili oturum (kayıtlı giriş) veya erişim başlığı (token) kullanılabilir.
"""
import hashlib
import re
import time
from datetime import datetime
from urllib.parse import urljoin

from playwright.sync_api import TimeoutError as PWTimeout
from playwright.sync_api import sync_playwright


class Blocked(Exception):
    def __init__(self, kind, url):
        super().__init__(f"{kind} ({url})")
        self.kind, self.url = kind, url


class PermissionMissing(Exception):
    pass


class Stopped(Exception):
    pass


# ---------------------------------------------------------------- izin kontrolü
def _parse_dt(v):
    if not v:
        return None
    if isinstance(v, datetime):
        d = v
    else:
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    return d if d.tzinfo else d.astimezone()


def check_permission(src):
    if not src.get("permission_verified"):
        raise PermissionMissing(
            "Bu kaynak için site sahibinin izni doğrulanmadı. Panelde 'İzin doğrulandı' "
            "işaretlenmeden aktarım yapılmaz.")
    now = datetime.now().astimezone()
    af, au = _parse_dt(src.get("access_from")), _parse_dt(src.get("access_until"))
    if af and now < af:
        raise PermissionMissing(f"Geçici erişim izni henüz başlamadı ({af:%d.%m.%Y %H:%M}).")
    if au and now > au:
        raise PermissionMissing(f"Geçici erişim izninin süresi doldu ({au:%d.%m.%Y %H:%M}).")


# ---------------------------------------------------------------- engel tespiti
CF_MARKERS = ("challenges.cloudflare.com", "cf_chl_", "cf-challenge", "/cdn-cgi/challenge-platform")
CF_TITLES = ("just a moment", "attention required", "bir dakika", "checking your browser",
             "ddos-guard", "access denied", "erişim engellendi")
CAPTCHA_FRAMES = ("recaptcha", "hcaptcha", "turnstile", "captcha")


def detect_block(page, resp, deep=False):
    """Engel varsa türünü döndürür, yoksa None. deep=True: sayfada ilan bulunamadığında
    CAPTCHA çerçevelerine de bakılır (normal sayfalardaki görünmez CAPTCHA'lar yanlış alarm vermesin)."""
    status = resp.status if resp else 0
    try:
        title = (page.title() or "").lower()
        html = page.content()[:300_000]
    except Exception:
        title, html = "", ""
    if any(t in title for t in CF_TITLES) or any(m in html for m in CF_MARKERS):
        return "Cloudflare / bot doğrulaması"
    if status in (401, 403):
        return f"Erişim reddedildi (HTTP {status})"
    if status == 429:
        return "Hız sınırı aşıldı (HTTP 429)"
    if status in (503, 520, 521, 522):
        return f"Sunucu erişimi engelledi (HTTP {status})"
    if deep:
        for f in page.frames:
            if any(c in (f.url or "").lower() for c in CAPTCHA_FRAMES):
                return "CAPTCHA doğrulaması"
        if re.search(r"captcha|robot olmadığınızı|i'm not a robot", html, re.I):
            return "CAPTCHA doğrulaması"
    return None


# ---------------------------------------------------------------- yardımcılar
def parse_price(text):
    if not text:
        return None
    t = re.sub(r"[^\d,\.]", "", str(text))
    if not t:
        return None
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    elif t.count(".") > 1 or re.search(r"\.\d{3}$", t):
        t = t.replace(".", "")
    try:
        v = round(float(t), 2)
        return v if v > 0 else None
    except ValueError:
        return None


PRICE_RE = re.compile(r"(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:₺|TL)", re.I)


def price_from_text(text):
    m = PRICE_RE.findall(text or "")
    return parse_price(m[-1]) if m else None


def content_hash(d):
    raw = f"{d.get('title')}|{d.get('price')}|{(d.get('description') or '')[:800]}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


EXTRACT_JS = """
(sel) => {
  const items = [...document.querySelectorAll(sel.item || 'a:has(h3), a:has(h2), a:has(h4)')];
  const pick = (im) => !im ? '' : (im.dataset.src || im.dataset.lazySrc || im.dataset.original
                     || im.currentSrc || im.src || '');
  return items.map((it) => {
    const a = it.tagName === 'A' ? it : it.querySelector(sel.link || 'a');
    const t = it.querySelector(sel.title || 'h3, h2, h4');
    const p = sel.price ? it.querySelector(sel.price) : null;
    const im = it.querySelector(sel.image || 'img');
    return {
      href: a ? a.href : '',
      title: ((t ? t.innerText : (a ? a.innerText : '')) || '').trim(),
      price: p ? p.innerText : '',
      text: it.innerText || '',
      img: pick(im),
    };
  });
}
"""

DETAIL_JS = """
(sel) => {
  const first = (list) => { for (const s of list) { const e = s && document.querySelector(s); if (e && e.innerText.trim()) return e; } return null; };
  const d = first([sel.detail_description, '[itemprop=description]', '[class*=description]', '[class*=aciklama]', '[class*=detail] [class*=content]', 'article']);
  const meta = document.querySelector('meta[name=description]');
  const og = document.querySelector('meta[property="og:image"]');
  const imgs = [...document.querySelectorAll(sel.detail_images || '[class*=gallery] img, [class*=slider] img, [class*=swiper] img, [class*=carousel] img')]
      .map((im) => im.dataset.src || im.dataset.lazySrc || im.currentSrc || im.src).filter((s) => s && !s.startsWith('data:'));
  let cat = '';
  const c = sel.detail_category && document.querySelector(sel.detail_category);
  if (c) cat = c.innerText.trim();
  else { const bc = [...document.querySelectorAll('[class*=breadcrumb] a, nav[aria-label*=breadcrumb] a')]; if (bc.length > 1) cat = bc[bc.length - 1].innerText.trim(); }
  return {
    description: d ? d.innerText.trim() : (meta ? meta.content : ''),
    images: [...new Set(imgs)],
    og: og ? og.content : '',
    category: cat,
  };
}
"""


# ---------------------------------------------------------------- tarayıcı
def open_context(p, *, headless=True, user_data_dir=None, use_chrome=False,
                 storage_state=None, extra_headers=None):
    kw = {"headless": headless, "locale": "tr-TR"}
    if use_chrome:
        kw["channel"] = "chrome"
    if user_data_dir:  # kalıcı, yetkili Chrome oturumu (Windows paneli)
        ctx = p.chromium.launch_persistent_context(user_data_dir, **kw)
        browser = None
    else:  # GitHub: kayıtlı oturum dosyası (storage_state) ile
        browser = p.chromium.launch(headless=headless, **({"channel": "chrome"} if use_chrome else {}))
        ctx = browser.new_context(locale="tr-TR", storage_state=storage_state or None)
    if extra_headers:  # site sahibinin verdiği erişim başlığı / token
        ctx.set_extra_http_headers(extra_headers)
    ctx.set_default_timeout(45_000)
    return ctx, browser


def _goto(page, url):
    resp = page.goto(url, wait_until="domcontentloaded")
    try:
        page.wait_for_load_state("networkidle", timeout=12_000)
    except PWTimeout:
        pass
    return resp


def _check_stop(stop):
    if stop is not None and stop.is_set():
        raise Stopped("Aktarım yönetici tarafından durduruldu.")


def scrape_lists(page, src, stop, log):
    sel = src.get("selectors") or {}
    delay = float(src.get("delay_sec") or 3)
    max_pages = int(src.get("max_pages") or 1)
    images_ok = bool(src.get("images_allowed"))
    found, complete = {}, True
    for tmpl in src.get("list_urls") or [src["base_url"]]:
        url = tmpl.replace("{page}", "1")
        for i in range(1, max_pages + 1):
            _check_stop(stop)
            if "{page}" in tmpl:
                url = tmpl.replace("{page}", str(i))
            resp = _goto(page, url)
            kind = detect_block(page, resp)
            if kind:
                raise Blocked(kind, url)
            items = page.evaluate(EXTRACT_JS, sel)
            if not items:
                kind = detect_block(page, resp, deep=True)
                if kind:
                    raise Blocked(kind, url)
                if i == 1:
                    log(f"  ! {url}: ilan kartı bulunamadı (seçicileri kontrol edin)")
                    complete = False
                break
            added = 0
            for it in items:
                href = (it.get("href") or "").split("#")[0]
                title = re.sub(r"\s+", " ", it.get("title") or "")[:200]
                if not href or not title or href in found:
                    continue
                price = parse_price(it.get("price")) or price_from_text(it.get("text"))
                if price is None:
                    continue
                img = it.get("img")
                found[href] = {
                    "title": title, "price": price, "category": src.get("category") or "",
                    "images": [urljoin(url, img)] if (img and images_ok and not img.startswith("data:")) else [],
                    "description": "",
                }
                added += 1
            log(f"  sayfa {i}: {added} ilan")
            if added == 0:
                break
            if "{page}" not in tmpl:
                nxt = sel.get("next") and page.query_selector(sel["next"])
                href = nxt.get_attribute("href") if nxt else None
                if not href:
                    break
                url = urljoin(url, href)
            time.sleep(delay)
    return found, complete


def enrich(page, href, d, src):
    resp = _goto(page, href)
    kind = detect_block(page, resp)
    if kind:
        raise Blocked(kind, href)
    info = page.evaluate(DETAIL_JS, src.get("selectors") or {})
    d["description"] = (info.get("description") or "")[:4000]
    if info.get("category") and not src.get("category"):
        d["category"] = info["category"][:80]
    if src.get("images_allowed"):
        imgs = [urljoin(href, s) for s in info.get("images") or []]
        if not imgs and info.get("og"):
            imgs = [urljoin(href, info["og"])]
        if imgs:
            d["images"] = imgs[:5]


# ---------------------------------------------------------------- ana akış
def run_source(src, store, *, stop=None, log=print, headless=True, user_data_dir=None,
               use_chrome=False, storage_state=None, extra_headers=None, detail_limit=60, accept=None):
    """Bir kaynak siteyi tarar, sonuçları store üzerinden kaydeder. İstatistik sözlüğü döndürür.

    store şu metotları sağlamalı:
      existing(src) -> {url: {"id","status","source_price","hash","description"}}
      insert(src, url, data, hash)          # yeni ilan -> ONAY BEKLİYOR
      update(src, old, data, hash, price_changed)
      mark_removed(src, olds)
      is_removed(old) -> bool
      notify(level, message)
    """
    stats = {"found": 0, "new": 0, "updated": 0, "duplicates": 0, "failed": 0, "removed": 0}
    check_permission(src)
    with sync_playwright() as p:
        ctx, browser = open_context(p, headless=headless, user_data_dir=user_data_dir,
                                    use_chrome=use_chrome, storage_state=storage_state,
                                    extra_headers=extra_headers)
        try:
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            found, complete = scrape_lists(page, src, stop, log)
            if accept:  # ör. yalnızca tanımlı oyunlara ait ilanlar
                found = {h: d for h, d in found.items() if accept(h, d)}
            stats["found"] = len(found)
            existing = store.existing(src)
            n = 0
            for href, d in found.items():
                old = existing.get(href)
                if (not old or not old.get("description")) and n < detail_limit:
                    _check_stop(stop)
                    try:
                        enrich(page, href, d, src)
                    except Blocked:
                        raise
                    except Exception as e:  # tek ilan hatası tüm aktarımı bozmaz
                        stats["failed"] += 1
                        log(f"  ! detay alınamadı {href}: {e}")
                    n += 1
                    time.sleep(float(src.get("delay_sec") or 3))
                if old and not d.get("description"):
                    d["description"] = old.get("description") or ""
                h = content_hash(d)
                if not old:
                    store.insert(src, href, d, h)
                    stats["new"] += 1
                    continue
                stats["duplicates"] += 1  # aynı ilan ikinci kez aktarılmaz
                price_changed = old.get("source_price") is not None and \
                    abs(float(old["source_price"]) - d["price"]) > 0.009
                if price_changed:
                    store.notify("warn", f"Fiyat değişti: {d['title']} "
                                         f"{old['source_price']} → {d['price']} ₺")
                if price_changed or old.get("hash") != h or store.is_removed(old):
                    store.update(src, old, d, h, price_changed)
                    stats["updated"] += 1
            gone = [o for u, o in existing.items() if u not in found and not store.is_removed(o)]
            if gone and found and complete:
                store.mark_removed(src, gone)
                stats["removed"] = len(gone)
                store.notify("info", f"{src['name']}: {len(gone)} ilan kaynakta artık yok, "
                                     "'kaldırıldı' olarak işaretlendi.")
        finally:
            ctx.close()
            if browser:
                browser.close()
    return stats


def save_login_session(url, user_data_dir, use_chrome=False, out_file=None, wait_closed=True):
    """Görünür tarayıcı açar; yönetici siteye KENDİSİ giriş yapar, pencereyi kapatınca
    oturum kaydedilir. İsterseniz storage_state dosyası (GitHub için) da çıkarılır."""
    with sync_playwright() as p:
        ctx, _ = open_context(p, headless=False, user_data_dir=user_data_dir, use_chrome=use_chrome)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(url)
        if wait_closed:
            try:
                page.wait_for_event("close", timeout=0)
            except Exception:
                pass
        if out_file:
            ctx.storage_state(path=out_file)
        ctx.close()
