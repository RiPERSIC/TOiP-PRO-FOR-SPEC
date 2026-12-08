from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "docs" / "screenshots"
DIAGRAMS = ROOT / "docs" / "diagrams"
OUT = Path(__file__).resolve().parent / "TOIR-Prof-presentation.pptx"

CREAM = RGBColor(0xF7, 0xF3, 0xE8)
PAPER = RGBColor(0xFF, 0xFC, 0xF5)
INK = RGBColor(0x23, 0x23, 0x23)
BLUE = RGBColor(0x2F, 0x4A, 0x63)
NAVY = RGBColor(0x1F, 0x33, 0x46)
RUST = RGBColor(0xA2, 0x4C, 0x2A)
GREEN = RGBColor(0x3E, 0x6B, 0x4F)
GOLD = RGBColor(0xB8, 0x86, 0x3B)
MUTED = RGBColor(0x6B, 0x6B, 0x63)
LINE = RGBColor(0xD9, 0xD2, 0xC2)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
DARK_LINE = RGBColor(0x4A, 0x5D, 0x70)
DARK_CARD = RGBColor(0x2A, 0x41, 0x56)

FONT_DISPLAY = "Georgia"
FONT_BODY = "Segoe UI"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def bg(slide, color=CREAM):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def box(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE,
        line_width=1.0, radius=None):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(line_width)
    shp.shadow.inherit = False
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = radius
    return shp


def text(slide, x, y, w, h, s, size=16, color=INK, bold=False, font=FONT_BODY,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, italic=False, spacing=1.0,
         margins=(0, 0, 0, 0)):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left, tf.margin_right, tf.margin_top, tf.margin_bottom = [Inches(m) for m in margins]
    tf.vertical_anchor = anchor
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = spacing
    r = p.add_run()
    r.text = s
    r.font.name = font
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.color.rgb = color
    return tb


def rich(slide, x, y, w, h, parts, size=16, color=INK, align=PP_ALIGN.LEFT,
         anchor=MSO_ANCHOR.TOP, spacing=1.05, space_after=6):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    first = True
    for item in parts:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.alignment = align
        p.line_spacing = spacing
        p.space_after = Pt(space_after)
        if isinstance(item, str):
            item = {"text": item}
        r = p.add_run()
        r.text = item["text"]
        r.font.name = item.get("font", FONT_BODY)
        r.font.size = Pt(item.get("size", size))
        r.font.bold = item.get("bold", False)
        r.font.italic = item.get("italic", False)
        r.font.color.rgb = item.get("color", color)
    return tb


def kicker(slide, s, color=BLUE):
    text(slide, 0.8, 0.42, 10.0, 0.28, s, size=11, color=color, bold=True)


def title(slide, s, y=0.72, size=30, color=INK):
    text(slide, 0.8, y, 11.8, 0.8, s, size=size, color=color, bold=True,
         font=FONT_DISPLAY, spacing=0.95)


def rule(slide, x=0.8, y=1.55, w=2.2, color=BLUE, width=2.2):
    ln = slide.shapes.add_connector(1, Inches(x), Inches(y), Inches(x + w), Inches(y))
    ln.line.color.rgb = color
    ln.line.width = Pt(width)


def footer(slide, n, dark=False):
    color = RGBColor(0xA9, 0xB4, 0xBE) if dark else MUTED
    ln = slide.shapes.add_connector(1, Inches(0.8), Inches(7.1), Inches(12.53), Inches(7.1))
    ln.line.color.rgb = DARK_LINE if dark else LINE
    ln.line.width = Pt(0.75)
    text(slide, 0.8, 7.17, 7.0, 0.22, "ТОиР-Проф · учебный стенд · 2026", size=9, color=color)
    text(slide, 11.6, 7.17, 0.93, 0.22, f"{n:02d}", size=9, color=color, align=PP_ALIGN.RIGHT)


def bullets(slide, x, y, w, items, size=16, gap=10, color=INK, marker="—",
            marker_color=BLUE, h=4.8):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        p.line_spacing = 1.1
        r = p.add_run()
        r.text = f"{marker}  "
        r.font.name = FONT_BODY
        r.font.size = Pt(size)
        r.font.bold = True
        r.font.color.rgb = marker_color
        r2 = p.add_run()
        r2.text = item
        r2.font.name = FONT_BODY
        r2.font.size = Pt(size)
        r2.font.color.rgb = color
    return tb


