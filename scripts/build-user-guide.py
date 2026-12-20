"""Build the local user guide PDF with ReportLab. No network or paid service."""
from pathlib import Path
import re
import shutil
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer,
    PageBreak, Table, TableStyle, Preformatted,
)
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs/GUIDE_UTILISATEUR.md"
OUTPUT = ROOT / "docs/DJ Library Assistant - Guide utilisateur.pdf"
VERSION = "0.5.1"

for name, filename in [
    ("Guide", "segoeui.ttf"), ("GuideBold", "segoeuib.ttf"),
    ("GuideItalic", "segoeuii.ttf"), ("GuideMono", "consola.ttf"),
]:
    pdfmetrics.registerFont(TTFont(name, str(Path("C:/Windows/Fonts") / filename)))
pdfmetrics.registerFontFamily("Guide", normal="Guide", bold="GuideBold", italic="GuideItalic", boldItalic="GuideBold")

INK = colors.HexColor("#172329")
MUTED = colors.HexColor("#56636A")
ACCENT = colors.HexColor("#42672B")
LIGHT = colors.HexColor("#F1F5ED")
BORDER = colors.HexColor("#DCE3DE")
WIDTH, HEIGHT = A4
MARGIN = 47
CONTENT = WIDTH - 2 * MARGIN

STYLES = {
    "body": ParagraphStyle("Body", fontName="Guide", fontSize=10, leading=14.4, textColor=INK, spaceAfter=7.5),
    "title": ParagraphStyle("Title", fontName="GuideBold", fontSize=31, leading=37, textColor=INK, spaceAfter=12),
    "h1": ParagraphStyle("H1", fontName="GuideBold", fontSize=23, leading=29, textColor=INK, spaceAfter=15, keepWithNext=True),
    "h2": ParagraphStyle("H2", fontName="GuideBold", fontSize=17, leading=22, textColor=ACCENT, spaceAfter=14, keepWithNext=True),
    "h3": ParagraphStyle("H3", fontName="GuideBold", fontSize=11.3, leading=16, textColor=ACCENT, spaceBefore=9, spaceAfter=6, keepWithNext=True),
    "bullet": ParagraphStyle("Bullet", fontName="Guide", fontSize=10, leading=14.4, textColor=INK, leftIndent=15, firstLineIndent=0, bulletIndent=0, spaceAfter=5),
    "quote": ParagraphStyle("Quote", fontName="Guide", fontSize=9.5, leading=14, textColor=INK, borderColor=BORDER, borderWidth=.6, borderPadding=11, backColor=LIGHT, spaceBefore=9, spaceAfter=13),
    "cell": ParagraphStyle("Cell", fontName="Guide", fontSize=9, leading=12.5, textColor=INK),
    "th": ParagraphStyle("TH", fontName="GuideBold", fontSize=9, leading=12.5, textColor=colors.white),
    "code": ParagraphStyle("Code", fontName="GuideMono", fontSize=8.6, leading=12.5, textColor=INK, backColor=colors.HexColor("#F3F5F6"), borderPadding=10, spaceBefore=5, spaceAfter=13),
}


def inline(text):
    text = escape(text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"`([^`]+)`", r'<font name="GuideMono">\1</font>', text)
    text = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)",r'<link href="\2" color="#42672B">\1</link>',text)
    return text


class GuideDoc(BaseDocTemplate):
    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph) and flowable.style.name in ("Title", "H1"):
            label = flowable.getPlainText()
            if not hasattr(self, "bookmarks"):
                self.bookmarks = []
            self.bookmarks.append((label, self.page - 1))


class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.states = []

    def showPage(self):
        self.states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self.states)
        for state in self.states:
            self.__dict__.update(state)
            self.saveState()
            self.setStrokeColor(BORDER)
            self.setLineWidth(.6)
            self.line(MARGIN, 39, WIDTH-MARGIN, 39)
            self.setFont("Guide", 8)
            self.setFillColor(MUTED)
            self.drawString(MARGIN, 25, f"DJ Library Assistant  •  Guide utilisateur  •  Version {VERSION}")
            self.drawRightString(WIDTH-MARGIN, 25, f"{self._pageNumber} / {total}")
            self.restoreState()
            super().showPage()
        super().save()


