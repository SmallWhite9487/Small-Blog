import hashlib
import json
import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

SITE_URL = "https://blog.smallweb.work/"


def atomic_write(path, data):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
            temporary = Path(file.name)
            file.write(data)
        os.replace(temporary, path)
    finally:
        if temporary is not None and temporary.exists():
            temporary.unlink()


def write_rss(root, posts):
    root = Path(root)
    state_path = root / "rss-state.json"
    if state_path.exists():
        state = json.loads(state_path.read_text(encoding="utf-8"))
        if state.get("version") != 1 or not isinstance(state.get("articles"), dict):
            raise ValueError("RSS 狀態檔格式無效。")
    else:
        state = {"version": 1, "articles": {}}

    rss = ET.Element("rss", version="2.0")
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = "千穹日記 - ちそらにっき"
    ET.SubElement(channel, "link").text = SITE_URL
    ET.SubElement(channel, "description").text = "千穹日記的文章更新"
    items = []
    now = datetime.now(timezone.utc)
    for post in posts:
        if not post["file"].lower().endswith((".md", ".html")):
            continue
        key = hashlib.sha256(post["file"].encode("utf-8")).hexdigest()
        digest = hashlib.sha256((root / post["file"]).read_bytes()).hexdigest()
        if key not in state["articles"]:
            record = {"hash": digest, "updates": []}
            state["articles"][key] = record
        else:
            record = state["articles"][key]
        if (not isinstance(record, dict) or not isinstance(record.get("hash"), str)
                or not isinstance(record.get("updates"), list)):
            raise ValueError("RSS 文章狀態格式無效。")
        if record["hash"] != digest:
            record["updates"].append({"id": str(uuid.uuid4()), "date": now.isoformat().replace("+00:00", "Z")})
            record["hash"] = digest
        record["updates"] = record["updates"][-1:]

        hidden = post["secret"]
        url = SITE_URL if hidden else SITE_URL + "?" + urlencode({"article": post["file"]})
        title = "已隱藏 / Hidden" if hidden else post["title"]
        guid = "urn:sha256:" + key if hidden else url
        published = None
        if post["date"]:
            published = datetime.strptime(post["date"], "%Y-%m-%d").replace(
                tzinfo=timezone(timedelta(hours=9)))
        if record["updates"]:
            update = record["updates"][0]
            updated = datetime.fromisoformat(update["date"].replace("Z", "+00:00"))
            items.append((updated, title if hidden else "更新：" + title,
                          url, "urn:uuid:" + update["id"], False))
        else:
            items.append((published, title, url, guid, not hidden))

    items.sort(key=lambda item: item[0].timestamp() if item[0] else float("-inf"), reverse=True)
    for published, title, url, guid, permalink in items:
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = title
        ET.SubElement(item, "link").text = url
        ET.SubElement(item, "guid", isPermaLink="true" if permalink else "false").text = guid
        ET.SubElement(item, "description").text = title
        if published:
            ET.SubElement(item, "pubDate").text = format_datetime(published)
    ET.indent(rss, space="  ")
    atomic_write(root / "rss.xml", ET.tostring(rss, encoding="utf-8", xml_declaration=True))
    atomic_write(state_path, (json.dumps(state, indent=2) + "\n").encode("utf-8"))