def picture_fit(slide, path, x, y, w, h, border=True):
    im = Image.open(path)
    iw, ih = im.size
    scale = min(w / iw, h / ih)
    nw, nh = iw * scale, ih * scale
    left = x + (w - nw) / 2
    top = y + (h - nh) / 2
    pic = slide.shapes.add_picture(str(path), Inches(left), Inches(top), Inches(nw), Inches(nh))
    if border:
        pic.line.color.rgb = RGBColor(0xD2, 0xC9, 0xB8)
        pic.line.width = Pt(0.8)
    return pic


def table(slide, x, y, w, rows, col_widths, header=True, font_size=14.5,
          row_h=0.55, header_size=None):
    nrows, ncols = len(rows), len(rows[0])
    tbl_shape = slide.shapes.add_table(nrows, ncols, Inches(x), Inches(y),
                                       Inches(w), Inches(row_h * nrows))
    tbl = tbl_shape.table
    for i, cw in enumerate(col_widths):
        tbl.columns[i].width = Inches(cw)
    for r, row in enumerate(rows):
        tbl.rows[r].height = Inches(row_h)
        for c, val in enumerate(row):
            cell = tbl.cell(r, c)
            cell.margin_left = Inches(0.10)
            cell.margin_right = Inches(0.08)
            cell.margin_top = Inches(0.03)
            cell.margin_bottom = Inches(0.03)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            if header and r == 0:
                cell.fill.fore_color.rgb = BLUE
            else:
                cell.fill.fore_color.rgb = PAPER if r % 2 else CREAM
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            run = p.add_run()
            run.text = str(val)
            run.font.name = FONT_BODY
            run.font.size = Pt(header_size if (header and r == 0 and header_size) else font_size)
            run.font.bold = header and r == 0
            run.font.color.rgb = WHITE if header and r == 0 else INK
    return tbl_shape


def tag(slide, x, y, w, s, color=BLUE, size=12.5):
    box(slide, x, y, w, 0.36, fill=None, line=color,
        shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
    text(slide, x, y + 0.06, w, 0.24, s, size=size, color=color, bold=True,
         align=PP_ALIGN.CENTER)


def card(slide, x, y, w, h, head, body, color=BLUE, head_size=17, body_size=14.5):
    box(slide, x, y, w, h, fill=PAPER, line=LINE)
    box(slide, x, y, 0.06, h, fill=color)
    text(slide, x + 0.24, y + 0.16, w - 0.38, 0.32, head, size=head_size,
         color=color, bold=True, font=FONT_DISPLAY)
    text(slide, x + 0.24, y + 0.62, w - 0.4, h - 0.7, body, size=body_size,
         color=INK, spacing=1.12)


def section(slide, x, y, w, head, body, color=BLUE, head_size=12, body_size=16):
    text(slide, x, y, w, 0.25, head, size=head_size, color=color, bold=True)
    text(slide, x, y + 0.30, w, 0.9, body, size=body_size, color=INK, spacing=1.12)


def base(slide, n, kick, head):
    bg(slide)
    kicker(slide, kick)
    title(slide, head)
    rule(slide)
    footer(slide, n)


# ---------------------------------------------------------------- slide 1
s = prs.slides.add_slide(BLANK)
bg(s, NAVY)
box(s, 0, 0, 0.12, 7.5, fill=RUST)
text(s, 0.8, 0.58, 6.0, 0.3, "УЧЕБНЫЙ СТЕНД · 2026", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 1.02, 6.3, 0.9, "ТОиР-Проф", size=52, color=WHITE, bold=True,
     font=FONT_DISPLAY)
text(s, 0.8, 1.95, 6.25, 1.25,
     "Единая система управления\nтехническим обслуживанием и ремонтами",
     size=22, color=RGBColor(0xE8, 0xE2, 0xD5), font=FONT_DISPLAY, spacing=1.05)
text(s, 0.8, 3.35, 6.15, 0.7,
     "АО «Приволжский машиностроительный завод»\nучебный стенд полного цикла ТОиР",
     size=13, color=RGBColor(0xB9, 0xC6, 0xD1), spacing=1.2)
rule(s, 0.8, 4.18, 1.5, RUST, 2.5)
text(s, 0.8, 4.34, 5.9, 0.4, "C# API · PostgreSQL · React · Avalonia · Kotlin",
     size=14, color=WHITE, bold=True)

text(s, 0.8, 4.95, 1.8, 0.24, "ФИО конкурсанта", size=10.5,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 5.20, 5.9, 0.32, "[Фамилия Имя Отчество]", size=17, color=WHITE)
text(s, 0.8, 5.62, 2.5, 0.24, "Регион / организация", size=10.5,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 5.87, 5.9, 0.32, "[Регион, организация]", size=17, color=WHITE)
text(s, 0.8, 6.42, 3.0, 0.3, "2026", size=12, color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)

pic = picture_fit(s, SHOTS / "web-dashboard.png", 7.15, 0.8, 5.85, 4.2)
pic.rotation = -3.0
pic2 = picture_fit(s, SHOTS / "desktop-login.png", 7.68, 3.92, 4.65, 2.98)
pic2.rotation = 2.0
text(s, 0.8, 6.85, 5.2, 0.25, "Демо: admin@toir-prof.ru / toir2027", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A))

