"""競品規格庫：本機編輯伺服器。

執行：python server.py  →  瀏覽器開 http://localhost:8790
只有透過這支程式開啟時才能編輯；GitHub Pages 上是唯讀。
存檔後自動 git commit + push（若已設定遠端）。
"""
import json
import os
import re
import subprocess
import threading
import time
import webbrowser
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = os.path.dirname(os.path.abspath(__file__))
SLOT_DIR = os.path.join(os.path.dirname(ROOT), "老虎機試玩紀錄")
SLOT_DB = os.path.join(SLOT_DIR, "games.json")
slot_lock = threading.Lock()
media_types = {"image/webp":"webp", "video/mp4":"mp4", "video/webm":"webm", "video/quicktime":"mov"}


def slot_data():
    if not os.path.exists(SLOT_DB):
        return {"rev": 0, "games": []}
    with open(SLOT_DB, encoding="utf-8") as f:
        return json.load(f)
PORT = int(os.environ.get("PORT") or (os.sys.argv[os.sys.argv.index("--port") + 1] if "--port" in os.sys.argv else 8790))
SPECS = os.path.join(ROOT, "specs")
IMAGES = os.path.join(ROOT, "images")
DATA = os.path.join(ROOT, "data")
ID_RE = re.compile(r"^[a-z0-9-]{4,40}$")
IMG_RE = re.compile(r"^[a-z0-9-]{1,60}\.(webp|png|jpg)$")

MACHINE = (os.environ.get("COMPUTERNAME") or "").lower()  # 這台電腦的名字，可用 http://<電腦名>:8790 開


def is_local_name(h):
    """只接受指向本機的名稱；伺服器本身也只綁本機位址，區網其他電腦連不進來。"""
    return h in ("localhost", "127.0.0.1", "[::1]") or (MACHINE and h == MACHINE) or h.endswith(".localhost")


push_state = {"status": "idle", "message": "", "time": 0}
push_lock = threading.Lock()
push_pending = threading.Event()


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def first_image(spec):
    for b in spec.get("blocks", []):
        if b.get("t") == "pair" and b.get("img"):
            return b["img"]
    return ""


def rebuild_index():
    items = []
    if os.path.isdir(SPECS):
        for fn in os.listdir(SPECS):
            if not fn.endswith(".json"):
                continue
            s = read_json(os.path.join(SPECS, fn), None)
            if not s:
                continue
            items.append({
                "id": s["id"], "brand": s.get("brand", ""), "name": s.get("name", ""),
                "type": s.get("type", ""), "tags": s.get("tags", []),
                "summary": s.get("summary", ""), "date": s.get("date", ""),
                "cover": s.get("cover") or first_image(s),
                "imgCount": sum(1 for b in s.get("blocks", []) if b.get("img")),
                "updated": s.get("updated", ""),
                "text": " ".join((b.get("side", "") + " " + b.get("below", "") + " " + b.get("md", ""))
                                 for b in s.get("blocks", []))[:3000],
            })
    items.sort(key=lambda x: (x["type"], x["brand"], x["name"]))
    write_json(os.path.join(DATA, "index.json"), items)


def git(*args):
    # 背景執行（pythonw）時，不要每次上傳都閃出黑色視窗
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", creationflags=flags)
    return r.returncode, (r.stdout + r.stderr).strip()


