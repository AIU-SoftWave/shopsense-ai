"""Build docs/ShopSense_AI_Presentation.pptx mirroring slides.html (Issue #14).

Reproducible build pack: python docs/presentation/build_pptx.py
Content, metrics and layout mirror the HTML/WeasyPrint deck exactly:
12 slides, every text run >= 18pt, report font families by name
(Newsreader / Source Serif 4 / Archivo / IBM Plex Mono), genuine
deployed-app screenshots embedded, speaker notes loaded from the
tracked speaker_notes.json in this directory (clean-clone safe;
no dependency on untracked files under projects/).

Font embedding: python-pptx cannot embed fonts into PPTX (the OOXML
font-embedding parts are not supported by the library), so the PDF
(docs/ShopSense_AI_Presentation.pdf, fonts embedded by WeasyPrint)
is the authoritative artifact. Install the four families from
docs/report/fonts/ locally for pixel-accurate PPTX rendering.
"""
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Emu, Inches, Pt

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "docs" / "ShopSense_AI_Presentation.pptx"
SHOTS = HERE / "screenshots"
NOTES_PATH = HERE / "speaker_notes.json"
TEST_SESSIONS = "2,441 test sessions"

PAPER = RGBColor(0xFB, 0xFA, 0xF7)
INK = RGBColor(0x16, 0x18, 0x1D)
PINE = RGBColor(0x0F, 0x5B, 0x4E)
BRICK = RGBColor(0xB5, 0x48, 0x2B)
MUT = RGBColor(0x5C, 0x61, 0x69)
DIV = RGBColor(0xD8, 0xD3, 0xC8)
TEAL_LT = RGBColor(0x8F, 0xC1, 0xB4)
GREY_LT = RGBColor(0xB9, 0xBE, 0xC6)

SERIF_D = "Newsreader"
SERIF = "Source Serif 4"
SANS = "Archivo"
MONO = "IBM Plex Mono"

prs = Presentation()
prs.slide_width = Emu(12192000)  # 13.333 in, PowerPoint widescreen
prs.slide_height = Inches(7.5)
cp = prs.core_properties
_now = datetime.now(timezone.utc).replace(tzinfo=None)
cp.title = "ShopSense AI — Intelligent E-Commerce Purchase Prediction & Behavioral Analytics"
cp.subject = "Data Mining (AIE323) — Alamein International University"
cp.author = "ShopSense AI Team"
cp.last_modified_by = "ShopSense AI Team"
cp.keywords = "ShopSense AI, AIE323, purchase prediction, K-Means, SHAP"
cp.comments = "16:9 deck. PDF (WeasyPrint, embedded fonts) is authoritative; PPTX references the report font families by name."
cp.created = _now
cp.modified = _now
BLANK = prs.slide_layouts[6]


def slide(bg=PAPER):
    s = prs.slides.add_slide(BLANK)
    r = s.shapes.add_shape(1, 0, 0, prs.slide_width, prs.slide_height)
    r.fill.solid(); r.fill.fore_color.rgb = bg
    r.line.fill.background()
    r.shadow.inherit = False
    return s


def tx(s, x, y, w, text, size=18, font=SANS, color=INK, bold=False, italic=False, align=PP_ALIGN.LEFT, h=0.6):
    box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    lines = text.split("\n")
    for i, ln in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = ln
        p.alignment = align
        for run in p.runs:
            run.font.size = Pt(size)
            run.font.name = font
            run.font.color.rgb = color
            run.font.bold = bold
            run.font.italic = italic
    return box


def header(s, n, kicker, title):
    tx(s, 0.7, 0.45, 11.9, f"{n:02d} · {kicker}".upper(), 18, MONO, PINE)
    tx(s, 0.7, 0.85, 11.9, title, 40, SERIF_D, INK, bold=True, h=1.3)


def footer(s, n):
    tx(s, 0.7, 7.02, 9.0, "ShopSense AI · AIE323", 18, MONO, MUT)
    tx(s, 11.2, 7.02, 1.43, f"{n:02d} / 12", 18, MONO, MUT, align=PP_ALIGN.RIGHT)


def rect(s, x, y, w, h, fill):
    r = s.shapes.add_shape(1, Inches(x), Inches(y), Inches(w), Inches(h))
    r.fill.solid(); r.fill.fore_color.rgb = fill
    r.line.fill.background()
    r.shadow.inherit = False
    return r


def hline(s, x, y, w, color=DIV, weight=1.0):
    ln = s.shapes.add_connector(1, Inches(x), Inches(y), Inches(x + w), Inches(y))
    ln.line.color.rgb = color
    ln.line.width = Pt(weight)
    return ln