# ---------------------------------------------------------------- slide 2
s = prs.slides.add_slide(BLANK)
base(s, 2, "01 · ПРОБЛЕМНАЯ ОБЛАСТЬ", "Ремонт, склад и отчётность живут порознь")
text(s, 0.8, 1.78, 6.4, 0.3, "КАК БЫЛО", size=11, color=RUST, bold=True)
problems = [
    ("Журналы и Excel", "Заявки, оборудование и склад ведутся\nв разных файлах и таблицах."),
    ("Нет связи в цехе", "Результаты работ и фото теряются,\nпока бригада не вернулась в офис."),
    ("Отчёты вручную", "Руководитель собирает цифры\nиз нескольких источников."),
]
for i, (head, body) in enumerate(problems):
    y = 2.12 + i * 1.15
    box(s, 0.8, y, 6.3, 1.0, fill=PAPER, line=LINE)
    box(s, 0.8, y, 0.06, 1.0, fill=RUST)
    text(s, 1.05, y + 0.13, 5.8, 0.3, head, size=17, bold=True, font=FONT_DISPLAY)
    text(s, 1.05, y + 0.48, 5.8, 0.45, body, size=14, color=MUTED, spacing=1.1)

text(s, 7.55, 1.78, 4.9, 0.3, "АКТУАЛЬНОСТЬ", size=11, color=GREEN, bold=True)
stats = [("3", "цеха"), ("15", "единиц оборудования"),
         ("18", "работ в графике"), ("327", "автотестов")]
for i, (num, label) in enumerate(stats):
    y = 2.12 + i * 0.86
    text(s, 7.55, y, 1.0, 0.55, num, size=28, color=BLUE, bold=True, font=FONT_DISPLAY)
    text(s, 8.45, y + 0.12, 3.8, 0.35, label, size=16, color=INK)

box(s, 0.8, 5.75, 11.73, 0.72, fill=NAVY)
text(s, 1.05, 5.93, 11.2, 0.3,
     "Нужен единый контур: оборудование → график → заявка → работа → склад → отчёт",
     size=16, color=WHITE)

# ---------------------------------------------------------------- slide 3
s = prs.slides.add_slide(BLANK)
base(s, 3, "02 · ЦЕЛЕВОЕ РЕШЕНИЕ", "Три контура и пять ролей")
contours = [
    ("ПЛАНИРОВАНИЕ", "Оборудование и паспорта\nВиды ТО и нормативы\nГрафик и следующая дата", BLUE),
    ("ИСПОЛНЕНИЕ", "Заявки и бригады\nСтарт, фото, материалы\nПриёмка мастером", RUST),
    ("УПРАВЛЕНИЕ", "Дашборд и KPI\nОтчёты PDF, CSV, XLSX\nАудит и права", GREEN),
]
for i, (head, body, color) in enumerate(contours):
    x = 0.8 + i * 3.98
    box(s, x, 1.82, 3.7, 3.0, fill=PAPER, line=LINE)
    box(s, x, 1.82, 3.7, 0.08, fill=color)
    text(s, x + 0.28, 2.05, 3.1, 0.3, head, size=13, color=color, bold=True)
    text(s, x + 0.28, 2.48, 3.15, 2.3, body, size=16, color=INK, spacing=1.35)

