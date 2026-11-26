"""Build and search a private, page-level PDF reference library (pypdfium2, Pillow)."""
import argparse
from collections import Counter
from contextlib import closing
from html import escape
from io import BytesIO
from pathlib import Path
import base64
import os
import re
import sqlite3
import sys

DEFAULT = Path.home() / "Documents" / "기업 공개 리포트 및 피치덱"
GROUPS = {
    "로고": ("로고", "logo", "logotype", "wordmark"),
    "여백": ("여백", "clear space", "clearspace", "exclusion zone", "spacing"),
    "서체": ("서체", "typography", "typeface", "font"),
    "색상": ("색상", "color", "colour", "palette"),
    "배송비": ("배송비", "shipping cost", "shipping costs", "delivery fee", "shipping fee", "delivery charges"),
    "비교": ("비교", "compare", "comparison"),
    "가격": ("가격", "price", "pricing"),
    "매출": ("매출", "revenue", "sales"),
}

def connect(folder):
    db = sqlite3.connect(folder / "페이지색인.sqlite", timeout=60)
    db.execute("PRAGMA foreign_keys=ON")
    return db

def setup(db):
    db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY, filename TEXT UNIQUE NOT NULL,
            size INTEGER NOT NULL, modified INTEGER NOT NULL, pages INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pages (
            id INTEGER PRIMARY KEY, book INTEGER NOT NULL REFERENCES books(id),
            num INTEGER NOT NULL, tone TEXT NOT NULL, chars INTEGER NOT NULL,
            thumb BLOB NOT NULL, UNIQUE(book, num)
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(body, tokenize='unicode61');
        CREATE TABLE IF NOT EXISTS ocr (
            page INTEGER PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
            language TEXT NOT NULL, text TEXT NOT NULL
        );
    """)

def index_book(db, path):
    import pypdfium2 as pdfium
    stat = path.stat()
    old = db.execute("SELECT id,size,modified FROM books WHERE filename=?", (path.name,)).fetchone()
    if old and old[1:] == (stat.st_size, stat.st_mtime_ns):
        return False
    with pdfium.PdfDocument(str(path)) as doc, db:
        if old:
            db.execute("DELETE FROM words WHERE rowid IN (SELECT id FROM pages WHERE book=?)", (old[0],))
            db.execute("DELETE FROM pages WHERE book=?", (old[0],))
            db.execute("DELETE FROM books WHERE id=?", (old[0],))
        book = db.execute("INSERT INTO books(filename,size,modified,pages) VALUES(?,?,?,?)",
                          (path.name,stat.st_size,stat.st_mtime_ns,len(doc))).lastrowid
        for i in range(len(doc)):
            with closing(doc[i]) as page:
                with closing(page.get_textpage()) as tp:
                    body = " ".join(tp.get_text_bounded().split())
                scale = 280 / max(page.get_size())
                with closing(page.render(scale=scale)) as bmp:
                    img = bmp.to_pil().convert("RGB")
                hist = img.convert("L").histogram()
                total = sum(hist)
                tone = "dark" if sum(hist[:65])/total >= .55 else "light" if sum(hist[205:])/total >= .55 else "mixed"
                out = BytesIO()
                img.save(out, "JPEG", quality=65)
                row = db.execute("INSERT INTO pages(book,num,tone,chars,thumb) VALUES(?,?,?,?,?)",
                                 (book,i+1,tone,len(body),out.getvalue())).lastrowid
                db.execute("INSERT INTO words(rowid,body) VALUES(?,?)", (row,body))
    return True

def index(db, folder, inputs):
    setup(db)
    files = inputs or sorted(folder.glob("*.pdf"))
    errors = []
    for path in files:
        try:
            if path.resolve().parent != folder.resolve() or path.suffix.lower() != ".pdf":
                raise ValueError("Select a PDF directly inside the library.")
            if index_book(db, path):
                print(path.name, flush=True)
        except Exception as exc:
            errors.append(path.name)
            print(f"{path.name}: {exc}", file=sys.stderr, flush=True)
    if not inputs and not errors:
        current_names = {path.name for path in files}
        with db:
            for book, name in db.execute("SELECT id,filename FROM books").fetchall():
                if name not in current_names:
                    db.execute("DELETE FROM words WHERE rowid IN (SELECT id FROM pages WHERE book=?)", (book,))
                    db.execute("DELETE FROM pages WHERE book=?", (book,))
                    db.execute("DELETE FROM books WHERE id=?", (book,))
    books, pages = db.execute("SELECT count(*),coalesce(sum(pages),0) FROM books").fetchone()
    print(f"books={books} pages={pages} failed={len(errors)}", flush=True)
    return bool(errors)

def query(db, args):
    conditions, params = [], []
    terms = re.findall(r'"([^"]+)"|([^\s"]+)', args.terms or "")
    if terms:
        clauses = []
        for quoted, bare in terms:
            values = GROUPS.get(bare, (quoted or bare,))
            clauses.append("(" + " OR ".join('"'+v.replace('"','""')+'"' for v in values) + ")")
        conditions.append("words MATCH ?")
        params.append(" AND ".join(clauses))
    if args.title:
        conditions.append("instr(lower(b.filename),lower(?))>0")
        params.append(args.title)
    if args.tone:
        conditions.append("p.tone=?")
        params.append(args.tone)
    if args.low_text:
        conditions.append("p.chars<40")
    if not conditions:
        raise ValueError("Supply words, --title, --tone or --low-text.")
    sql = ("SELECT b.filename,p.num,p.tone,p.chars,p.id FROM pages p JOIN books b ON p.book=b.id "
           + ("JOIN words ON words.rowid=p.id " if terms else "") + "WHERE " + " AND ".join(conditions)
           + (" ORDER BY bm25(words),b.filename,p.num" if terms else " ORDER BY b.filename,p.num"))
    counts, result = Counter(), []
    for row in db.execute(sql, params):
        if counts[row[0]] >= args.per_book:
            continue
        counts[row[0]] += 1
        result.append(row)
        if len(result) == args.limit:
            break
    return result

def recognize_pages(path, numbers, engine):
    import pypdfium2 as pdfium
    with pdfium.PdfDocument(str(path)) as doc:
        for num in numbers:
            with closing(doc[num-1]) as page, closing(page.render(scale=1400/max(page.get_size()))) as bitmap:
                engine.SetImage(bitmap.to_pil().convert("RGB"))
                text = " ".join(engine.GetUTF8Text().split())
                with closing(page.get_textpage()) as tp:
                    native = tp.get_text_bounded()
            yield num, native, text

def save_recognition(db, page_id, native, text, language):
    db.execute("UPDATE words SET body=? WHERE rowid=?", (native+" "+text,page_id))
    db.execute("INSERT OR REPLACE INTO ocr VALUES(?,?,?)", (page_id,language,text))

def recognize(db, folder, args):
    from tesserocr import PyTessBaseAPI, PSM
    setup(db)
    books = db.execute("SELECT id,filename FROM books WHERE instr(lower(filename),lower(?))>0",
                       (args.title,)).fetchall()
    if not books:
        raise ValueError("No indexed PDF matches --title.")
    with PyTessBaseAPI(path=str(args.tessdata),lang=args.language,psm=PSM.SPARSE_TEXT) as engine:
        for book, name in books:
            rows = db.execute("""SELECT p.id,p.num FROM pages p LEFT JOIN ocr ON ocr.page=p.id
                                 WHERE p.book=? AND p.chars<40 AND (ocr.language IS NULL OR ocr.language<>?)
                                 ORDER BY p.num""",(book,args.language)).fetchall()
            if args.sample and len(rows) > args.sample:
                rows = [rows[i*(len(rows)-1)//max(1,args.sample-1)] for i in range(args.sample)]
            ids = {num:pid for pid,num in rows}
            for num, native, text in recognize_pages(folder/name,ids,engine):
                with db:
                    save_recognition(db,ids[num],native,text,args.language)
            print(f"{name}: OCR {len(rows)} page(s)",flush=True)

def visual_signature(data):
    from PIL import Image, ImageFilter, ImageOps
    with Image.open(BytesIO(data)) as img:
        gray = ImageOps.grayscale(img).resize((96,64))
        edges = gray.filter(ImageFilter.FIND_EDGES).crop((1,1,95,63))
    return gray.resize((8,6)).tobytes(), edges.resize((8,6)).tobytes()

def similar_pages(db, args):
    import heapq
    seed = db.execute("""SELECT b.id,p.thumb FROM pages p JOIN books b ON b.id=p.book
                         WHERE b.filename=? AND p.num=?""",(args.title,args.page)).fetchone()
    if not seed:
        raise ValueError("Supply the exact indexed PDF filename and a valid PDF page number.")
    light, edges = visual_signature(seed[1])
    best = {}
    sql = """SELECT b.filename,p.num,p.tone,p.chars,p.id,p.thumb FROM pages p JOIN books b
             ON b.id=p.book WHERE b.id<>?"""
    for *row, thumb in db.execute(sql,(seed[0],)):
        luma, detail = visual_signature(thumb)
        delta = sum(abs(a-b) for a,b in zip(light,luma)) + 2*sum(abs(a-b) for a,b in zip(edges,detail))
        candidates = best.setdefault(row[0],[])
        candidates.append((delta,row))
        if len(candidates)>args.per_book:
            candidates.remove(max(candidates))
    return [row for _,row in heapq.nsmallest(args.limit,(item for group in best.values() for item in group))]

def show_results(db, folder, args, rows, heading):
    cards = []
    for name, num, tone, chars, page_id in rows:
        print(f"{name}  p.{num}  {tone}  {chars} native text characters")
        if args.output:
            thumb, = db.execute("SELECT thumb FROM pages WHERE id=?",(page_id,)).fetchone()
            link = (folder/name).resolve().as_uri() + f"#page={num}"
            cards.append(f'<a href="{escape(link, quote=True)}"><img src="data:image/jpeg;base64,{base64.b64encode(thumb).decode()}"><span>{escape(name)} · p.{num}</span></a>')
    if args.output:
        content = "".join(cards) or "<p>일치하는 페이지가 없습니다.</p>"
        html = f"""<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PDF 페이지 후보</title>
<style>
body {{font:16px/1.5 system-ui;margin:2rem;background:#fafafa;color:#222}}
main {{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1rem}}
a {{display:grid;align-content:start;gap:.5rem;color:inherit}}
img {{width:100%;height:180px;object-fit:contain;background:#eee}}
</style></head><body><h1>{escape(heading)}</h1><main>{content}</main></body></html>"""
        args.output.write_text(html,encoding="utf-8")
    print(f"results={len(rows)}")

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--library", type=Path, default=Path(os.environ.get("TASK_FIRST_REPORTS_DIR", DEFAULT)))
    sub = ap.add_subparsers(dest="action",required=True)
    build = sub.add_parser("index")
    build.add_argument("files", type=Path, nargs="*")
    ocr = sub.add_parser("ocr",help="Read image text on low-text pages of selected indexed PDFs")
    ocr.add_argument("--title",required=True)
    ocr.add_argument("--tessdata",type=Path,required=True)
    ocr.add_argument("--language",default="eng")
    ocr.add_argument("--sample",type=int,help="OCR up to this many evenly spaced remaining low-text pages per PDF")
    find = sub.add_parser("search")
    find.add_argument("terms", nargs="?", default="")
    find.add_argument("--title")
    find.add_argument("--tone",choices=["light","dark","mixed"])
    find.add_argument("--low-text",action="store_true")
    match = sub.add_parser("similar",help="Compare page brightness and edge distribution across other PDFs")
    match.add_argument("--title",required=True)
    match.add_argument("--page",type=int,required=True)
    for command in (find,match):
        command.add_argument("--limit",type=int,default=18)
        command.add_argument("--per-book",type=int,default=3)
        command.add_argument("--output",type=Path)
    args = ap.parse_args()
    if not args.library.is_dir():
        ap.error("Library folder was not found. Supply --library or TASK_FIRST_REPORTS_DIR.")
    if args.action in ("search","similar") and (args.limit<1 or args.per_book<1):
        ap.error("Counts must be positive.")
    if args.action in ("search","similar") and args.output and args.output.suffix.lower() not in (".html",".htm"):
        ap.error("Use an HTML filename for --output.")
    if args.action=="ocr" and args.sample is not None and args.sample<1:
        ap.error("--sample must be positive.")
    if args.action!="index" and not (args.library/"페이지색인.sqlite").is_file():
        ap.error("Build the page index with the index command first.")
    with closing(connect(args.library)) as db:
        if args.action=="index":
            return int(index(db,args.library,args.files))
        if args.action=="ocr":
            recognize(db,args.library,args)
            return 0
        if args.action=="similar":
            show_results(db,args.library,args,similar_pages(db,args),f"{args.title} · p.{args.page} 배치 후보")
        else:
            heading = " · ".join(x for x in [args.terms,args.title,args.tone] if x) or "텍스트가 적은 페이지"
            show_results(db,args.library,args,query(db,args),heading)
    return 0

if __name__=="__main__":
    raise SystemExit(main())