def style_table(tbl):
    tbl.first_row = False
    tbl.horz_banding = False
    for row in tbl.rows:
        for cell in row.cells:
            cell.fill.solid()
            cell.fill.fore_color.rgb = PAPER
            cell.margin_top = Inches(0.06); cell.margin_bottom = Inches(0.06)
            cell.margin_left = Inches(0.12); cell.margin_right = Inches(0.12)


def notes(s, text):
    if text:
        s.notes_slide.placeholders[1].text = text


# speaker notes from the tracked JSON source (clean-clone reproducible)
with open(NOTES_PATH, encoding="utf-8") as fh:
    _notes_by_slide = json.load(fh)


def note_text(i):
    return _notes_by_slide.get(str(i + 1), "")


# 1 · COVER
s = slide(INK)
tx(s, 0.7, 0.6, 11.9, "DATA MINING · AIE323 · ALAMEIN INTERNATIONAL UNIVERSITY", 18, MONO, TEAL_LT)
tx(s, 0.7, 1.15, 11.9, "ShopSense AI", 72, SERIF_D, PAPER, bold=True, h=1.6)
tx(s, 0.7, 2.7, 11.9, "Intelligent e-commerce purchase prediction & behavioural analytics", 26, SERIF, PAPER, italic=True)
tx(s, 0.7, 3.7, 11.9, "TEAM\nMohamed Hosny · Mostafa Abozead · Muhammed Hany\nAhmed Saleh · Mohamed Soliman · Mostafa Elbhary", 18, SANS, PAPER, h=1.4)
hline(s, 0.7, 5.5, 11.93, RGBColor(0x3A, 0x3F, 0x47), 1.0)
for i, (v, k) in enumerate([("12,330", "sessions (UCI)"), ("0.7521", "held-out PR-AUC"), ("3", "K-Means personas"), ("0.1565", "no-skill PR-AUC floor")]):
    x = 0.7 + i * 2.95
    tx(s, x, 5.7, 3.0, v, 40, SERIF_D, PAPER, bold=True)
    tx(s, x, 6.55, 3.0, k, 18, SANS, GREY_LT)
tx(s, 0.7, 7.02, 9.0, "shopsense.asaleh.dev", 18, MONO, GREY_LT)
tx(s, 11.2, 7.02, 1.43, "01 / 12", 18, MONO, GREY_LT, align=PP_ALIGN.RIGHT)
notes(s, note_text(0))

# 2 · PROBLEM
s = slide()
header(s, 2, "Problem & motivation", "Most sessions never buy — and nobody can tell which will.")
tx(s, 0.7, 2.28, 7.6, "ShopSense AI scores intent, segments behaviour, and explains every prediction — so attention goes to likely buyers. PageValues accrues late; early scores under-read (L1).", 18, SERIF, h=1.3)
s.shapes.add_picture(str(SHOTS / "overview_crop.png"), Inches(0.7), Inches(3.5), width=Inches(11.93))
tx(s, 0.7, 5.05, 11.9, "Live app · / (overview) · shopsense.asaleh.dev", 18, MONO, MUT)
footer(s, 2)
notes(s, note_text(1))

# 3 · DATASET & EDA chart
s = slide()
header(s, 3, "Dataset & EDA", "Conversion is concentrated, not uniform.")
tx(s, 0.7, 2.1, 7.6, "Conversion concentrates in November, and in sessions reaching valuable pages.", 18, SERIF, h=0.6)
months = [("Feb", 1.63), ("Mar", 10.07), ("May", 10.85), ("June", 10.07), ("Jul", 15.28),
          ("Aug", 17.55), ("Sep", 19.20), ("Oct", 20.95), ("Nov", 25.35), ("Dec", 12.51)]
base_y, scale = 5.3, 2.0 / 28
for i, (m, v) in enumerate(months):
    x = 0.9 + i * 1.13
    h = max(0.06, v * scale)
    rect(s, x, base_y - h, 0.72, h, BRICK if m == "Nov" else PINE)
    tx(s, x - 0.2, base_y - h - 0.42, 1.15, f"{v:.2f}", 18, MONO, INK, align=PP_ALIGN.CENTER)
    tx(s, x - 0.2, base_y + 0.12, 1.15, m, 18, SANS, MUT, align=PP_ALIGN.CENTER)
