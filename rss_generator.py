import hashlib
import json
import os
import tempfile
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

SITE_URL = "https://blog.smallweb.work/"
JAPAN_TIME = timezone(timedelta(hours=9))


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
        hidden = post["secret"]
        url = SITE_URL if hidden else SITE_URL + "?" + urlencode({"article": post["file"]})
        title = "已隱藏 / Hidden" if hidden else post["title"]
        if "guid" not in record:
            if record["updates"]:
                record["guid"] = "urn:uuid:" + record["updates"][-1]["id"]
            else:
                record["guid"] = "urn:sha256:" + key if hidden else url
        if not isinstance(record["guid"], str) or not record["guid"]:
            raise ValueError("RSS 文章識別碼無效。")
        if hidden and not record["guid"].startswith(("urn:uuid:", "urn:sha256:")):
            record["guid"] = "urn:sha256:" + key
        if record["hash"] != digest:
            record["updates"] = [{"date": now.isoformat().replace("+00:00", "Z")}]
            record["hash"] = digest
        record["updates"] = record["updates"][-1:]

        guid = record["guid"]
        published = None
        if post["date"]:
            published = datetime.strptime(post["date"], "%Y-%m-%d").replace(
                tzinfo=JAPAN_TIME)
        description = title
        if record["updates"]:
            update = record["updates"][0]
            published = datetime.fromisoformat(update["date"].replace("Z", "+00:00")).astimezone(JAPAN_TIME)
            if not hidden:
                description = f'{title} UTC+9 {published:%Y/%m/%d %H:%M} Updated'
        items.append((published, title, description, url, guid, not hidden and guid == url))

    items.sort(key=lambda item: item[0].timestamp() if item[0] else float("-inf"), reverse=True)
    for published, title, description, url, guid, permalink in items:
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = title
        ET.SubElement(item, "link").text = url
        ET.SubElement(item, "guid", isPermaLink="true" if permalink else "false").text = guid
        ET.SubElement(item, "description").text = description
        if published:
            ET.SubElement(item, "pubDate").text = format_datetime(published)
    ET.indent(rss, space="  ")
    atomic_write(root / "rss.xml", ET.tostring(rss, encoding="utf-8", xml_declaration=True))
    atomic_write(state_path, (json.dumps(state, indent=2) + "\n").encode("utf-8"))
