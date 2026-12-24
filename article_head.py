import json
import re
from datetime import date


FIELDS = {"TITLE", "DATE", "TYPE", "TAGS", "LANG", "SUMMARY", "UPDATED"}


def parse_article_head(source):
    match = re.match(r"(\ufeff?\[HEAD\][^\r\n]*)(\r\n|\r|\n|$)", source)
    if not match:
        return None, "", source
    try:
        metadata = json.loads(re.sub(r"^\ufeff?\[HEAD\]", "", match.group(1)))
    except json.JSONDecodeError as error:
        raise ValueError("[HEAD] 必須包含單行 JSON 物件。") from error
    if not isinstance(metadata, dict):
        raise ValueError("[HEAD] 必須包含 JSON 物件。")
    for field, value in metadata.items():
        if field not in FIELDS:
            raise ValueError(f"[HEAD] 不支援欄位 {field}。")
        if field in {"DATE", "UPDATED"}:
            if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
                raise ValueError(f"[HEAD] 的 {field} 必須是有效的 YYYY-MM-DD 日期。")
            try:
                date.fromisoformat(value)
            except ValueError as error:
                raise ValueError(f"[HEAD] 的 {field} 必須是有效的 YYYY-MM-DD 日期。") from error
        elif field == "TAGS":
            if not isinstance(value, list) or any(not isinstance(tag, str) or not tag.strip() for tag in value):
                raise ValueError("[HEAD] 的 TAGS 必須是非空字串的陣列。")
        elif not isinstance(value, str) or (field != "SUMMARY" and not value.strip()):
            raise ValueError(f"[HEAD] 的 {field} 必須是字串。")
        elif field == "LANG" and not re.fullmatch(r"[a-zA-Z]{1,8}(?:-[a-zA-Z0-9]{1,8})*", value):
            raise ValueError("[HEAD] 的 LANG 必須是語言代碼。")
    header = match.group(0)
    return metadata, header, source[len(header):]


def apply_article_head(post, metadata):
    if metadata is None:
        return post
    return {**post, "title": metadata.get("TITLE", post["title"]),
            "date": metadata.get("DATE", post["date"]), "metadata": metadata}
