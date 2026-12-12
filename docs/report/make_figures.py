"""Draw every report figure from artifacts/*.json and the saved model.

Run with the project venv (needs matplotlib, scikit-learn, LightGBM, joblib):

    .venv/bin/python docs/report/make_figures.py

Figures are drawn at their final printed size, never scaled:
  * report variant: 112 mm wide (the report's text measure)  -> figures/<name>.svg
  * paper variant:  86 mm wide (one LaTeX column)            -> figures/paper/<name>.pdf
Display equations for the HTML report are rendered to figures/eq_<name>.svg.

Style: Archivo for labels, IBM Plex Mono for every number, one accent colour per
chart plus greys, no legends (series are labelled directly), >= 7 pt type.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib import font_manager  # noqa: E402
from sklearn.metrics import precision_recall_curve, roc_curve  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))  # the pickled pipeline imports src.*
ART = ROOT / "artifacts"
FONTS = Path(__file__).resolve().parent / "fonts"
OUT = Path(__file__).resolve().parent / "figures"
PAPER_OUT = OUT / "paper"

INK, MUTED, HAIR = "#16181D", "#5C6169", "#D8D3C8"
PINE, BRICK, GREY = "#0F5B4E", "#B5482B", "#B9B4A9"
SANS, MONO = "Archivo", "IBM Plex Mono"
MM = 1 / 25.4
WIDTHS = {"report": 112, "paper": 86}

for font in FONTS.glob("*.ttf"):
    font_manager.fontManager.addfont(str(font))

plt.rcParams.update({
    "font.family": SANS, "font.size": 7.5,
    "axes.edgecolor": INK, "axes.linewidth": 0.75, "axes.labelcolor": MUTED, "axes.labelsize": 7.5,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": False,
    "xtick.color": MUTED, "ytick.color": MUTED, "xtick.labelsize": 7, "ytick.labelsize": 7,
    "xtick.major.width": 0.75, "ytick.major.width": 0.75, "xtick.major.size": 2.5, "ytick.major.size": 2.5,
    "lines.linewidth": 1.25, "svg.fonttype": "path", "pdf.fonttype": 42,
    "savefig.transparent": True, "figure.constrained_layout.use": True,
    "mathtext.fontset": "custom", "mathtext.rm": "Source Serif 4",
    "mathtext.it": "Source Serif 4:italic", "mathtext.bf": "Source Serif 4:semibold",
})


def load(name: str) -> dict:
    return json.loads((ART / name).read_text(encoding="utf-8"))


EDA, METRICS, CLUSTERS = load("eda_summary.json"), load("metrics.json"), load("cluster_profiles.json")


def mono(ax, axis: str = "both") -> None:
    ax.tick_params(axis=axis, labelfontfamily=MONO)


def label(ax, x, y, text, color=INK, size=7, family=MONO, **kw):
    # DejaVu Sans supplies the few glyphs (Δ ● ○) missing from the Latin subsets.
    ax.text(x, y, text, color=color, fontsize=size, family=[family, "DejaVu Sans"], **kw)


def figure(width_mm: float, height_mm: float, **kw):
    return plt.subplots(figsize=(width_mm * MM, height_mm * MM), **kw)


def save(fig, name: str, variant: str) -> None:
    if variant == "report":
        fig.savefig(OUT / f"{name}.svg")
    else:
        fig.savefig(PAPER_OUT / f"{name}.pdf")
    plt.close(fig)


# ------------------------------------------------------------------ charts
def sparkline(w: float, variant: str) -> None:
    rows = EDA["by_month"]
    months = [r["group"] for r in rows]
    rates = [r["conversion_rate_pct"] for r in rows]
    overall = EDA["dataset_kpis"]["raw_conversion_rate_pct"]
    fig, ax = figure(w, 34)
    x = np.arange(len(months))
    ax.axhline(overall, color=HAIR, lw=0.75, ls=(0, (2, 2)))
    label(ax, -0.3, overall + 1.4, f"all months {overall:.2f}%", MUTED, ha="left", va="bottom")
    ax.plot(x, rates, color=INK, lw=1)
    ax.scatter(x, rates, s=7, color=GREY, zorder=3)
    nov, may = months.index("Nov"), months.index("May")
    ax.scatter([nov], [rates[nov]], s=22, color=BRICK, zorder=4)
    ax.scatter([may], [rates[may]], s=22, color=PINE, zorder=4)
    label(ax, nov, rates[nov] + 2.2, f"Nov {rates[nov]:.2f}%", BRICK, ha="center")
    label(ax, may + 0.1, rates[may] - 4.2, f"May {rates[may]:.2f}% · busiest", PINE, ha="left")
    ax.set_xticks(x, months)
    mono(ax, "x")
    ax.set_yticks([])
    ax.spines["left"].set_visible(False)
    ax.set_ylim(-3, max(rates) + 6)
    save(fig, "cover_sparkline", variant)


def monthly(w: float, variant: str) -> None:
    rows = EDA["by_month"]
    months = [r["group"] for r in rows]
    rates = [r["conversion_rate_pct"] for r in rows]
    sessions = [r["sessions"] for r in rows]
    overall = EDA["dataset_kpis"]["raw_conversion_rate_pct"]
    fig, ax = figure(w, 58 if variant == "report" else 52)
    x = np.arange(len(months))
    colors = [BRICK if m == "Nov" else GREY for m in months]
    ax.bar(x, rates, width=0.62, color=colors)
    for xi, r in zip(x, rates):
        label(ax, xi, r + 0.6, f"{r:.1f}", ha="center")
    ax.axhline(overall, color=INK, lw=0.75, ls=(0, (2, 2)))
    label(ax, -0.45, overall + 1.2, f"overall {overall:.2f}%", MUTED, ha="left", va="bottom")
    def fmt(n: int) -> str:
        return f"{n:,}" if variant == "report" or n < 1000 else f"{n / 1000:.1f}k"
    ax.set_xticks(x, [f"{m}\n{fmt(s)}" for m, s in zip(months, sessions)])
    mono(ax, "x")
    ax.set_yticks([])
    ax.spines["left"].set_visible(False)
    ax.set_ylim(0, max(rates) + 4)
    label(ax, -0.45, max(rates) + 2.6, "conversion %  ·  sessions under each month", MUTED, family=SANS)
    save(fig, "monthly_conversion", variant)


def pagevalues(w: float, variant: str) -> None:
    pv = EDA["pagevalues_split"]
    total_s = pv["zero"]["sessions"] + pv["positive"]["sessions"]
    total_b = pv["zero"]["buyers"] + pv["positive"]["buyers"]
    rows = [("Sessions", pv["zero"]["sessions"] / total_s, pv["positive"]["sessions"] / total_s),
            ("Buyers", pv["zero"]["buyers"] / total_b, pv["positive"]["buyers"] / total_b)]
    fig, ax = figure(w, 30)
    for i, (name, zero, pos) in enumerate(rows):
        y = len(rows) - 1 - i
        ax.barh(y, zero * 100, color=GREY, height=0.6)
        ax.barh(y, pos * 100, left=zero * 100, color=BRICK, height=0.6)
        label(ax, 1.2, y, f"{zero * 100:.1f}%", INK, va="center")
        label(ax, 98.8, y, f"{pos * 100:.1f}%", "white", va="center", ha="right")
    label(ax, 0, 1.42, "PageValues = 0", MUTED, family=SANS)
    label(ax, 100, 1.42, "PageValues > 0", BRICK, family=SANS, ha="right")
    ax.set_yticks(range(len(rows)), [r[0] for r in reversed(rows)])
    ax.set_xticks([])
    ax.spines["bottom"].set_visible(False)
    ax.spines["left"].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.set_xlim(0, 100)
    ax.set_ylim(-0.45, 1.75)
    save(fig, "pagevalues_split", variant)


def pr_roc(w: float, variant: str) -> None:
    bundle = joblib.load(ART / "classifier_pipeline.joblib")
    model = bundle["pipeline"].named_steps["model"]
    data = np.load(ART / "train_test_matrices.npz", allow_pickle=True)
    y, p = data["y_test"], model.predict_proba(data["X_test"])[:, 1]
    held = METRICS["winner"]["heldout_at_oof_threshold"]
    dflt = METRICS["winner"]["heldout_at_default_threshold"]
    prev = float(y.mean())

    fig, (ax1, ax2) = figure(w, 56 if variant == "report" else 50, ncols=2)
    prec, rec, _ = precision_recall_curve(y, p)
    ax1.plot(rec, prec, color=INK, lw=1.1)
    ax1.axhline(prev, color=GREY, lw=0.75, ls=(0, (2, 2)))
    label(ax1, 0.02, prev + 0.03, f"no skill {prev:.4f}", MUTED)
    ax1.scatter([held["recall"]], [held["precision"]], s=22, color=BRICK, zorder=4)
    ax1.scatter([dflt["recall"]], [dflt["precision"]], s=14, color=GREY, zorder=4)
    arrow = {"arrowstyle": "-", "lw": 0.6, "shrinkA": 1, "shrinkB": 3}
    ax1.annotate(f"deployed t={held['threshold']:.3f}", (held["recall"], held["precision"]), (0.06, 0.30),
                 color=BRICK, fontsize=7, family=MONO, arrowprops={**arrow, "color": BRICK})
    ax1.annotate("default t=0.5", (dflt["recall"], dflt["precision"]), (0.06, 0.45),
                 color=MUTED, fontsize=7, family=MONO, arrowprops={**arrow, "color": GREY})
    label(ax1, 0.98, 0.95, f"AP {held['pr_auc']:.4f}", INK, ha="right", weight="medium")
    ax1.set_xlabel("recall")
    ax1.set_ylabel("precision")

    fpr, tpr, _ = roc_curve(y, p)
    ax2.plot([0, 1], [0, 1], color=GREY, lw=0.75, ls=(0, (2, 2)))
    ax2.plot(fpr, tpr, color=INK, lw=1.1)
    label(ax2, 0.98, 0.05, f"ROC-AUC {held['roc_auc']:.4f}", INK, ha="right", weight="medium")
    ax2.set_xlabel("false positive rate")
    ax2.set_ylabel("true positive rate")
    for ax in (ax1, ax2):
        ax.set_xlim(0, 1.0)
        ax.set_ylim(0, 1.02)
        ax.set_xticks([0, 0.5, 1])
        ax.set_yticks([0, 0.5, 1])
        mono(ax)
    save(fig, "pr_roc", variant)


def ablation(w: float, variant: str) -> None:
    abl = METRICS["pagevalues_ablation"]
    full, nopv = abl["full_model_at_oof"], abl["without_pagevalues_at_oof"]
    series = [("ROC-AUC", "roc_auc", GREY), ("F1", "f1", GREY), ("PR-AUC", "pr_auc", BRICK)]
    fig, ax = figure(w, 52 if variant == "report" else 48)
    for name, key, color in series:
        a, b = full[key], nopv[key]
        lw = 1.8 if key == "pr_auc" else 1.0
        ax.plot([0, 1], [a, b], color=color, lw=lw, marker="o", ms=3.2 if key != "pr_auc" else 4.5)
        txt = INK if key == "pr_auc" else MUTED
        label(ax, -0.04, a, f"{name}  {a:.4f}", txt, ha="right", va="center")
        label(ax, 1.04, b, f"{b:.4f}  {name}", txt, ha="left", va="center")
    d = abl["delta_pr_auc"]
    mid = (full["pr_auc"] + nopv["pr_auc"]) / 2
    del mid
    label(ax, 0.62, 0.36, f"Δ {d:+.4f}".replace("-", "−"), BRICK, ha="center", weight="medium", size=8)
    ax.set_xlim(-0.75, 1.75)
    ax.set_ylim(0.3, 1.0)
    ax.set_xticks([0, 1], ["all features", "without PageValues"])
    ax.set_yticks([])
    for side in ("left", "bottom"):
        ax.spines[side].set_visible(False)
    ax.tick_params(axis="x", length=0)
    save(fig, "ablation_slope", variant)


def kselect(w: float, variant: str) -> None:
    curve = CLUSTERS["selection_curve"]
    k = [r["k"] for r in curve]
    sil = [r["silhouette"] for r in curve]
    inertia = [r["inertia"] / 1000 for r in curve]
    sel = CLUSTERS["selected_k"]
    i = k.index(sel)
    fig, (ax1, ax2) = figure(w, 40, ncols=2)
    ax1.plot(k, sil, color=INK, lw=1, marker="o", ms=2.5)
    ax1.scatter([sel], [sil[i]], s=24, color=BRICK, zorder=4)
    label(ax1, sel + 0.35, sil[i] + 0.002, f"k={sel}  {sil[i]:.3f}", BRICK, va="center")
    ax1.set_ylabel("silhouette")
    ax2.plot(k, inertia, color=GREY, lw=1, marker="o", ms=2.5)
    ax2.scatter([sel], [inertia[i]], s=24, color=BRICK, zorder=4)
    ax2.set_ylabel("inertia (thousands)")
    for ax in (ax1, ax2):
        ax.set_xticks(k)
        ax.set_xlabel("k")
        mono(ax)
    save(fig, "k_selection", variant)


def personas(w: float, variant: str) -> None:
    train = CLUSTERS["train_clusters"]
    test = {c["cluster_id"]: c for c in CLUSTERS["test_clusters"]}
    order = sorted(train, key=lambda c: c["conversion_rate_pct"])
    fig, ax = figure(w, 38)
    max_n = max(c["sessions"] for c in train)
    for y, c in enumerate(order):
        tr, te = c["conversion_rate_pct"], test[c["cluster_id"]]["conversion_rate_pct"]
        ax.plot([0, 30], [y, y], color=HAIR, lw=0.5, zorder=1)
        ax.scatter([tr], [y], s=20 + 160 * c["sessions"] / max_n, color=INK, zorder=3)
        ax.scatter([te], [y], s=26, facecolor="none", edgecolor=BRICK, lw=1, zorder=4)
        label(ax, 31, y, f"{tr:.2f}%  test {te:.2f}%", INK, va="center")
    ax.set_yticks(range(len(order)), [f"{c['persona'].split(' (')[0]}  {c['sessions']:,}" for c in order])
    ax.set_xlim(0, 58 if variant == "report" else 64)
    ax.spines["bottom"].set_bounds(0, 30)
    ax.set_ylim(-0.6, len(order) - 0.4)
    ax.set_xticks([0, 10, 20, 30], ["0%", "10%", "20%", "30%"])
    mono(ax, "x")
    ax.tick_params(axis="y", length=0)
    ax.spines["left"].set_visible(False)
    label(ax, 0, len(order) - 0.15, "● train (area = sessions)   ○ test", MUTED, family=SANS)
    save(fig, "persona_dots", variant)


def shap(w: float, variant: str) -> None:
    top = METRICS["top_global_shap_features"][:10][::-1]
    names = [r["feature"] for r in top]
    vals = [r["mean_abs_shap"] for r in top]
    fig, ax = figure(w, 56 if variant == "report" else 54)
    colors = [BRICK if n == "PageValues" else GREY for n in names]
    ax.barh(range(len(vals)), vals, color=colors, height=0.62)
    for yi, v in enumerate(vals):
        label(ax, v + 0.02, yi, f"{v:.3f}", INK, va="center")
    ax.set_yticks(range(len(names)), names)
    mono(ax, "y")
    ax.set_xticks([])
    ax.spines["bottom"].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.set_xlim(0, max(vals) * 1.18)
    save(fig, "shap_global", variant)


PLAN = [  # number, short name, impact (1-3), feasibility (1-3), (dx, dy, ha)
    (1, "Two-stage model", 3, 3, (0.1, 0.16, "right")),
    (2, "Cost-sensitive threshold", 2, 3.0, (-0.12, 0.09, "right")),
    (3, "Drift monitoring", 2, 3.0, (-0.12, -0.09, "right")),
    (4, "Value-aware model", 3, 2, (0, -0.17, "center")),
    (5, "User sequences", 3, 1, (-0.1, 0.16, "left")),
]


def plan(w: float, variant: str) -> None:
    fig, ax = figure(w, 62 if variant == "report" else 58)
    ax.axvline(2, color=HAIR, lw=0.75)
    ax.axhline(2.5, color=HAIR, lw=0.75)
    label(ax, 3.45, 3.42, "do first", MUTED, family=SANS, ha="right", style="italic")
    jitter = {2: 0.09, 3: -0.09}
    for n, name, imp, feas, (dx, dy, ha) in PLAN:
        x, y = feas, imp + jitter.get(n, 0)
        ax.scatter([x], [y], s=72, color=BRICK if n == 1 else INK, zorder=3)
        ax.text(x, y, str(n), color="white", fontsize=7, family=MONO, ha="center", va="center", zorder=4)
        ty = y if n in jitter else y + dy
        label(ax, x + dx, ty, name, BRICK if n == 1 else INK, family=SANS, ha=ha, va="center")
    ax.set_xlim(0.5, 3.5)
    ax.set_ylim(1.5, 3.5)
    ax.set_xticks([1, 2, 3], ["low", "medium", "high"])
    ax.set_yticks([2, 3], ["medium", "high"])
    ax.set_xlabel("feasibility with current data and code")
    ax.set_ylabel("impact")
    save(fig, "plan_matrix", variant)


EQUATIONS = {
    "ap": r"$\mathrm{AP} \;=\; \sum_{n}\, (R_n - R_{n-1})\; P_n$",
    "profit": r"$t^{\ast} \;=\; \arg\max_{t}\; \left[\, \mathrm{TP}(t)\cdot m \;-\; \mathrm{FP}(t)\cdot c \,\right]$",
    "psi": r"$\mathrm{PSI} \;=\; \sum_{i=1}^{B}\, (a_i - e_i)\, \ln \frac{a_i}{e_i}$",
    "hurdle": r"$\mathrm{E}[\,\mathrm{revenue} \mid x\,] \;=\; P(\mathrm{buy} \mid x) \times \mathrm{E}[\,\mathrm{basket} \mid x, \mathrm{buy}\,]$",
}


def equations() -> None:
    for name, tex in EQUATIONS.items():
        fig = plt.figure(figsize=(0.1, 0.1), layout=None)
        fig.text(0, 0, tex, fontsize=10.5, color=INK)
        fig.savefig(OUT / f"eq_{name}.svg", bbox_inches="tight", pad_inches=0.02)
        plt.close(fig)


CHARTS = [sparkline, monthly, pagevalues, pr_roc, ablation, kselect, personas, shap, plan]


def main() -> None:
    OUT.mkdir(exist_ok=True)
    PAPER_OUT.mkdir(exist_ok=True)
    for variant, width in WIDTHS.items():
        for chart in CHARTS:
            chart(width, variant)
    equations()
    print(f"Wrote {len(CHARTS)} charts x {len(WIDTHS)} sizes and {len(EQUATIONS)} equations to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