hline(s, 0.7, base_y, 11.93, INK, 1.5)
tx(s, 0.7, 5.85, 9.0, "Monthly conversion (%); November in brick; overall 15.47%.\nPageValues\u00a0>\u00a00 converts at 56.34%, PageValues\u00a0=\u00a00 at\u00a03.85%.", 18, SANS, MUT, h=0.8)
tx(s, 0.7, 6.55, 7.6, "Source: artifacts/eda_summary.json", 18, MONO, MUT, h=0.4)
footer(s, 3)
notes(s, note_text(2))

# 4 · PREPARATION
s = slide()
header(s, 4, "Preparation & leakage prevention", "The data is split first, and preprocessing is fitted on training folds only.")
tx(s, 0.7, 2.35, 7.6, "The test set is scored once, at the end. Zero missing values; outliers retained via RobustScaler.", 18, SERIF, h=1.0)
steps = [("1 · Dedupe", "125 duplicates removed\n12,330 to 12,205"),
         ("2 · Split", "Stratified 80/20, seed 42\n9,764 / 2,441 sessions"),
         ("3 · Engineer", "6 features from raw counts, durations, month"),
         ("4 · Fit prep", "RobustScaler + one-hot, fitted on train folds"),
         ("5 · Matrix", "80 columns: 16 numeric + 64 one-hot")]
for i, (lab, body) in enumerate(steps):
    x = 0.7 + i * 2.48
    rect(s, x, 3.5, 2.15, 0.06, BRICK if i == 4 else PINE)
    tx(s, x, 3.7, 2.15, lab, 18, MONO, PINE)
    tx(s, x, 4.35, 2.15, body, 18, h=1.4)
tx(s, 0.7, 6.35, 7.6, "Source: preprocessing_summary.json", 18, MONO, MUT)
footer(s, 4)
notes(s, note_text(3))

# 5 · ABLATION
s = slide()
header(s, 5, "Features & PageValues ablation", "PageValues carries the model.")
tx(s, 0.7, 2.1, 7.6, "Without PageValues, a near-checkout proxy (L1), held-out PR-AUC falls from 0.7521 to 0.3739.", 18, SERIF, h=1.0)
tx(s, 0.7, 3.0, 7.6, "Pine = full model · brick = without PageValues", 18, MONO, MUT)
groups = [("PR-AUC", 0.7521, 0.3739), ("ROC-AUC", 0.9368, 0.7941), ("F1", 0.6920, 0.4565)]
base_y = 5.9
for gi, (lab, full, wo) in enumerate(groups):
    gx = 1.9 + gi * 3.6
    for j, (v, col) in enumerate([(full, PINE), (wo, BRICK)]):
        x = gx + j * 1.05
        h = v * 2.3
        rect(s, x, base_y - h, 0.8, h, col)
        tx(s, x - 0.25, base_y - h - 0.42, 1.35, f"{v:.4f}", 18, MONO, INK, align=PP_ALIGN.CENTER)
    tx(s, gx, base_y + 0.12, 1.9, lab, 18, MONO, MUT, align=PP_ALIGN.CENTER)
hline(s, 0.7, base_y, 11.93, INK, 1.5)
tx(s, 0.7, 6.55, 7.6, "Source: metrics.json", 18, MONO, MUT)
footer(s, 5)
notes(s, note_text(4))

# 6 · MODELS (stage table)
s = slide()
header(s, 6, "Models & evaluation", "Strategy selection, tuning, and held-out testing are three stages that must never be mixed.")
tx(s, 0.7, 2.35, 7.6, "Each number answers a different question, on different data.", 18, SERIF, h=0.6)
rows = [("Stage (LightGBM, raw)", "PR-AUC", "Evaluation data"),
        ("Strategy selection — default parameters, 12-run CV comparison", "0.7434", "5-fold CV, train"),
        ("Tuned winner — randomised-search best score", "0.7495", "5-fold CV, train"),
        ("Held-out test — scored once, threshold 0.298329", "0.7521", TEST_SESSIONS),
        ("Logistic Regression baseline (held-out, threshold 0.5)", "0.6534", TEST_SESSIONS),
        ("No-skill floor (test prevalence, 382 / 2,441)", "0.1565", TEST_SESSIONS)]
tbl_shape = s.shapes.add_table(len(rows), 3, Inches(0.7), Inches(3.0), Inches(11.93), Inches(2.9))
tbl = tbl_shape.table
style_table(tbl)
tbl.columns[0].width = Inches(6.6); tbl.columns[1].width = Inches(1.9); tbl.columns[2].width = Inches(3.43)
for ri, row in enumerate(rows):
    for ci, val in enumerate(row):
        cell = tbl.cell(ri, ci)
        cell.text = ""
        p = cell.text_frame.paragraphs[0]
        run = p.add_run(); run.text = val
        run.font.size = Pt(18)
        run.font.name = MONO if (ri == 0 or ci > 0) else SANS
        run.font.color.rgb = PINE if ri == 0 else INK
        run.font.bold = (ri == 0 or ri == 3)