def header(c, doc):
    c.saveState()
    c.setFillColor(ACCENT)
    c.rect(MARGIN, HEIGHT-35, 20, 3, fill=1, stroke=0)
    c.setFont("GuideBold", 8)
    c.drawString(MARGIN+29, HEIGHT-35, "DJ LIBRARY ASSISTANT")
    c.setFont("Guide", 8)
    c.setFillColor(MUTED)
    c.drawRightString(WIDTH-MARGIN, HEIGHT-35, "GUIDE PRATIQUE / WINDOWS")
    c.restoreState()


def render_table(lines):
    rows = [[cell.strip() for cell in line.strip().strip("|").split("|")] for line in lines]
    rows = [row for row in rows if not all(re.fullmatch(r":?-+:?", cell) for cell in row)]
    count = len(rows[0])
    widths = [CONTENT*.29, CONTENT*.71] if count == 2 else [CONTENT*.18, CONTENT*.43, CONTENT*.39]
    if rows[0][0] == "Morceau recherché":
        widths = [CONTENT*.26, CONTENT*.30, CONTENT*.44]
    data = [[Paragraph(inline(cell), STYLES["th" if i == 0 else "cell"]) for cell in row] for i, row in enumerate(rows)]
    table = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#F6F8F5"), colors.white]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LINEBELOW", (0, 1), (-1, -1), .35, BORDER),
    ]))
    return [table, Spacer(1, 9)]


def build():
    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    story = []
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        if line == "<!-- pagebreak -->":
            story.append(PageBreak()); i += 1; continue
        if line.startswith("```"):
            code = []; i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                code.append(lines[i]); i += 1
            story.append(Preformatted("\n".join(code), STYLES["code"])); i += 1; continue
        if line.startswith("|"):
            table = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table.append(lines[i]); i += 1
            story.extend(render_table(table)); continue
        if line.startswith("# "):
            cover = len(story) == 0
            if cover: story.append(Spacer(1, 31))
            story.append(Paragraph(inline(line[2:]), STYLES["title" if cover else "h1"]))
        elif line.startswith("## "):
            story.append(Paragraph(inline(line[3:]), STYLES["h2"]))
        elif line.startswith("### "):
            story.append(Paragraph(inline(line[4:]), STYLES["h3"]))
        elif line.startswith("> "):
            story.append(Paragraph(inline(line[2:]), STYLES["quote"]))
        elif line.startswith("- "):
            story.append(Paragraph(inline(line[2:]), STYLES["bullet"], bulletText="•"))
        elif re.match(r"^\d+\. ", line):
            number, body = line.split(". ", 1)
            story.append(Paragraph(inline(body), STYLES["bullet"], bulletText=f"{number}."))
        else:
            story.append(Paragraph(inline(line), STYLES["body"]))
        i += 1
    doc = GuideDoc(str(OUTPUT), pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN, topMargin=64, bottomMargin=55, title="DJ Library Assistant — Guide utilisateur", author="DJ Library Assistant", subject="Prise en main et préparation musicale locale", lang="fr-FR")
    doc.addPageTemplates(PageTemplate(id="Guide", frames=[Frame(MARGIN, 55, CONTENT, HEIGHT-119, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=header))
    doc.build(story, canvasmaker=NumberedCanvas)
    # Final page references are available after the numbered canvas has saved.
    reader = PdfReader(OUTPUT)
    writer = PdfWriter()
    writer.append(reader, import_outline=False)
    writer.add_metadata(dict(reader.metadata))
    for label, page_number in doc.bookmarks:
        writer.add_outline_item(label, page_number)
    temporary = OUTPUT.with_suffix(".tmp.pdf")
    with temporary.open("wb") as stream:
        writer.write(stream)
    temporary.replace(OUTPUT)
    destination = ROOT / "release" / OUTPUT.name
    shutil.copy2(OUTPUT, destination)
    shutil.copy2(SOURCE, ROOT / "release" / SOURCE.name)
    print(OUTPUT)
    print(destination)


if __name__ == "__main__":
    build()
