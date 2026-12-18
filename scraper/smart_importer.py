"""HESAPHUB SMART IMPORTER – GitHub Actions sürümü (Playwright + Chromium).

Supabase'deki aktif kaynakları tarar. Yeni ilanlar "pending" (onay bekliyor) olarak eklenir,
yönetici panelden onaylamadan yayınlanmaz. Engel görülürse o kaynak durdurulur ve adminlere
bildirim gider.

Ortam değişkenleri:
  SUPABASE_URL, SUPABASE_SERVICE_KEY   (zorunlu)
  PRICE_MARKUP     fiyat çarpanı, ör. 1.10 (isteğe bağlı)
  SESSION_STATES   {"<kaynak_id>": <Windows panelinden çıkarılan oturum JSON'u>} (isteğe bağlı)
  ACCESS_HEADERS   {"<kaynak_id>": {"X-Access-Token": "..."}}  site sahibinin verdiği erişim başlığı
"""
import json
import os
import sys
import traceback
from datetime import datetime, timezone

import requests

from engine import Blocked, PermissionMissing, run_source

SB_URL = os.environ["SUPABASE_URL"].rstrip("/")
SB_KEY = os.environ["SUPABASE_SERVICE_KEY"]
MARKUP = float(os.environ.get("PRICE_MARKUP", "1") or 1)
SESSIONS = json.loads(os.environ.get("SESSION_STATES") or "{}")
HEADERS = json.loads(os.environ.get("ACCESS_HEADERS") or "{}")
HDR = {"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}", "Content-Type": "application/json"}


def iso():
    return datetime.now(timezone.utc).isoformat()


def sb(method, path, **kw):
    r = requests.request(method, f"{SB_URL}/rest/v1/{path}", headers={**HDR, **kw.pop("headers", {})},
                         timeout=30, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path}: {r.status_code} {r.text[:300]}")
    return r.json() if r.text else None


def admin_notify(title, body, link="#/ilanlar"):
    try:
        sb("POST", "notifications", json={"for_admin": True, "title": title, "body": body[:500], "link": link},
           headers={"Prefer": "return=minimal"})
    except Exception as e:  # noqa
        print("  ! bildirim gönderilemedi:", e)


def match_game(text, games):
    low = text.lower().replace("İ", "i").replace("ı", "i")
    for g in games:
        for kw in g.get("keywords") or [g["name"]]:
            if kw.lower() in low:
                return g
    return None


class SupabaseStore:
    def __init__(self, src, games):
        self.src, self.games = src, games

    def existing(self, src):
        rows = sb("GET", f"listings?source_id=eq.{src['id']}"
                         "&select=id,source_url,status,source_price,price,content_hash,description,source_status")
        return {r["source_url"]: {"id": r["id"], "status": r["status"],
                                  "source_price": r["source_price"] if r["source_price"] is not None
                                  else (float(r["price"]) / MARKUP if r["price"] is not None else None),
                                  "hash": r["content_hash"], "description": r["description"],
                                  "source_status": r["source_status"]} for r in rows}

    def _game(self, url, d):
        g = match_game(f"{d['title']} {d.get('category', '')} {url.replace('-', ' ')}", self.games)
        return g["id"] if g else None

    def insert(self, src, url, d, h):
        sb("POST", "listings", headers={"Prefer": "return=minimal"}, json={
            "title": d["title"], "description": d.get("description") or "",
            "price": round(d["price"] * MARKUP, 2), "source_price": d["price"],
            "images": (d.get("images") or [])[:5], "game_id": self._game(url, d),
            "source_id": src["id"], "source_url": url, "status": "pending",
            "content_hash": h, "last_checked": iso(), "updated_at": iso()})

    def update(self, src, old, d, h, price_changed):
        row = {"title": d["title"], "price": round(d["price"] * MARKUP, 2), "source_price": d["price"],
               "content_hash": h, "last_checked": iso(), "updated_at": iso(), "source_status": None}
        if d.get("description"):
            row["description"] = d["description"]
        if d.get("images"):
            row["images"] = d["images"][:5]
        if price_changed:
            row["old_price"] = round(float(old["source_price"]) * MARKUP, 2)
            row["price_changed"] = True
        if old.get("source_status") == "removed" and old["status"] != "sold":
            row["status"] = "pending"  # kaynakta geri geldi -> yeniden onaya
        sb("PATCH", f"listings?id=eq.{old['id']}", json=row)

    def mark_removed(self, src, olds):
        ids = ",".join(str(o["id"]) for o in olds)
        sb("PATCH", f"listings?id=in.({ids})&status=neq.sold",
           json={"status": "hidden", "source_status": "removed", "last_checked": iso()})

    def is_removed(self, old):
        return old.get("source_status") == "removed"

    def notify(self, level, message):
        if level in ("warn", "error") or "kaldırıldı" in message:
            admin_notify(f"İlan aktarımı · {self.src['name']}", message)


def main():
    games = sb("GET", "games?active=eq.true&select=id,name,keywords&order=sort")
    sources = sb("GET", "sources?active=eq.true&select=*&order=id")
    only = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
    for src in sources:
        if only and str(src["id"]) != only:
            continue
        print(f"> {src['name']}")
        run = sb("POST", "import_runs", json={"source_id": src["id"]}, headers={"Prefer": "return=representation"})[0]
        store = SupabaseStore(src, games)
        status, msg, block, stats = "ok", "", None, {}
        try:
            stats = run_source(
                src, store, log=print, headless=True,
                storage_state=SESSIONS.get(str(src["id"])),
                extra_headers=HEADERS.get(str(src["id"])),
                detail_limit=int(os.environ.get("DETAIL_LIMIT", "60")),
                accept=lambda u, d: store._game(u, d) is not None,
            )
            msg = (f"{stats['found']} bulundu, {stats['new']} yeni (onay bekliyor), {stats['updated']} güncellendi, "
                   f"{stats['duplicates']} tekrar, {stats['failed']} başarısız, {stats['removed']} kaldırıldı")
            if stats["new"]:
                admin_notify(f"{stats['new']} yeni ilan onay bekliyor", f"{src['name']} kaynağından aktarıldı.")
        except PermissionMissing as e:
            status, msg = "izin_yok", str(e)
        except Blocked as e:
            status, block = "engellendi", e.kind
            msg = f"Erişim engeli: {e.kind}. Aktarım durduruldu, engel aşılmaya çalışılmadı."
            admin_notify(f"Kaynak engellendi · {src['name']}",
                         msg + " Site sahibinden yetkili oturum, erişim anahtarı veya IP izni isteyin.", "#/botlar")
        except Exception as e:  # noqa
            status, msg = "hata", f"{type(e).__name__}: {e}"[:300]
            traceback.print_exc()
        print("  " + msg)
        sb("PATCH", f"import_runs?id=eq.{run['id']}", json={
            "finished_at": iso(), "status": status, "message": msg,
            **{k: stats.get(k, 0) for k in ("found", "new", "updated", "duplicates", "failed", "removed")}})
        sb("PATCH", f"sources?id=eq.{src['id']}", json={
            "last_run": iso(), "last_status": "ok" if status == "ok" and stats.get("found") else (msg[:300] or status),
            "last_count": stats.get("found", 0), "last_block": block})


if __name__ == "__main__":
    main()