text(s, 0.8, 5.08, 4.0, 0.3, "РОЛИ", size=11, color=BLUE, bold=True)
roles = ["admin", "manager", "engineer", "master", "brigade_member"]
for i, role in enumerate(roles):
    tag(s, 0.8 + i * 2.38, 5.42, 2.22, role)
text(s, 0.8, 5.98, 11.6, 0.3,
     "Права проверяются на сервере: JWT, RBAC, привязка к цеху и бригаде.",
     size=14, color=MUTED)

# ---------------------------------------------------------------- slide 4
s = prs.slides.add_slide(BLANK)
base(s, 4, "03 · АРХИТЕКТУРА", "Клиенты → API → PostgreSQL")
clients = [("Web", "React / Vite", 2.05), ("Desktop", "Avalonia", 3.45), ("Android", "Kotlin", 4.85)]
for name, sub, y in clients:
    box(s, 0.8, y, 2.55, 1.05, fill=PAPER, line=BLUE, line_width=1.2)
    text(s, 1.02, y + 0.14, 2.1, 0.3, name, size=17, bold=True, font=FONT_DISPLAY)
    text(s, 1.02, y + 0.50, 2.1, 0.3, sub, size=13, color=MUTED)

for y in (2.56, 3.96, 5.36):
    arr = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(3.45), Inches(y - 0.12),
                             Inches(0.85), Inches(0.24))
    arr.fill.solid()
    arr.fill.fore_color.rgb = BLUE
    arr.line.fill.background()
    arr.shadow.inherit = False

box(s, 4.45, 1.75, 4.05, 4.7, fill=NAVY, line=None)
text(s, 4.75, 1.98, 3.5, 0.4, "C# API", size=26, color=WHITE, bold=True, font=FONT_DISPLAY)
text(s, 4.75, 2.44, 3.5, 0.3, "ASP.NET Core / .NET 10", size=13,
     color=RGBColor(0xC9, 0xD3, 0xDB))
api_items = ["74 бизнес-операции", "JWT + RBAC", "Заявки и склад", "Отчёты и импорт",
             "Идемпотентность", "Валидация и аудит"]
for i, item in enumerate(api_items):
    text(s, 4.75, 2.92 + i * 0.56, 3.4, 0.3, "·  " + item, size=14.5, color=WHITE)

arr = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(8.6), Inches(4.0),
                         Inches(0.85), Inches(0.28))
arr.fill.solid()
arr.fill.fore_color.rgb = GREEN
arr.line.fill.background()
arr.shadow.inherit = False

box(s, 9.6, 1.85, 2.95, 4.6, fill=RGBColor(0xE8, 0xEE, 0xE6), line=GREEN,
    shape=MSO_SHAPE.CAN, line_width=1.4)
text(s, 9.85, 2.58, 2.45, 0.35, "PostgreSQL 17", size=18, bold=True,
     font=FONT_DISPLAY, color=GREEN)
db_items = ["12 основных таблиц", "CHECK / FK / UNIQUE", "EXCLUDE по бригадам",
            "Триггеры статусов", "2 функции", "Процедура отчёта"]
for i, item in enumerate(db_items):
    text(s, 9.85, 3.05 + i * 0.5, 2.45, 0.3, item, size=13, color=INK)

text(s, 4.45, 6.55, 4.05, 0.25, "HTTPS/HTTP · JSON · JWT", size=11.5, color=MUTED,
     align=PP_ALIGN.CENTER)

# ---------------------------------------------------------------- slide 5
s = prs.slides.add_slide(BLANK)
base(s, 5, "04 · ДАННЫЕ", "Структура БД: 12 основных таблиц")
facts = [
    ("3НФ", "первичные и внешние ключи,\nявные правила удаления"),
    ("CHECK / FK", "статусы, приоритеты,\nтипы и даты"),
    ("EXCLUDE", "пересечение интервалов\nработ одной бригады"),
    ("Триггеры", "статусы, склад, даты,\nаудит изменений"),
]
for i, (head, body) in enumerate(facts):
    y = 1.82 + i * 1.12
    text(s, 0.8, y, 4.0, 0.3, head, size=17, color=BLUE, bold=True, font=FONT_DISPLAY)
    text(s, 0.8, y + 0.36, 4.0, 0.6, body, size=14, color=MUTED, spacing=1.08)
text(s, 0.8, 6.18, 4.1, 0.55,
     "2 SQL-функции и процедура сводного отчёта — обязательные механизмы СУБД.",
     size=13.5, color=INK, spacing=1.1)
