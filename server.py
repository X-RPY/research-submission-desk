"""Local-only companion API for the Research & Submission Desk."""
from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from urllib.parse import urlparse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
ARCHIVE = DATA / "archive"
CONFIG = DATA / "settings.json"
RECORDS = DATA / "research_records.json"
RECORDS_LOCK = threading.Lock()
HOST = "127.0.0.1"
PORT = int(os.environ.get("RESEARCH_DESK_PORT", "8765"))
MAX_UPLOAD = 100 * 1024 * 1024
DEFAULT_ROOTS = []


def read_settings():
    try:
        settings = json.loads(CONFIG.read_text(encoding="utf-8"))
        return settings if isinstance(settings, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def write_settings(settings):
    DATA.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text(json.dumps(settings, ensure_ascii=False, indent=2), encoding="utf-8")


def call_json(url, timeout=15):
    request = urllib.request.Request(url, headers={"User-Agent": "ResearchDesk/1.0 (local academic records manager)"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def everything_executable():
    settings = read_settings()
    candidates = [settings.get("esPath"), shutil.which("es.exe"),
                  str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Everything" / "es.exe")]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return str(Path(candidate))
    return None


def search_everything_http(query, limit):
    params = urllib.parse.urlencode({"search": query, "json": "1", "count": str(limit), "path_column": "1"})
    try:
        raw = call_json(f"http://127.0.0.1:8080/?{params}", timeout=1.5)
        data = json.loads(raw.decode("utf-8-sig"))
        results = data.get("results", [])
        return [{"path": str(item.get("path", "") or item.get("name", "")),
                 "name": str(item.get("name", "")), "source": "Everything HTTP"} for item in results[:limit]]
    except Exception:
        return None


def search_files(query, roots, limit=100):
    query = query.strip()
    if not query:
        return [], "请输入关键词"
    found = search_everything_http(query, limit)
    if found is not None:
        return found, "Everything HTTP"
    exe = everything_executable()
    if exe:
        try:
            result = subprocess.run([exe, query, "-path"], capture_output=True, text=True,
                                    timeout=15, check=False, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if result.returncode == 0:
                rows = [line.strip() for line in result.stdout.splitlines() if line.strip()][:limit]
                return [{"path": path, "name": Path(path).name, "source": "es.exe"} for path in rows], "es.exe"
        except (OSError, subprocess.TimeoutExpired):
            pass
    results = []
    terms = query.casefold().split()
    for root in roots:
        base = Path(root).expanduser()
        if not base.is_dir():
            continue
        for folder, dirs, files in os.walk(base, topdown=True):
            dirs[:] = [d for d in dirs if d not in {".git", "node_modules", "$RECYCLE.BIN", "System Volume Information"}]
            for name in files:
                full = Path(folder) / name
                candidate = f"{name} {full}".casefold()
                if all(term in candidate for term in terms):
                    results.append({"path": str(full), "name": name, "source": "本地目录扫描"})
                    if len(results) >= limit:
                        return results, "本地目录扫描（已达上限）"
    return results, "本地目录扫描"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {self.address_string()} {fmt % args}")

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def body_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length > MAX_UPLOAD:
            raise ValueError("请求过大")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8")) if raw else {}

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(parsed.query)
        if parsed.path == "/api/status":
            settings = read_settings()
            self.send_json({"ok": True, "online": True, "everythingHttp": self._probe_everything(),
                            "esPath": everything_executable(), "roots": settings.get("roots", DEFAULT_ROOTS),
                            "archiveCount": sum(1 for p in ARCHIVE.rglob("*") if p.is_file()) if ARCHIVE.exists() else 0})
            return
        if parsed.path == "/api/settings":
            self.send_json(read_settings())
            return
        if parsed.path == "/api/records":
            try:
                with RECORDS_LOCK:
                    if not RECORDS.is_file():
                        self.send_json({"exists": False, "records": None})
                        return
                    records = json.loads(RECORDS.read_text(encoding="utf-8"))
                if not isinstance(records, dict) or not isinstance(records.get("projects"), list):
                    raise ValueError("共享记录文件格式无效")
                self.send_json({"exists": True, "records": records})
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            return
        if parsed.path == "/api/files/search":
            roots = read_settings().get("roots", DEFAULT_ROOTS)
            rows, source = search_files(q.get("q", [""])[0], roots, min(200, int(q.get("limit", [100])[0])))
            self.send_json({"results": rows, "source": source, "count": len(rows)})
            return
        if parsed.path == "/api/archive":
            self.send_json({"files": self.archive_files(q.get("q", [""])[0])})
            return
        if parsed.path == "/api/arxiv":
            self.arxiv(q.get("q", [""])[0], q.get("author", [""])[0])
            return
        if parsed.path == "/api/openalex":
            self.openalex(q.get("q", [""])[0], q.get("author", [""])[0])
            return
        if parsed.path.startswith("/api/ccfcfp/"):
            tool_map = {
                "/api/ccfcfp/conferences": ("search_conferences", {"query", "category", "ccf_rank", "core_rank", "thcpl_rank", "rating_system", "rating_rank", "year", "offset", "limit"}),
                "/api/ccfcfp/journals": ("search_journals", {"query", "list", "rank", "category", "offset", "limit"}),
                "/api/ccfcfp/deadlines": ("upcoming_deadlines", {"days", "category", "ccf_rank", "core_rank", "thcpl_rank", "rating_system", "rating_rank", "year", "node_types", "include_uncertain", "offset", "limit"}),
                "/api/ccfcfp/details": ("get_conference", {"conference", "category", "uid", "year", "edition_limit", "include_evidence"}),
            }
            if parsed.path not in tool_map:
                self.send_json({"error": "unknown ccfcfp endpoint"}, 404)
                return
            tool, allowed = tool_map[parsed.path]
            arguments = {}
            for key, values in q.items():
                if key not in allowed or not values:
                    continue
                value = values[0]
                if key in {"offset", "limit", "year", "days", "edition_limit"}:
                    try:
                        value = int(value)
                    except ValueError:
                        self.send_json({"error": f"{key} 必须是整数"}, 400)
                        return
                elif key in {"include_evidence", "include_uncertain"}:
                    value = value.lower() in {"1", "true", "yes"}
                elif key == "node_types":
                    value = [x for x in value.split(",") if x in {"abstract", "submission"}]
                arguments[key] = value
            self.ccfcfp(tool, arguments)
            return
        return super().do_GET()

    def ccfcfp(self, tool, arguments):
        payload = {"jsonrpc": "2.0", "id": int(time.time() * 1000) % 2147483647,
                   "method": "tools/call", "params": {"name": tool, "arguments": arguments}}
        request = urllib.request.Request("https://ccfcfp.com/mcp", data=json.dumps(payload).encode("utf-8"),
                                         headers={"Content-Type": "application/json", "Accept": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                mcp = json.loads(response.read().decode("utf-8"))
            result = mcp.get("result", {})
            structured = result.get("structuredContent")
            if structured is None:
                text_content = next((x.get("text") for x in result.get("content", []) if x.get("type") == "text"), None)
                structured = json.loads(text_content) if text_content else {}
            if mcp.get("error") or result.get("isError"):
                self.send_json({"error": mcp.get("error") or structured}, 502)
                return
            self.send_json({"source": "ccfcfp.com MCP", "tool": tool, **structured})
        except Exception as exc:
            self.send_json({"error": f"ccfcfp 查询失败：{exc}"}, 502)

    def _probe_everything(self):
        try:
            call_json("http://127.0.0.1:8080/?search=__research_desk_probe__&json=1&count=1", timeout=0.25)
            return True
        except Exception:
            return False

    def archive_files(self, query=""):
        if not ARCHIVE.exists():
            return []
        q = query.casefold().strip()
        output = []
        for path in ARCHIVE.rglob("*"):
            if path.is_file():
                rel = path.relative_to(ARCHIVE).as_posix()
                if q and q not in rel.casefold():
                    continue
                stat = path.stat()
                output.append({"name": path.name, "path": rel, "size": stat.st_size,
                               "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
                               "url": "/archive/" + urllib.parse.quote(rel)})
        return sorted(output, key=lambda x: x["modified"], reverse=True)

    def arxiv(self, query, author):
        if not query and not author:
            self.send_json({"error": "请填写标题关键词或作者"}, 400)
            return
        clauses = []
        if query:
            clauses.append(f'all:"{query.replace(chr(34), "")}"')
        if author:
            clauses.append(f'au:"{author.replace(chr(34), "")}"')
        url = "https://export.arxiv.org/api/query?" + urllib.parse.urlencode({"search_query": " AND ".join(clauses), "start": 0, "max_results": 30, "sortBy": "submittedDate", "sortOrder": "descending"})
        try:
            root = ET.fromstring(call_json(url).decode("utf-8"))
            ns = {"a": "http://www.w3.org/2005/Atom"}
            rows = []
            for entry in root.findall("a:entry", ns):
                get = lambda key: (entry.findtext(f"a:{key}", default="", namespaces=ns) or "").strip()
                rows.append({"title": " ".join(get("title").split()), "abstract": " ".join(get("summary").split()),
                             "authors": [x.findtext("a:name", "", ns) for x in entry.findall("a:author", ns)],
                             "published": get("published")[:10], "updated": get("updated")[:10],
                             "url": get("id"), "source": "arXiv API"})
            self.send_json({"source": "arXiv API", "results": rows})
        except Exception as exc:
            self.send_json({"error": f"arXiv 查询失败：{exc}"}, 502)

    def openalex(self, query, author):
        try:
            if author:
                url = "https://api.openalex.org/authors?" + urllib.parse.urlencode({"search": author, "per-page": 8})
                data = json.loads(call_json(url).decode("utf-8"))
                rows = [{"id": x.get("id"), "name": x.get("display_name"), "works": x.get("works_count"),
                         "citations": x.get("cited_by_count"), "h_index": x.get("summary_stats", {}).get("h_index"),
                         "orcid": x.get("orcid"), "source": "OpenAlex"} for x in data.get("results", [])]
                self.send_json({"source": "OpenAlex author search", "results": rows})
                return
            if not query:
                self.send_json({"error": "请填写作品标题或 DOI"}, 400)
                return
            url = "https://api.openalex.org/works?" + urllib.parse.urlencode({"search": query, "per-page": 30, "sort": "cited_by_count:desc"})
            data = json.loads(call_json(url).decode("utf-8"))
            rows = []
            for x in data.get("results", []):
                rows.append({"id": x.get("id"), "title": x.get("title"), "year": x.get("publication_year"),
                             "type": x.get("type"), "doi": x.get("doi"), "cited_by_count": x.get("cited_by_count"),
                             "authors": [a.get("author", {}).get("display_name") for a in x.get("authorships", [])],
                             "venue": (x.get("primary_location") or {}).get("source", {}).get("display_name"),
                             "url": x.get("primary_location", {}).get("landing_page_url") if x.get("primary_location") else None,
                             "source": "OpenAlex"})
            self.send_json({"source": "OpenAlex works", "results": rows})
        except Exception as exc:
            self.send_json({"error": f"OpenAlex 查询失败：{exc}"}, 502)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        origin = self.headers.get("Origin")
        allowed_origins = {f"http://{HOST}:{PORT}", f"http://localhost:{PORT}"}
        if origin and origin not in allowed_origins:
            self.send_json({"error": "跨站请求被拒绝"}, 403)
            return
        if parsed.path == "/api/settings":
            try:
                incoming = self.body_json()
                roots = incoming.get("roots", [])
                if not isinstance(roots, list) or any(not isinstance(x, str) for x in roots):
                    raise ValueError("目录必须为字符串列表")
                settings = read_settings()
                settings["roots"] = [str(Path(x).expanduser()) for x in roots if Path(x).expanduser().is_dir()]
                es_path = incoming.get("esPath", "").strip()
                settings["esPath"] = es_path if es_path and Path(es_path).is_file() else ""
                write_settings(settings)
                self.send_json({"ok": True, **settings})
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return
        if parsed.path == "/api/records":
            try:
                records = self.body_json()
                if not isinstance(records, dict) or not isinstance(records.get("projects"), list):
                    raise ValueError("记录数据必须包含 projects 数组")
                DATA.mkdir(parents=True, exist_ok=True)
                temporary = RECORDS.with_suffix(f".{os.getpid()}.tmp")
                with RECORDS_LOCK:
                    temporary.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
                    os.replace(temporary, RECORDS)
                self.send_json({"ok": True, "savedAt": datetime.now(timezone.utc).isoformat()})
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return
        if parsed.path == "/api/open-folder":
            try:
                payload = self.body_json()
                requested = Path(str(payload.get("path", ""))).expanduser()
                if not requested.exists():
                    raise ValueError("本地路径不存在")
                target = requested if requested.is_dir() else requested.parent
                target = target.resolve(strict=True)
                if not target.is_dir():
                    raise ValueError("目标不是有效文件夹")
                if os.name == "nt":
                    os.startfile(str(target))
                elif sys.platform == "darwin":
                    subprocess.Popen(["open", str(target)], stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, start_new_session=True)
                elif os.name == "posix":
                    subprocess.Popen(["xdg-open", str(target)], stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, start_new_session=True)
                else:
                    raise ValueError("当前系统不支持打开文件管理器")
                self.send_json({"ok": True, "path": str(target)})
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return
        if parsed.path == "/api/archive/upload":
            name = urllib.parse.parse_qs(parsed.query).get("name", ["upload.bin"])[0]
            safe = Path(name.replace("\\", "/")).name
            safe = re.sub(r"[^\w.()\-\u4e00-\u9fff ]+", "_", safe).strip(" .") or "upload.bin"
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_UPLOAD:
                self.send_json({"error": "文件为空或超过 100 MB 上限"}, 413)
                return
            blob = self.rfile.read(length)
            digest = hashlib.sha256(blob).hexdigest()
            folder = ARCHIVE / datetime.now().strftime("%Y") / datetime.now().strftime("%m")
            folder.mkdir(parents=True, exist_ok=True)
            target = folder / safe
            if target.exists():
                target = folder / f"{target.stem}_{digest[:8]}{target.suffix}"
            target.write_bytes(blob)
            self.send_json({"name": target.name, "path": target.relative_to(ARCHIVE).as_posix(),
                            "size": len(blob), "sha256": digest, "url": "/archive/" + urllib.parse.quote(target.relative_to(ARCHIVE).as_posix())}, 201)
            return
        if parsed.path == "/api/ai/organize":
            try:
                payload = self.body_json()
                if payload.get("consent") is not True:
                    raise ValueError("需要确认文件元数据发送范围")
                endpoint = str(payload.get("endpoint", "")).strip()
                parsed_endpoint = urlparse(endpoint)
                if parsed_endpoint.scheme not in {"http", "https"} or not parsed_endpoint.netloc:
                    raise ValueError("AI endpoint 必须是有效的 HTTP(S) URL")
                is_loopback = parsed_endpoint.hostname in {"localhost", "127.0.0.1", "::1"}
                if parsed_endpoint.scheme != "https" and not is_loopback:
                    raise ValueError("外部 AI 服务必须使用 HTTPS")
                items = payload.get("items", [])
                if not isinstance(items, list) or not items or len(items) > 50:
                    raise ValueError("请选择 1 到 50 个文件结果")
                safe_items = [{"name": str(x.get("name", ""))[:300], "path": str(x.get("path", ""))[:1000]}
                              for x in items if isinstance(x, dict)]
                model = str(payload.get("model", "")).strip()
                if not model:
                    raise ValueError("请填写 AI 模型名称")
                request_data = {"model": model, "temperature": 0.1, "response_format": {"type": "json_object"},
                                "messages": [{"role": "system", "content": "You organize academic research files. Return JSON only with groups (array of {label, files, rationale}) and warnings. Use only provided filenames and paths; never claim to have read file contents. Do not recommend moving or deleting files."},
                                              {"role": "user", "content": json.dumps(safe_items, ensure_ascii=False)}]}
                headers = {"Content-Type": "application/json"}
                if payload.get("apiKey"):
                    headers["Authorization"] = "Bearer " + str(payload["apiKey"])
                req = urllib.request.Request(endpoint, data=json.dumps(request_data).encode("utf-8"), headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=90) as response:
                    response_json = json.loads(response.read().decode("utf-8"))
                self.send_json({"result": response_json, "sentCount": len(safe_items), "localOnly": is_loopback})
            except urllib.error.HTTPError as exc:
                self.send_json({"error": f"AI 服务返回 HTTP {exc.code}"}, 502)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return
        self.send_json({"error": "unknown endpoint"}, 404)


if __name__ == "__main__":
    DATA.mkdir(parents=True, exist_ok=True)
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Research Desk listening at http://{HOST}:{PORT}/")
    print(f"Archive folder: {ARCHIVE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopping Research Desk")
    finally:
        server.server_close()