tx(s, 0.7, 6.15, 7.6, "Source: metrics.json (winner, cv_comparison)", 18, MONO, MUT, h=0.4)
footer(s, 6)
notes(s, note_text(5))

# 7 · PERSONAS (train table)
s = slide()
header(s, 7, "K-Means segmentation", "K-Means finds three behavioural personas that describe completed sessions.")
tx(s, 0.7, 2.35, 7.6, "k = 3 at the silhouette peak (0.3951). PageValues is an input — gaps are partly definitional.", 18, SERIF, h=0.6)
rows = [("Persona", "Sessions", "Conv. train / test", "PageValues", "Prod. pages", "Bounce rate"),
        ("Product Explorers (C0)", "7,226", "14.99% / 14.13%", "5.96", "26.06", "0.0096"),
        ("Deep Researchers (C1)", "1,849", "23.80% / 27.65%", "8.10", "66.76", "0.0074"),
        ("Quick Bouncers (C2)", "689", "0.44% / 0.53%", "0.00", "2.47", "0.1667")]
tbl_shape = s.shapes.add_table(len(rows), 6, Inches(0.7), Inches(3.0), Inches(11.93), Inches(2.5))
tbl = tbl_shape.table
style_table(tbl)
for ci, w in enumerate([3.08, 1.63, 2.62, 1.74, 1.43, 1.43]):
    tbl.columns[ci].width = Inches(w)
for ri, row in enumerate(rows):
    for ci, val in enumerate(row):
        cell = tbl.cell(ri, ci)
        cell.text = ""
        p = cell.text_frame.paragraphs[0]
        run = p.add_run(); run.text = val
        run.font.size = Pt(18)
        run.font.name = MONO if (ri == 0 or ci > 0) else SANS
        run.font.color.rgb = PINE if ri == 0 else INK
        run.font.bold = (ri == 0)
tx(s, 0.7, 5.9, 7.6, "Means are train-split · cluster_profiles.json", 18, MONO, MUT)
footer(s, 7)
notes(s, note_text(6))

# 8 · SHAP (screenshot)
s = slide()
header(s, 8, "SHAP explainability", "Every score comes with its reasons.")
tx(s, 0.7, 2.1, 7.6, "Global drivers rank the model; local SHAP explains each score in the app.", 18, SERIF, h=0.6)
s.shapes.add_picture(str(SHOTS / "predict_shap_crop.png"), Inches(0.7), Inches(2.75), width=Inches(10.3))
tx(s, 0.7, 5.55, 11.9, "Live app · /predict — local TreeExplainer top-5 drivers", 18, MONO, MUT, h=0.4)
tx(s, 0.7, 6.1, 11.9, "metrics.json · Global |SHAP|: 1.50, 0.71", 18, MONO, MUT)
footer(s, 8)
notes(s, note_text(7))

# 9 · BONUS (complete-sentence title)
s = slide()
header(s, 9, "Bonus features", "Both bonus features run on the same saved pipelines, and neither invents a number.")
tx(s, 0.7, 2.6, 5.2, "AI Assistant (/assistant)\n7 artifact tools\nNumbers checked against tool output\nNo-tool turns refused; deterministic fallback", 18, h=2.2)
tx(s, 6.6, 2.6, 6.03, "What-If Simulator (/what-if)\nBounce Reduction: 0.117 to 0.572 (+45.5 pp)\nHigh-Value Discovery: 0.007 to 0.430 (+42.3 pp)\nPeak-Season Returning: 0.560 to 0.497 (-6.3 pp)", 18, h=2.2)
hline(s, 0.7, 5.3, 7.6, BRICK, 1.5)
tx(s, 0.7, 5.5, 7.6, "What-If measures model sensitivity, not causation.", 18, SANS, BRICK, bold=True)
tx(s, 0.7, 6.2, 7.6, "Source: bonus + assistant verification docs", 18, MONO, MUT)
footer(s, 9)
notes(s, note_text(8))

# 10 · LIMITATIONS
s = slide()
header(s, 10, "Limitations & future work", "Five limitations bound every claim, and the early-session model should be built first.")

lims = [("L1", BRICK, "Near-checkout proxy; early scores under-read"),
        ("L2", PINE, "No user identity across sessions"),
        ("L3", PINE, "No money or product data"),
        ("L4", PINE, "One-year snapshot; seasonality unvalidated"),
        ("L5", PINE, "Retrospective personas; associations only")]
