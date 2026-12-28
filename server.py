"""Local Markdown garden server. Python 3.9+, no required packages."""
import argparse
import csv
import hashlib
import json
import re
import unicodedata
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
NOTES = ROOT / "notes"
MANIFEST = ROOT / "notes.json"
FRONT = re.compile(r"\A\ufeff?---[ \t]*\r?\n(.*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|\Z)", re.S)
SLUG = re.compile(r"^[A-Za-z0-9_-]+$")


def pretty(value):
    return re.sub(r"[-_]+", " ", value).strip().title()


def slugify(value):
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-") or "note"


def scalar(value):
    value = value.strip()
    if value.startswith("[") and value.endswith("]"):
        return [scalar(v) for v in next(csv.reader([value[1:-1]], skipinitialspace=True)) if v.strip()]
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    return value


def split_frontmatter(text):
    """Support typical personal-note YAML fields and simple tag lists."""
    text = text.lstrip("\ufeff")
    match = FRONT.match(text)
    if not match:
        return {}, text
    metadata = {}
    # If installed, PyYAML handles full YAML; the standard-library fallback
    # supports ordinary key/value pairs and inline or indented lists.
    try:
        import yaml
        loaded = yaml.safe_load(match.group(1))
        if isinstance(loaded, dict):
            return loaded, text[match.end():]
    except ImportError:
        pass
    except Exception:
        pass
    active = None
    for line in match.group(1).splitlines():
        item = re.match(r"^\s*-\s+(.+)$", line)
        if item and active:
            if metadata.get(active) in ("", None):
                metadata[active] = []
            if isinstance(metadata.get(active), list):
                metadata[active].append(scalar(item.group(1)))
            continue
        field = re.match(r"^([\w-]+):\s*(.*)$", line)
        if field:
            active = field.group(1)
            metadata[active] = scalar(field.group(2))
    return metadata, text[match.end():]


def existing_metadata():
    try:
        data = json.loads(MANIFEST.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, list):
        return {}
    result = {}
    for item in data:
        if not isinstance(item, dict):
            continue
        slug = item.get("slug")
        if not isinstance(slug, str):
            continue
        path = item.get("path", slug + ".md")
        if isinstance(path, str):
            result[path.replace("\\", "/").lstrip("/")] = item
    return result


def make_index():
    """Return entries and actual paths without writing to disk."""
    old = existing_metadata()
    records = []
    if not NOTES.is_dir():
        return [], {}
    for file in sorted(NOTES.rglob("*"), key=lambda p: p.as_posix().casefold()):
        if not file.is_file() or file.suffix.lower() != ".md":
            continue
        rel = file.relative_to(NOTES)
        if any(part.startswith(".") for part in rel.parts):
            continue
        try:
            if not file.resolve().is_relative_to(NOTES.resolve()):
                continue
            text = file.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError):
            print("Skipping unreadable Markdown:", rel, flush=True)
            continue
        path = rel.as_posix()
        front, body = split_frontmatter(text)
        saved = old.get(path, {})
        heading = re.search(r"(?m)^#\s+(.+?)\s*#*\s*$", body)
        title = front.get("title") or saved.get("title") or (
            heading.group(1).strip() if heading else pretty(file.stem)
        )
        category = front.get("category") or saved.get("category") or (
            pretty(rel.parent.name) if len(rel.parts) > 1 else "Uncategorized"
        )
        tags = front.get("tags", saved.get("tags", []))
        if isinstance(tags, str):
            tags = [t.strip() for t in tags.split(",") if t.strip()]
        if not isinstance(tags, list):
            tags = []
        proposed = front.get("slug") or saved.get("slug")
        explicit = isinstance(proposed, str) and SLUG.fullmatch(proposed)
        generated = slugify(rel.with_suffix("").as_posix())
        slug = proposed if explicit else generated
        records.append(({
            "slug": slug,
            "path": path,
            "title": str(title),
            "category": str(category),
            "description": str(front.get("description") or saved.get("description") or ""),
            "status": str(front.get("status") or saved.get("status") or ""),
            "tags": [str(t) for t in tags]
        }, file, bool(explicit)))

    # Honor existing stable slugs before assigning generated ones.
    used = set()
    aliases = {}
    entries = []
    for item, file, explicit in sorted(records, key=lambda r: not r[2]):
        slug = item["slug"]
        if slug.casefold() in used:
            suffix = hashlib.sha256(item["path"].encode("utf-8")).hexdigest()[:8]
            slug = slug + "-" + suffix
            while slug.casefold() in used:
                slug += "-2"
        used.add(slug.casefold())
        item["slug"] = slug
        # The browser validates manifest paths. Unusual filenames containing
        # reserved characters get a safe virtual path instead.
        if re.search(r"[\\:%?#\x00-\x1f\x7f]", item["path"]):
            item["path"] = "__garden_alias__/" + slug + ".md"
        aliases[item["path"]] = file
        entries.append(item)
    # Compatibility with older garden.js versions that request slug.md.
    for item in entries:
        aliases.setdefault(item["slug"] + ".md", aliases[item["path"]])
    entries.sort(key=lambda n: (n["category"].casefold(), n["title"].casefold(), n["slug"]))
    return entries, aliases


class GardenHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_bytes(self, data, mime, head=False):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def serve_garden(self, head=False):
        # Reject DNS-rebinding hostnames; this server is local-only.
        host = self.headers.get("Host", "").split(":")[0].lower()
        if host not in ("localhost", "127.0.0.1"):
            self.send_error(403, "Local access only")
            return True
        request = urlsplit(self.path)
        path = unquote(request.path)
        if path == "/notes.json":
            entries, _ = make_index()
            self.send_bytes(
                json.dumps(entries, ensure_ascii=False, indent=2).encode("utf-8"),
                "application/json; charset=utf-8", head
            )
            return True
        if path.startswith("/notes/") and path.lower().endswith(".md"):
            rel = path[len("/notes/"):]
            # Ordinary note requests can go straight to their file; only old
            # slug-based and virtual paths need a manifest lookup.
            direct = NOTES / rel
            file = None
            if rel and all(part and part not in (".", "..") and not part.startswith(".")
                           for part in rel.split("/")):
                try:
                    if direct.is_file() and direct.resolve().is_relative_to(NOTES.resolve()):
                        file = direct
                except (OSError, ValueError):
                    pass
            if file is None:
                _, aliases = make_index()
                file = aliases.get(rel)
            if file is None:
                self.send_error(404, "Note not found")
                return True
            try:
                text = file.read_text(encoding="utf-8-sig")
            except (OSError, UnicodeError):
                self.send_error(404, "Note not readable")
                return True
            # Exclude metadata from the rendered note. ?raw=1 returns the full file.
            if request.query != "raw=1":
                _, text = split_frontmatter(text)
            self.send_bytes(text.encode("utf-8"), "text/plain; charset=utf-8", head)
            return True
        # Do not expose files through symlinks outside the garden directory.
        try:
            candidate = Path(self.translate_path(self.path)).resolve()
            if not candidate.is_relative_to(ROOT):
                self.send_error(403, "Outside the garden")
                return True
        except (OSError, ValueError):
            self.send_error(400, "Invalid path")
            return True
        return False

    def do_GET(self):
        if not self.serve_garden():
            super().do_GET()

    def do_HEAD(self):
        if not self.serve_garden(head=True):
            super().do_HEAD()


def main():
    parser = argparse.ArgumentParser(description="Run your private digital garden.")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--open", action="store_true", help="Open your default browser")
    args = parser.parse_args()
    if not NOTES.is_dir() or not (ROOT / "index.html").is_file():
        parser.error("Put server.py beside index.html and the notes folder.")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), GardenHandler)
    except OSError as exc:
        parser.error("Could not start the server: " + str(exc) +
                     ". Stop the old server or choose --port 8001.")
    url = "http://127.0.0.1:" + str(server.server_port) + "/"
    print("Digital garden:", url, "\nPress Ctrl+C to stop.", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
