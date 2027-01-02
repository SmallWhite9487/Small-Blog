import json
import os
import re
from scripts.rss_generator import list_rss_articles, write_rss
from scripts.article_head import apply_article_head, parse_article_head
from scripts.moment_head import parse_moment_head

class ArticleManager:
    def __init__(self):
        self.path = os.path.dirname(os.path.abspath(__file__))
        self.articles_path = os.path.join(self.path, "Articles")
        
    def list_articles(self):
        return os.listdir(self.articles_path)

    def process_files(self, filename):
        name = filename
        priority = 0
        secret = False
        rss_title_visible = False
        while True:
            match = re.match(r"^\[(T[1-3]?|\*?S)\]", name)
            if not match:
                break
            tag = match.group(1)
            if tag in {"S", "*S"}:
                secret = True
                if tag == "*S":
                    rss_title_visible = True
            else:
                level = 1 if tag == "T" else int(tag[1:])
                priority = max(priority, 4 - level)
            name = name[match.end():]
        pinned = priority > 0
        title = re.sub(r"^\d{4}-\d{2}-\d{2}[-_\s]+", "", os.path.splitext(name)[0])
        date_match = re.match(r"^\d{4}-\d{2}-\d{2}", name)
        date = date_match.group() if date_match else ""
        filepath = "Articles/" + filename
        return [filepath, title, date, pinned, priority, secret, rss_title_visible]
    
    def process_json_files(self, filedata):
        filepath, title, date, pinned, priority, secret, rss_title_visible = filedata
        post = {
            "file": filepath,
            "title": title,
            "date": date,
            "pinned": pinned,
            "priority": priority,
            "secret": secret
        }
        if rss_title_visible:
            post["rssTitleVisible"] = True
        if filepath.lower().endswith((".md", ".html")):
            with open(os.path.join(self.path, filepath), encoding="utf-8") as article:
                metadata, _, _ = parse_article_head(article.read())
            return apply_article_head(post, metadata)
        return post
    
    def write_json_file(self, filedata):
        data = self.process_json_files(filedata)
        json_filepath = filedata[0].replace(".txt", ".json")
        try:
            with open("posts.json", "r") as json_file:
                posts = json.load(json_file)
        except FileNotFoundError:
            posts = []
        posts.append(data)
        with open("posts.json", "w") as json_file:
            json.dump(posts, json_file, indent=4)
    
    def init_json_file(self):
        if not os.path.exists("posts.json"):
            with open("posts.json", "w") as json_file:
                json.dump([], json_file)
        else:
            with open("posts.json", "w") as json_file:
                json.dump([], json_file, indent=4)

    def write_rss(self, new_item_revisions):
        with open("posts.json", encoding="utf-8") as file:
            posts = json.load(file)
        write_rss(os.getcwd(), posts, new_item_revisions)


def select_new_items(root, posts):
    articles = list_rss_articles(root, posts)
    if not articles:
        print("沒有可供選擇的 RSS 文章。")
        return {}
    print("選中的文章將使用新 GUID 和時間，在 RSS 中顯示為新項目：")
    for number, (post, _, status) in enumerate(articles, 1):
        print(f'{number}. {post["file"]}（{status}）')
    print("未選中的已修改文章保留原 GUID，但仍會更新 RSS 時間。")
    while True:
        choice = input("輸入文章編號（以空格或逗號分隔；直接 Enter 不選）：").strip()
        numbers = choice.replace(",", " ").split()
        if all(number.isascii() and number.isdigit() and 1 <= int(number) <= len(articles)
               for number in numbers):
            selected = {int(number) for number in numbers}
            break
        print("編號無效，請重新輸入。")
    print("已選擇：" + (", ".join(str(number) for number in sorted(selected)) if selected else "無"))
    if input("輸入 YES 確認並繼續，其他輸入取消：").strip().upper() in "YES":
        raise SystemExit("已取消，未更新文章列表及 RSS。")
    return {articles[number - 1][0]["file"]: articles[number - 1][1] for number in selected}

if __name__ == "__main__":
    manager = ArticleManager()
    articles = manager.list_articles()
    posts = [manager.process_json_files(manager.process_files(article)) for article in articles]
    moments_path = os.path.join(manager.path, "Moments")
    moments = []
    if os.path.isdir(moments_path):
        for name in sorted(os.listdir(moments_path)):
            if not name.lower().endswith(".md"):
                continue
            prefix = re.match(r"^(?:\[(?:T[1-3]?|\*?S)\])*", name).group()
            tags = re.findall(r"\[(T[1-3]?|\*?S)\]", prefix)
            priority = max([0] + [4 - (1 if tag == "T" else int(tag[1:]))
                                  for tag in tags if tag.startswith("T")])
            try:
                with open(os.path.join(moments_path, name), encoding="utf-8") as file:
                    date, _ = parse_moment_head(file.read())
            except ValueError as error:
                raise ValueError(f"雑記 {name}：{error}") from error
            moments.append({"file": "Moments/" + name, "date": date, "priority": priority,
                            "secret": any(tag in {"S", "*S"} for tag in tags)})
    new_item_revisions = select_new_items(os.getcwd(), posts)
    with open("moments.json", "w", encoding="utf-8") as file:
        json.dump(moments, file, ensure_ascii=False, indent=2)
    manager.init_json_file()

    for article in articles:
        filedata = manager.process_files(article)
        manager.write_json_file(filedata)
    manager.write_rss(new_item_revisions)

    