y = 2.9
for tag, col, txt_ in lims:
    hline(s, 0.7, y, 11.93, DIV, 1.0)
    tx(s, 0.7, y + 0.06, 0.9, tag, 18, MONO, col)
    tx(s, 1.9, y + 0.06, 10.5, txt_, 18)
    y += 0.38
tx(s, 0.7, y + 0.1, 11.9, "PRIORITISED FUTURE WORK", 18, MONO, PINE)
y += 0.42
for tag, txt_ in [("1", "Hurdle model — probability × basket value"),
                  ("2", "PSI drift monitor — retrain on drift"),
                  ("3", "A/B testing — prove uplift causally")]:
    hline(s, 0.7, y, 11.93, DIV, 1.0)
    tx(s, 0.7, y + 0.06, 0.9, tag, 18, MONO, PINE)
    tx(s, 1.9, y + 0.06, 10.5, txt_, 18)
    y += 0.36
tx(s, 0.7, y + 0.06, 7.6, "Source: ShopSense_AI_Report.pdf §6", 18, MONO, MUT)
footer(s, 10)
notes(s, note_text(9))

# 11 · CONCLUSION
s = slide()
header(s, 11, "Conclusion", "One pipeline predicts, segments, and explains — with its caveats attached.")
tx(s, 0.7, 2.35, 7.6, "Session in, score + persona + reasons out.", 18, SERIF, h=0.6)
steps = ["Session", "Features", "LightGBM score", "K-Means persona", "SHAP reasons"]
for i, lab in enumerate(steps):
    x = 0.7 + i * 2.48
    rect(s, x, 3.1, 2.15, 0.06, BRICK if i == 4 else PINE)
    tx(s, x, 3.3, 2.15, lab, 18, MONO, PINE if i < 4 else BRICK)
rows = [("Held-out PR-AUC", "Ablation delta (no PageValues)", "Largest What-If delta"),
        ("0.7521", "-0.3782", "+45.5 pp")]
tbl_shape = s.shapes.add_table(2, 3, Inches(0.7), Inches(4.3), Inches(11.93), Inches(1.4))
tbl = tbl_shape.table
style_table(tbl)
for ci in range(3):
    tbl.columns[ci].width = Inches(11.93 / 3)
for ri, row in enumerate(rows):
    for ci, val in enumerate(row):
        cell = tbl.cell(ri, ci)
        cell.text = ""
        p = cell.text_frame.paragraphs[0]
        run = p.add_run(); run.text = val
        run.font.size = Pt(18); run.font.name = MONO
        run.font.color.rgb = PINE if ri == 0 else INK
        run.font.bold = (ri == 0)
tx(s, 0.7, 5.95, 7.6, "Every number traces to an artifact; every caveat is stated.", 18, SERIF)
tx(s, 0.7, 6.55, 7.6, "Source: artifacts/*.json · verification docs", 18, MONO, MUT)
footer(s, 11)
notes(s, note_text(10))

# 12 · THANK YOU
s = slide(INK)
tx(s, 0.7, 0.6, 11.9, "SHOPSENSE AI · Q&A", 18, MONO, TEAL_LT)
tx(s, 0.7, 1.6, 11.9, "Thank you.", 66, SERIF_D, PAPER, bold=True, h=1.5)
tx(s, 0.7, 3.2, 11.9, "Questions welcome.", 18, SANS, GREY_LT)
tx(s, 0.7, 4.0, 11.9, "shopsense.asaleh.dev", 26, MONO, PAPER)
tx(s, 0.7, 4.85, 11.9, "Explore the live application and ask us anything.", 18, SERIF, GREY_LT)
tx(s, 0.7, 7.02, 9.0, "Data Mining (AIE323) · Alamein International University", 18, MONO, GREY_LT)
tx(s, 11.2, 7.02, 1.43, "12 / 12", 18, MONO, GREY_LT, align=PP_ALIGN.RIGHT)
notes(s, note_text(11))

# python-pptx's default template labels the deck 4:3; mark it as a custom 16:9 size.
del prs.part._element.sldSz.attrib["type"]
prs.save(str(OUT))
_tmp = OUT.with_suffix(".tmp")
with zipfile.ZipFile(OUT) as zin, zipfile.ZipFile(_tmp, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        if item.filename == "docProps/app.xml":
            data = data.replace(b"On-screen Show (4:3)", b"Widescreen")
        zout.writestr(item, data)
_tmp.replace(OUT)
print(f"Wrote {OUT} ({OUT.stat().st_size} bytes), slides={len(prs.slides._sldIdLst)}")
