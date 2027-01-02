import json
import re
from datetime import datetime


def parse_moment_head(source):
    match = re.match(r"\ufeff?\[HEAD\]([^\r\n]*)(?:\r\n|\r|\n|$)", source)
    if not match:
        raise ValueError("雑記第一行必須包含 [HEAD]。")
    try:
        metadata = json.loads(match.group(1))
    except json.JSONDecodeError as error:
        raise ValueError("雑記 [HEAD] 必須包含單行 JSON 物件。") from error
    if not isinstance(metadata, dict) or not isinstance(metadata.get("DATE"), str):
        raise ValueError("雑記 DATE 必須包含日期與時區。")
    value = metadata["DATE"]
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value) and isinstance(metadata.get("TIME"), str):
        legacy = re.fullmatch(r"UTC([+-])(\d{1,2}) (\d{2})-(\d{2})-(\d{2})", metadata["TIME"])
        if not legacy:
            raise ValueError("雑記 TIME 格式無效。")
        sign, offset, hour, minute, second = legacy.groups()
        value += f"T{hour}:{minute}:{second}{sign}{int(offset):02}:00"
    date = re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-](\d{2}):(\d{2}))", value)
    if not date:
        raise ValueError("雑記 DATE 必須使用含時區的 ISO 8601 日期時間。")
    if int(value[11:13]) > 23 or int(value[14:16]) > 59 or int(value[17:19]) > 59:
        raise ValueError("雑記 DATE 時間無效。")
    if date.group(1) != "Z" and (int(date.group(2)) > 14 or int(date.group(3)) > 59 or
                                  (int(date.group(2)) == 14 and int(date.group(3)) != 0)):
        raise ValueError("雑記 DATE 時區無效。")
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("雑記 DATE 日期或時間無效。") from error
    return value, source[match.end():]
