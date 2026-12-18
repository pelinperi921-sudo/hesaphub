"""HesapHub ilan botu.

Admin panelindeki "Kaynaklar" (siteler) ve "Oyunlar" tablolarını okur,
her aktif sitenin liste sayfalarını tarar, başlığında aktif oyunların
anahtar kelimelerinden biri geçen ilanları çeker (başlık, açıklama,
fiyat, en fazla 5 resim) ve veritabanına ekler / günceller.
Kaynakta artık görünmeyen ilanlar "hidden" yapılır.

Ortam değişkenleri: SUPABASE_URL, SUPABASE_SERVICE_KEY
İsteğe bağlı: PRICE_MARKUP (ör. 1.10 = %10 kâr eklenir)
"""
import os, re, sys, time, json
from datetime import datetime, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

SB_URL = os.environ["SUPABASE_URL"].rstrip("/")
SB_KEY = os.environ["SUPABASE_SERVICE_KEY"]
MARKUP = float(os.environ.get("PRICE_MARKUP", "1") or 1)
DETAIL_LIMIT = int(os.environ.get("DETAIL_LIMIT", "60"))  # kaynak başına detay sayfası

HDR = {"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}", "Content-Type": "application/json"}
WEB = requests.Session()
WEB.headers.update({
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 HesapHubBot",
    "Accept-Language": "tr-TR,tr;q=0.9",
})


def sb(method, path, **kw):
    r = requests.request(method, f"{SB_URL}/rest/v1/{path}", headers={**HDR, **kw.pop("headers", {})}, timeout=30, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path}: {r.status_code} {r.text[:300]}")
    return r.json() if r.text else None


def parse_price(text):
    if not text:
        return None
    t = re.sub(r"[^\d,\.]", "", text)
    if not t:
        return None
    # Türk biçimi: 1.234,56
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    elif t.count(".") > 1 or re.search(r"\.\d{3}$", t):
        t = t.replace(".", "")
    try:
        return round(float(t), 2)
    except ValueError:
        return None


def img_src(tag, base):
    for attr in ("data-src", "data-lazy-src", "src", "data-original"):
        v = tag.get(attr)
        if v and not v.startswith("data:"):
            return urljoin(base, v)
    srcset = tag.get("srcset")
    if srcset:
        return urljoin(base, srcset.split(",")[-1].strip().split(" ")[0])
    return None


def match_game(title, games):
    low = title.lower().replace("İ", "i").replace("ı", "i")
    for g in games:
        for kw in g["keywords"] or [g["name"]]:
            if kw.lower() in low:
                return g
    return None


def fetch(url):
    r = WEB.get(url, timeout=25)
    r.raise_for_status()
    return BeautifulSoup(r.text, "html.parser")


def scrape_list(src, games):
    sel = src["selectors"] or {}
    found = {}
    for tmpl in src["list_urls"]:
        pages = range(1, (src.get("max_pages") or 1) + 1) if "{page}" in tmpl else [1]
        for p in pages:
            url = tmpl.replace("{page}", str(p))
            try:
                soup = fetch(url)
            except Exception as e:
                print(f"  ! {url}: {e}")
                break
            items = soup.select(sel.get("item") or "a:has(h3), a:has(h2), a:has(h4)")
            if not items:
                break
            for it in items:
                link = it if it.name == "a" else it.find("a")
                if not link or not link.get("href"):
                    continue
                href = urljoin(url, link["href"])
                t = it.select_one(sel.get("title") or "h3, h2, h4")
                title = (t.get_text(" ", strip=True) if t else link.get_text(" ", strip=True))[:200]
                if not title:
                    continue
                game = match_game(title, games) or match_game(href.replace("-", " "), games)
                if not game:
                    continue
                pr = it.select_one(sel["price"]) if sel.get("price") else None
                price = parse_price(pr.get_text() if pr else "")
                if price is None:  # yedek: kart metninde "1.234,56 ₺" / "TL" ara
                    m = re.findall(r"(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?)\s*(?:₺|TL)", it.get_text(" ", strip=True))
                    price = parse_price(m[-1]) if m else None
                if price is None:
                    continue
                im = it.select_one(sel.get("image") or "img")
                found[href] = {
                    "title": title, "price": price, "game_id": game["id"],
                    "images": [x for x in [img_src(im, url) if im else None] if x],
                }
            time.sleep(1.5)
    return found


def enrich(href, data, sel):
    try:
        soup = fetch(href)
    except Exception as e:
        print(f"  ! detay {href}: {e}")
        return
    d = soup.select_one(sel.get("detail_description", "[class*=description]"))
    if d:
        data["description"] = d.get_text("\n", strip=True)[:4000]
    imgs = []
    for im in soup.select(sel.get("detail_images", "[class*=gallery] img")):
        s = img_src(im, href)
        if s and s not in imgs:
            imgs.append(s)
    if not imgs:
        og = soup.find("meta", property="og:image")
        if og and og.get("content"):
            imgs.append(urljoin(href, og["content"]))
    if imgs:
        data["images"] = imgs[:5]


def run_source(src, games):
    print(f"> {src['name']}")
    found = scrape_list(src, games)
    existing = {r["source_url"]: r for r in sb("GET", f"listings?source_id=eq.{src['id']}&select=id,source_url,status,description")}
    new_rows, n_detail = [], 0
    for href, d in found.items():
        row = {"title": d["title"], "price": round(d["price"] * MARKUP, 2), "game_id": d["game_id"],
               "source_id": src["id"], "source_url": href, "updated_at": datetime.now(timezone.utc).isoformat()}
        old = existing.get(href)
        if not old or not old.get("description"):
            if n_detail < DETAIL_LIMIT:
                enrich(href, d, src["selectors"] or {})
                n_detail += 1
                time.sleep(1.5)
            row["description"] = d.get("description")
            row["images"] = (d.get("images") or [])[:5]
        if old:
            if old["status"] == "sold":
                continue
            row["status"] = "active"
            sb("PATCH", f"listings?id=eq.{old['id']}", json=row)
        else:
            row.setdefault("images", (d.get("images") or [])[:5])
            row["status"] = "active"
            new_rows.append(row)
    if new_rows:
        sb("POST", "listings", json=new_rows, headers={"Prefer": "return=minimal"})
    gone = [r["id"] for u, r in existing.items() if u not in found and r["status"] == "active"]
    if gone and found:  # site hiç yanıt vermediyse ilanları gizleme
        sb("PATCH", f"listings?id=in.({','.join(map(str, gone))})", json={"status": "hidden"})
    print(f"  {len(found)} ilan bulundu, {len(new_rows)} yeni, {len(gone)} kaldırıldı")
    return len(found)


def main():
    games = sb("GET", "games?active=eq.true&select=id,name,keywords")
    sources = sb("GET", "sources?active=eq.true&select=*")
    only = sys.argv[1] if len(sys.argv) > 1 else None
    for src in sources:
        if only and str(src["id"]) != only:
            continue
        status, count = "ok", 0
        try:
            count = run_source(src, games)
            if count == 0:
                status = "0 ilan — seçicileri kontrol edin"
        except Exception as e:
            status = f"hata: {e}"[:300]
            print("  !", status)
        sb("PATCH", f"sources?id=eq.{src['id']}",
           json={"last_run": datetime.now(timezone.utc).isoformat(), "last_status": status, "last_count": count})


if __name__ == "__main__":
    main()