def push_worker():
    while True:
        push_pending.wait()
        time.sleep(1.5)  # 把連續幾次存檔合成一次 commit
        push_pending.clear()
        with push_lock:
            push_state.update(status="pushing", message="上傳中…", time=time.time())
            git("add", "-A")
            code, out = git("commit", "-m", "更新競品規格 " + time.strftime("%Y-%m-%d %H:%M"))
            if code != 0 and "nothing to commit" not in out:
                push_state.update(status="error", message="commit 失敗：" + out[-300:], time=time.time())
                continue
            code, remotes = git("remote")
            if not remotes.strip():
                push_state.update(status="local", message="已存檔（尚未設定 GitHub 遠端，沒有上傳）", time=time.time())
                continue
            code, out = git("push", "-u", "origin", "HEAD")
            if code == 0:
                push_state.update(status="ok", message="已上傳到 GitHub", time=time.time())
            else:
                push_state.update(status="error", message="push 失敗：" + out[-300:], time=time.time())


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n)

    def local_only(self):
        host = re.sub(r":\d+$", "", (self.headers.get("Host") or "")).lower()
        origin = (self.headers.get("Origin") or "").lower()
        origin_host = re.sub(r"^http://|:\d+$", "", origin)
        if not is_local_name(host) or (origin and not (origin.startswith("http://") and is_local_name(origin_host))):
            self.send_json({"error": "forbidden"}, 403)
            return False
        return True

    def do_GET(self):
        u = urlparse(self.path)
        if u.path.startswith("/api/slots"):
            if not self.local_only():
                return
            if u.path == "/api/slots":
                return self.send_json(slot_data())
            name = u.path.split("/")[-1]
            path = os.path.join(SLOT_DIR, name)
            if not re.fullmatch(r"[a-f0-9]{32}\.(webp|mp4|webm|mov)", name) or not os.path.isfile(path):
                return self.send_error(404)
            with open(path, "rb") as f:
                size = os.fstat(f.fileno()).st_size
                start, end = 0, size - 1
                part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
                if part:
                    start = int(part[1])
                    end = min(end, int(part[2] or end))
                    if start > end:
                        return self.send_error(416)
                    f.seek(start)
                left = end - start + 1
                self.send_response(206 if part else 200)
                self.send_header("Accept-Ranges", "bytes")
                if part:
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Type", self.guess_type(path))
                self.send_header("Content-Length", str(left))
                self.send_header("Cross-Origin-Resource-Policy", "same-origin")
                self.end_headers()
                while left:
                    chunk = f.read(min(left, 1048576))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
            return
        if u.path == "/api/ping":
            return self.send_json({"edit": True})
        if u.path == "/api/push-status":
            return self.send_json(push_state)
        return super().do_GET()

    def do_POST(self):
        if not self.local_only():
            return
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/api/slots/media":
            ext = media_types.get(self.headers.get_content_type())
            left = int(self.headers.get("Content-Length", 0))
            if not ext or left <= 0:
                return self.send_error(400)
            os.makedirs(SLOT_DIR, exist_ok=True)
            name = uuid.uuid4().hex + "." + ext
            with open(os.path.join(SLOT_DIR, name), "xb") as f:
                while left:
                    chunk = self.rfile.read(min(left, 1048576))
                    if not chunk:
                        return self.send_error(400)
                    f.write(chunk)
                    left -= len(chunk)
            return self.send_json({"name": name})
        if u.path == "/api/slots":
            req = json.loads(self.body())
            with slot_lock:
                data = slot_data()
                if req.get("rev") != data["rev"]:
                    return self.send_json({"error": "stale"}, 409)
                game = req["game"]
                sid = game["id"]
                if not ID_RE.fullmatch(sid):
                    return self.send_error(400)
                games = [g for g in data["games"] if g["id"] != sid]
                links = game["links"] if not req.get("remove") else {}
                for g in games:
                    if g["id"] in links:
                        g["links"][sid] = links[g["id"]]
                    else:
                        g["links"].pop(sid, None)
                if not req.get("remove"):
                    games.append(game)
                write_json(SLOT_DB, {"rev": data["rev"] + 1, "games": games})
            return self.send_json({"ok": True})
        if u.path == "/api/image":
            sid = q.get("spec", [""])[0]
            name = q.get("name", [""])[0]
            if not ID_RE.match(sid) or not IMG_RE.match(name):
                return self.send_json({"error": "bad name"}, 400)
            d = os.path.join(IMAGES, sid)
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, name), "wb") as f:
                f.write(self.body())
            return self.send_json({"path": f"images/{sid}/{name}"})
        if u.path == "/api/spec":
            spec = json.loads(self.body().decode("utf-8"))
            sid = spec.get("id", "")
            if not ID_RE.match(sid):
                return self.send_json({"error": "bad id"}, 400)
            spec["updated"] = time.strftime("%Y-%m-%d %H:%M")
            write_json(os.path.join(SPECS, sid + ".json"), spec)
            # 刪掉不再被引用的圖片
            used = {os.path.basename(b["img"]) for b in spec.get("blocks", []) if b.get("img")}
            d = os.path.join(IMAGES, sid)
            if os.path.isdir(d):
                for fn in os.listdir(d):
                    if fn not in used:
                        os.remove(os.path.join(d, fn))
            rebuild_index()
            push_pending.set()
            return self.send_json({"ok": True, "updated": spec["updated"]})
        if u.path == "/api/meta":
            # 用版本號擋住舊頁面整份覆蓋（例如開著很久沒重新整理的分頁）
            meta = json.loads(self.body().decode("utf-8"))
            meta_p = os.path.join(DATA, "meta.json")
            cur = read_json(meta_p, {})
            if meta.get("rev", 0) != cur.get("rev", 0):
                return self.send_json({"error": "stale", "meta": cur}, 409)
            meta["rev"] = cur.get("rev", 0) + 1
            write_json(meta_p, meta)
            push_pending.set()
            return self.send_json({"ok": True, "rev": meta["rev"]})
        if u.path == "/api/batch-type":
            # 把多份規格移到同一個子類別
            req = json.loads(self.body().decode("utf-8"))
            new_type, n = req.get("type", ""), 0
            for sid in req.get("ids", []):
                p = os.path.join(SPECS, sid + ".json")
                if not ID_RE.match(sid) or not os.path.exists(p):
                    continue
                s = read_json(p, None)
                if s is None:
                    continue
                s["type"] = new_type
                s["updated"] = time.strftime("%Y-%m-%d %H:%M")
                write_json(p, s)
                n += 1
            rebuild_index()
            push_pending.set()
            return self.send_json({"ok": True, "moved": n})
        if u.path == "/api/rename-type":
            # 子類別改名：分類樹與所有用到它的規格一起改
            req = json.loads(self.body().decode("utf-8"))
            old, new = req.get("old", ""), req.get("new", "").strip()
            if not old or not new:
                return self.send_json({"error": "bad name"}, 400)
            meta_p = os.path.join(DATA, "meta.json")
            meta = read_json(meta_p, {})
            exists = any(new in g["items"] for g in meta.get("types", []))
            for g in meta.get("types", []):
                if old in g["items"]:
                    if exists:  # 改成已存在的名稱＝合併
                        g["items"].remove(old)
                    else:
                        g["items"][g["items"].index(old)] = new
            meta["rev"] = meta.get("rev", 0) + 1
            write_json(meta_p, meta)
            n = 0
            for fn in os.listdir(SPECS):
                p = os.path.join(SPECS, fn)
                s = read_json(p, None)
                if s and s.get("type") == old:
                    s["type"] = new
                    write_json(p, s)
                    n += 1
            rebuild_index()
            push_pending.set()
            return self.send_json({"ok": True, "renamed": n, "meta": meta})
        if u.path == "/api/rename-brand":
            # 平台改名：清單與所有該平台的規格一起改；改成已存在的名稱＝合併
            req = json.loads(self.body().decode("utf-8"))
            old, new = req.get("old", ""), req.get("new", "").strip()
            if not old or not new:
                return self.send_json({"error": "bad name"}, 400)
            meta_p = os.path.join(DATA, "meta.json")
            meta = read_json(meta_p, {})
            brands = meta.get("brands", [])
            if old in brands:
                if new in brands:
                    brands.remove(old)
                else:
                    brands[brands.index(old)] = new
            meta["rev"] = meta.get("rev", 0) + 1
            write_json(meta_p, meta)
            n = 0
            for fn in os.listdir(SPECS):
                p = os.path.join(SPECS, fn)
                s = read_json(p, None)
                if s and s.get("brand") == old:
                    s["brand"] = new
                    write_json(p, s)
                    n += 1
            rebuild_index()
            push_pending.set()
            return self.send_json({"ok": True, "renamed": n, "meta": meta})
        if u.path == "/api/relate":
            # 手動關聯：雙向寫進兩份規格的 related，不動「最後更新」時間
            req = json.loads(self.body().decode("utf-8"))
            a, b, on = req.get("a", ""), req.get("b", ""), bool(req.get("on", True))
            if not ID_RE.match(a) or not ID_RE.match(b) or a == b:
                return self.send_json({"error": "bad id"}, 400)
            paths = [os.path.join(SPECS, x + ".json") for x in (a, b)]
            specs = [read_json(p, None) for p in paths]
            if None in specs:
                return self.send_json({"error": "not found"}, 404)
            for s, other, p in ((specs[0], b, paths[0]), (specs[1], a, paths[1])):
                rel = [x for x in s.get("related", []) if x != other]
                if on:
                    rel.append(other)
                s["related"] = rel
                write_json(p, s)
            push_pending.set()
            return self.send_json({"ok": True, "related": specs[0]["related"]})
        if u.path == "/api/delete":
            sid = q.get("spec", [""])[0]
            if not ID_RE.match(sid):
                return self.send_json({"error": "bad id"}, 400)
            p = os.path.join(SPECS, sid + ".json")
            if os.path.exists(p):
                os.remove(p)
            d = os.path.join(IMAGES, sid)
            if os.path.isdir(d):
                for fn in os.listdir(d):
                    os.remove(os.path.join(d, fn))
                os.rmdir(d)
            for fn in os.listdir(SPECS):  # 把別份規格對它的手動關聯一起拿掉
                p2 = os.path.join(SPECS, fn)
                s2 = read_json(p2, None)
                if s2 and sid in s2.get("related", []):
                    s2["related"] = [x for x in s2["related"] if x != sid]
                    write_json(p2, s2)
            rebuild_index()
            push_pending.set()
            return self.send_json({"ok": True})
        self.send_json({"error": "not found"}, 404)


class Server6(ThreadingHTTPServer):
    address_family = __import__("socket").AF_INET6


if __name__ == "__main__":
    url = f"http://localhost:{PORT}/"
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        # 已經有一份在跑（例如開機自動啟動的那份）：直接打開網頁就好
        print("編輯模式已經在背景執行中：" + url)
        if "--no-browser" not in os.sys.argv:
            webbrowser.open(url)
        raise SystemExit(0)
    try:  # 電腦名稱可能先解析成 IPv6 本機位址 ::1，兩個都聽
        srv6 = Server6(("::1", PORT), Handler)
        threading.Thread(target=srv6.serve_forever, daemon=True).start()
    except OSError:
        pass
    os.makedirs(SPECS, exist_ok=True)
    os.makedirs(IMAGES, exist_ok=True)
    rebuild_index()
    threading.Thread(target=push_worker, daemon=True).start()
    print("競品規格庫（編輯模式）：" + url)
    print("關閉這個視窗就會停止。")
    if "--no-browser" not in os.sys.argv:
        webbrowser.open(url)
    srv.serve_forever()
