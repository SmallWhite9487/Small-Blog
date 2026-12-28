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


def load_state(root):
    state_path = root / "rss-state.json"
    if state_path.exists():
        state = json.loads(state_path.read_text(encoding="utf-8"))
        if state.get("version") != 1 or not isinstance(state.get("articles"), dict):
            raise ValueError("RSS 狀態檔格式無效。")
    else:
        state = {"version": 1, "articles": {}}
    return state


def article_hashes(root, post):
    # 沿用更名前的識別鍵，避免 RSS 閱讀器將舊文章視為新文章。
    legacy_file = post["file"].removeprefix("Articles/")
    key_file = "articles/" + legacy_file if legacy_file != post["file"] else post["file"]
    key = hashlib.sha256(key_file.encode("utf-8")).hexdigest()
    digest = hashlib.sha256((root / post["file"]).read_bytes()).hexdigest()
    return key, digest


def list_rss_articles(root, posts):
    root = Path(root)
    state = load_state(root)
    articles = []
    for post in posts:
        if not post["file"].lower().endswith((".md", ".html")):
            continue
        key, digest = article_hashes(root, post)
        status = "新文章"
        if key in state["articles"]:
            record = state["articles"][key]
            if not isinstance(record, dict) or not isinstance(record.get("hash"), str):
                raise ValueError("RSS 文章狀態格式無效。")
            status = "已修改" if record["hash"] != digest else "未修改"
        articles.append((post, digest, status))
    return articles


def write_rss(root, posts, new_item_revisions=None):
    root = Path(root)
    state_path = root / "rss-state.json"
    state = load_state(root)
    new_item_revisions = dict(new_item_revisions or {})
    pending = dict(new_item_revisions)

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
        key, digest = article_hashes(root, post)
        if key not in state["articles"]:
            record = {"hash": digest, "updates": []}
            state["articles"][key] = record
        else:
            record = state["articles"][key]
        if (not isinstance(record, dict) or not isinstance(record.get("hash"), str)
                or not isinstance(record.get("updates"), list)):
            raise ValueError("RSS 文章狀態格式無效。")
        hidden = post["secret"]
        rss_title_visible = hidden and post.get("rssTitleVisible") is True
        url = SITE_URL + "?article=HID" if hidden else SITE_URL + "?" + urlencode({"article": post["file"]})
        title = "已隱藏 / Hidden" if hidden and not rss_title_visible else post["title"]
        if "guid" not in record:
            if record["updates"]:
                record["guid"] = "urn:uuid:" + record["updates"][-1]["id"]
            else:
                record["guid"] = "urn:sha256:" + key if hidden else url
        if not isinstance(record["guid"], str) or not record["guid"]:
            raise ValueError("RSS 文章識別碼無效。")
        if hidden and not record["guid"].startswith(("urn:uuid:", "urn:sha256:")):
            record["guid"] = "urn:sha256:" + key
        selected = post["file"] in new_item_revisions
        if selected:
            if new_item_revisions[post["file"]] != digest:
                raise ValueError("選中的文章已再次修改，請重新執行。")
            record["guid"] = "urn:uuid:" + str(uuid.uuid4())
            pending.pop(post["file"])
        if record["hash"] != digest or selected:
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
            description = f'{title} UTC+9 {published:%Y/%m/%d %H:%M} Updated'
        elif hidden and not rss_title_visible:
            description = f'{title} (最後編輯時間未記錄 / Last edit not recorded)'
        if "metadata" in post:
            metadata = post["metadata"]
            parts = [metadata.get("TYPE"), "・".join(metadata.get("TAGS", [])), metadata.get("LANG")]
            if any(parts):
                description = "｜".join(part for part in parts if part)
        items.append((published, title, description, url, guid, not hidden and guid == url))

    if pending:
        raise ValueError("找不到選中的文章，請重新執行。")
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