picture_fit(s, DIAGRAMS / "class.png", 4.95, 1.72, 8.0, 4.85, border=False)
text(s, 9.5, 6.58, 3.4, 0.22, "упрощённая модель, полная схема — schema.sql", size=10,
     color=MUTED, italic=True, align=PP_ALIGN.RIGHT)

# ---------------------------------------------------------------- slide 6
s = prs.slides.add_slide(BLANK)
base(s, 6, "05 · API", "API: 74 операции в одном контракте")
groups = [
    ("Авторизация", "login · refresh · logout · me"),
    ("Организация", "users · workshops · brigades"),
    ("Оборудование", "equipment · maintenance-types · norms"),
    ("График", "schedule · upcoming · create-request"),
    ("Заявки", "CRUD · assign · start · complete"),
    ("Склад и фото", "materials · photos · usage"),
    ("Аналитика", "dashboard · analytics · violations"),
    ("Экспорт и импорт", "PDF/CSV/XLSX · CSV/XLSX"),
]
for i, (head, body) in enumerate(groups):
    col = i % 2
    row = i // 2
    x = 0.8 + col * 3.15
    y = 1.82 + row * 1.12
    box(s, x, y, 2.95, 0.98, fill=PAPER, line=LINE)
    text(s, x + 0.18, y + 0.10, 2.6, 0.3, head, size=16, color=BLUE, bold=True)
    text(s, x + 0.18, y + 0.47, 2.65, 0.4, body, size=11.5, color=MUTED, spacing=1.05)

box(s, 7.35, 1.82, 5.18, 4.55, fill=NAVY)
text(s, 7.62, 2.0, 4.7, 0.3, "ФОРМАТ ОТВЕТА", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 7.62, 2.34, 4.65, 0.45, "JSON camelCase · единые ошибки", size=16, color=WHITE)
text(s, 7.62, 2.72, 4.65, 0.45, "{ error, message, details } · пагинация", size=13,
     color=RGBColor(0xD9, 0xE1, 0xE8))
text(s, 7.62, 3.35, 4.7, 0.3, "БЕЗОПАСНОСТЬ", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
sec = ["JWT access 1 ч · refresh 7 дней", "Argon2id, ротация и отзыв токенов",
       "RBAC: 5 ролей, цех и бригада", "100 запросов/мин · вход 10/мин"]
for i, item in enumerate(sec):
    text(s, 7.62, 3.70 + i * 0.42, 4.65, 0.3, "·  " + item, size=13.5,
         color=RGBColor(0xE8, 0xE2, 0xD5))
text(s, 7.62, 5.55, 4.65, 0.55,
     "Swagger UI: /docs · OpenAPI: /openapi.json · health: /health",
     size=12, color=RGBColor(0xA9, 0xB4, 0xBE), spacing=1.1)
text(s, 0.8, 6.5, 6.2, 0.3, "74 операции · /api/v1 · идемпотентность ключевых POST",
     size=13, color=MUTED)

# ---------------------------------------------------------------- slide 7
s = prs.slides.add_slide(BLANK)
base(s, 7, "06 · DESKTOP", "Десктоп мастера: решения в цехе")
picture_fit(s, SHOTS / "desktop-dashboard.png", 0.8, 1.75, 8.3, 5.05)
bullets(s, 9.35, 1.84, 3.2, [
    "Вход с выбором адреса API",
    "Заявки: назначение, старт, завершение, приёмка",
    "Оборудование, график ТО и материалы",
    "Отчёты: предпросмотр и экспорт",
    "Все экраны проверяются headless-тестами",
], size=16, gap=10)
text(s, 9.35, 6.5, 3.2, 0.25, "Avalonia 11 · .NET 10 · 114 тестов", size=12,
     color=MUTED, italic=True)

# ---------------------------------------------------------------- slide 8
s = prs.slides.add_slide(BLANK)
base(s, 8, "07 · WEB", "Веб-клиент: рабочее место руководителя")
picture_fit(s, SHOTS / "web-dashboard.png", 0.8, 1.75, 8.3, 5.05)
bullets(s, 9.35, 1.84, 3.2, [
    "Дашборд с KPI, статусами, простоями и нарушениями",
    "Аналитика по заявкам, материалам и графику",
    "Заявки, оборудование и справочники",
    "Отчёты PDF, CSV, XLSX и печать A4",
    "Адаптивная вёрстка, SSE и автообновление",
], size=16, gap=10)
text(s, 9.35, 6.5, 3.2, 0.25, "React 18 · TypeScript · Vite · 110 тестов", size=12,
     color=MUTED, italic=True)

# ---------------------------------------------------------------- slide 9
s = prs.slides.add_slide(BLANK)
base(s, 9, "08 · СРАВНЕНИЕ", "Desktop и Web: одна логика, разные сценарии")
rows = [
    ["Критерий", "Desktop (Avalonia)", "Web (React)"],
    ["Назначение", "мастер цеха, оперативная работа", "руководитель, инженер, администратор"],
    ["Платформа", "Windows, macOS, Linux · EXE", "браузер, адаптивная вёрстка"],
    ["Сильные сценарии", "заявки, приёмка, график, материалы", "дашборд, аналитика, отчёты, администрирование"],
    ["Ограничения", "черновики не синхронизируются", "SSE (WebSocket не требуется)"],
    ["Тесты", "114 headless", "110 Vitest"],
    ["Запуск", "start.cmd -Desktop", "localhost:5173"],
]
table(s, 0.8, 1.8, 11.73, rows, [2.55, 4.55, 4.63], font_size=14, row_h=0.6,
      header_size=15)
text(s, 0.8, 6.35, 11.7, 0.35,
     "Общий API и RBAC исключают расхождение прав и бизнес-правил между клиентами.",
     size=15, color=MUTED)

# ---------------------------------------------------------------- slide 10
s = prs.slides.add_slide(BLANK)
base(s, 10, "09 · ANDROID", "Android: работа не заканчивается без сети")
box(s, 0.95, 1.72, 3.0, 4.95, fill=NAVY, line=None,
    shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
box(s, 1.12, 1.95, 2.66, 4.5, fill=PAPER, line=None,
    shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.04)
text(s, 1.32, 2.12, 2.3, 0.25, "ТОиР-Проф", size=12, color=BLUE, bold=True)
text(s, 1.32, 2.38, 2.3, 0.2, "Заявки бригады", size=9.5, color=MUTED)
phone = [("Z-2026-000018", "Токарный станок · Цех №1"),
         ("Начать работу", "фактическое время"),
         ("Фото до ремонта", "JPEG/PNG до 5 МБ"),
         ("Завершить", "отчёт и материалы")]
for i, (head, sub) in enumerate(phone):
    y = 2.72 + i * 0.86
    box(s, 1.30, y, 2.3, 0.7, fill=CREAM, line=LINE)
    text(s, 1.42, y + 0.09, 2.05, 0.22, head, size=10, bold=True)
    text(s, 1.42, y + 0.33, 2.05, 0.2, sub, size=8.2, color=MUTED)
text(s, 1.3, 6.15, 2.3, 0.2, "схема экрана", size=8.5, color=MUTED,
     italic=True, align=PP_ALIGN.CENTER)

section(s, 4.5, 1.78, 8.1, "ОФЛАЙН-ОЧЕРЕДЬ",
        "Последние заявки, фото и операции хранятся отдельно\nдля каждого пользователя и сервера.", BLUE, 11, 16)
section(s, 4.5, 3.0, 8.1, "СИНХРОНИЗАЦИЯ",
        "Кнопка отправляет очередь; при конфликте операции\nпо заявке останавливаются до сверки.", BLUE, 11, 16)
section(s, 4.5, 4.22, 8.1, "РОЛИ",
        "Бригадир начинает и завершает работы, загружает фото.\nРядовой член бригады видит заявки своей бригады.", BLUE, 11, 16)
box(s, 4.5, 5.55, 8.0, 0.95, fill=RGBColor(0xF3, 0xE5, 0xD8), line=GOLD)
text(s, 4.72, 5.70, 7.6, 0.65,
     "FCM не подключён: уведомления локальные.\nФоновая синхронизация — WorkManager, от 15 минут.",
     size=14, color=INK, spacing=1.12)

# ---------------------------------------------------------------- slide 11
s = prs.slides.add_slide(BLANK)
base(s, 11, "10 · КАЧЕСТВО", "327 тестов и 163 требования")
nums = [("77", "backend", "xUnit + PostgreSQL"), ("114", "desktop", "Avalonia headless"),
        ("110", "web", "Vitest"), ("26", "android", "JUnit unit")]
for i, (num, name, sub) in enumerate(nums):
    x = 0.8 + i * 2.98
    box(s, x, 1.8, 2.75, 1.35, fill=PAPER, line=LINE)
    text(s, x + 0.2, 1.92, 1.2, 0.55, num, size=30, color=BLUE, bold=True,
         font=FONT_DISPLAY)
    text(s, x + 0.2, 2.49, 2.3, 0.25, name, size=14, color=INK, bold=True)
    text(s, x + 0.2, 2.78, 2.3, 0.25, sub, size=10.5, color=MUTED)

text(s, 0.8, 3.42, 3.0, 0.9, "327", size=54, color=NAVY, bold=True, font=FONT_DISPLAY)
text(s, 0.8, 4.32, 3.4, 0.4, "автоматических тестов", size=16, color=INK)
text(s, 0.8, 5.0, 3.3, 0.3, "163 требования", size=20, color=BLUE, bold=True,
     font=FONT_DISPLAY)
text(s, 0.8, 5.4, 3.5, 0.6, "161 реализовано · 1 частично\n0 нет · 1 н/п",
     size=14, color=MUTED, spacing=1.2)
rows = [
    ["Проверка", "Результат"],
    ["backend + desktop + web + Android", "327 тестов в четырёх наборах"],
    ["Android lint / assembleDebug", "0 ошибок / APK собран"],
    ["Аудит требований", "161 / 1 / 0 / 1"],
]
table(s, 4.5, 3.42, 8.03, rows, [4.7, 3.33], font_size=14, row_h=0.62,
      header_size=15)
text(s, 4.5, 6.15, 8.0, 0.55,
     "Instrumentation-тесты требуют устройства или эмулятора\nи в общий прогон без adb не входят.",
     size=13, color=MUTED, italic=True, spacing=1.15)

# ---------------------------------------------------------------- slide 12
s = prs.slides.add_slide(BLANK)
base(s, 12, "11 · ДОКУМЕНТАЦИЯ", "Документация как часть поставки")
docs = [
    ("USER-GUIDE", "Роли, клиенты и сценарии.\nMarkdown, DOCX и PDF.", BLUE),
    ("DEPLOYMENT", "Установка, LAN, HTTPS,\nbackup и обновление.", GREEN),
    ("diagrams/", "Use Case, Activity, Class\nв PNG, SVG и PDF.", RUST),
    ("OpenAPI", "Swagger /docs,\nJSON-контракт API.", BLUE),
    ("presentation/", "15 слайдов,\nPPTX и PDF.", GREEN),
    ("ИИ-ассистент", "Код, тесты и тексты;\nпроверка сборкой и тестами.", RUST),
]
for i, (head, body, color) in enumerate(docs):
    x = 0.8 + (i % 3) * 3.95
    y = 1.82 + (i // 3) * 2.05
    card(s, x, y, 3.7, 1.8, head, body, color, head_size=17, body_size=14.5)
text(s, 0.8, 6.18, 11.7, 0.35,
     "163 требования и сквозной чек-лист реализации — в requirements/IMPLEMENTATION-CHECKLIST.md",
     size=14, color=MUTED)

# ---------------------------------------------------------------- slide 13
s = prs.slides.add_slide(BLANK)
base(s, 13, "12 · ДЕМОНСТРАЦИЯ", "Демонстрация: пять сценариев")
rows = [
    ["№", "Сценарий", "Ожидаемый результат"],
    ["1", "Вход и роли: admin, manager, engineer, master, brigade", "разные меню и горизонты видимости"],
    ["2", "Создание и назначение заявки", "номер, бригада, проверка пересечений"],
    ["3", "Старт, фото «до» и списание материалов", "статус «В работе», остаток уменьшен"],
    ["4", "Завершение, приёмка и закрытие", "следующая дата ТО в графике"],
    ["5", "Отчёты и аналитика", "PDF/CSV/XLSX, KPI и простои"],
]
table(s, 0.8, 1.8, 11.73, rows, [0.75, 6.3, 4.68], font_size=14, row_h=0.68,
      header_size=15)
text(s, 0.8, 6.22, 11.7, 0.35,
     "Резерв: офлайн-очередь Android и восстановление базы из backup.",
     size=14, color=MUTED)

# ---------------------------------------------------------------- slide 14
s = prs.slides.add_slide(BLANK)
base(s, 14, "13 · ИТОГИ", "Что получилось и что впереди")
box(s, 0.8, 1.82, 5.75, 3.5, fill=PAPER, line=LINE)
text(s, 1.05, 2.0, 5.2, 0.35, "РЕЗУЛЬТАТ", size=11, color=GREEN, bold=True)
text(s, 1.05, 2.35, 5.2, 3.2,
     "✓  Полностью C#-only запуск и сборка\n"
     "✓  74 бизнес-операции и PostgreSQL 17\n"
     "✓  Четыре клиента на одном API\n"
     "✓  327 автоматических тестов\n"
     "✓  Документация, backup, LAN и Docker",
     size=16, color=INK, spacing=1.55)
box(s, 6.7, 1.82, 5.83, 3.5, fill=PAPER, line=LINE)
text(s, 6.95, 2.0, 5.3, 0.35, "ОГРАНИЧЕНИЯ И ПЛАНЫ", size=11, color=RUST, bold=True)
text(s, 6.95, 2.35, 5.3, 3.2,
     "·  Web: SSE (WebSocket не требуется)\n"
     "·  Android: локальные уведомления, без FCM\n"
     "·  Desktop: черновики только локально\n"
     "·  Внешняя 1С — заглушка\n"
     "·  Нужны security-аудит и тест восстановления",
     size=16, color=INK, spacing=1.42)
box(s, 0.8, 5.62, 11.73, 0.72, fill=NAVY)
text(s, 1.05, 5.80, 11.2, 0.3,
     "Следующий шаг: боевой аудит безопасности и проверка backup на реальных объёмах",
     size=15, color=WHITE)

# ---------------------------------------------------------------- slide 15
s = prs.slides.add_slide(BLANK)
bg(s, NAVY)
box(s, 0, 0, 0.12, 7.5, fill=RUST)
text(s, 0.8, 0.62, 6.4, 0.3, "КОНТАКТЫ", size=11, color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 1.0, 7.0, 0.8, "Спасибо за внимание", size=40, color=WHITE, bold=True,
     font=FONT_DISPLAY)
text(s, 0.8, 1.9, 6.6, 0.5, "ТОиР-Проф · учебный стенд · 2026", size=18,
     color=RGBColor(0xC9, 0xD3, 0xDB))
rule(s, 0.8, 2.55, 1.5, RUST, 2.5)
text(s, 0.8, 2.85, 6.2, 0.3, "ФИО конкурсанта", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 3.12, 6.4, 0.4, "[Фамилия Имя Отчество]", size=18, color=WHITE)
text(s, 0.8, 3.65, 6.2, 0.3, "Регион / организация", size=11,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 3.92, 6.4, 0.4, "[Регион, организация]", size=18, color=WHITE)
text(s, 0.8, 4.45, 6.2, 0.3, "Email", size=11, color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 0.8, 4.72, 6.4, 0.4, "[email]", size=18, color=WHITE)
text(s, 0.8, 5.55, 6.3, 0.3, "Демо: admin@toir-prof.ru / toir2027", size=14,
     color=RGBColor(0xD9, 0xE1, 0xE8))
text(s, 0.8, 5.9, 6.3, 0.3, "http://localhost:5173 · http://127.0.0.1:5188/docs", size=12,
     color=RGBColor(0xA9, 0xB4, 0xBE))
text(s, 0.8, 6.55, 6.3, 0.3, "Документы: docs/README.md", size=12,
     color=RGBColor(0xA9, 0xB4, 0xBE))

pic = picture_fit(s, SHOTS / "web-analytics.png", 7.7, 1.35, 5.1, 3.6)
pic.rotation = -2.5
box(s, 7.9, 5.1, 4.8, 1.25, fill=DARK_CARD, line=DARK_LINE)
text(s, 8.12, 5.25, 4.4, 0.3, "В РЕЗЕРВЕ", size=9,
     color=RGBColor(0xD7, 0xBE, 0x9A), bold=True)
text(s, 8.12, 5.55, 4.4, 0.7,
     "Аналитика: статусы, простои,\nматериалы и выполнение графика",
     size=12, color=WHITE, spacing=1.15)
footer(s, 15, dark=True)

prs.save(OUT)
print(f"saved {OUT} ({OUT.stat().st_size} bytes), slides: {len(prs.slides)}")
