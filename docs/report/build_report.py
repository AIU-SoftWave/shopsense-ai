"""Build docs/ShopSense_AI_Report.pdf from the exported artifacts and notebooks.

Every number in the report is read from ``artifacts/*.json`` (or, for the few
notebook-only results, quoted from the executed notebooks and listed in
``NOTEBOOK_FACTS`` below), so the PDF cannot drift from the live app.

Usage (from the repository root):
    python docs/report/build_report.py

Requires the ``weasyprint`` CLI on PATH. Standard library only otherwise.
"""

from __future__ import annotations

import base64
import json
import shutil
import subprocess
import sys
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parents[2]
REPORT_DIR = ROOT / "docs" / "report"
FIG_DIR = REPORT_DIR / "figures"
ARTIFACTS = ROOT / "artifacts"
NOTEBOOKS = ROOT / "notebooks"
OUTPUT_PDF = ROOT / "docs" / "ShopSense_AI_Report.pdf"
BUILD_HTML = REPORT_DIR / "build" / "report.rendered.html"

# (notebook, cell index, image index within the cell) -> figure file name
FIGURES = {
    "monthly_conversion.png": ("01_eda.ipynb", 8, 0),
    "pagevalues_split.png": ("01_eda.ipynb", 14, 0),
    "roc_pr_curves.png": ("03_modeling_and_tuning.ipynb", 10, 0),
    "confusion_matrix.png": ("03b_feature_selection_and_errors.ipynb", 16, 0),
    "k_selection.png": ("04_clustering_and_shap.ipynb", 3, 0),
    "persona_pca.png": ("04_clustering_and_shap.ipynb", 6, 0),
    "shap_global.png": ("04_clustering_and_shap.ipynb", 9, 1),
}

# Results that exist only in executed notebook output (not exported to JSON).
NOTEBOOK_FACTS = {
    # 03_modeling_and_tuning.ipynb, "Verified results and handoff"
    "rf_tuned_cv_ap": "0.7435",
    # 03b_feature_selection_and_errors.ipynb, section 2
    "mi20_ap": "0.7472",
    "rfe20_ap": "0.7468",
    "mi20_recall": "0.7173",
    "rfe20_recall": "0.7251",
    "pv_mi": "0.1642",
    "exit_mi": "0.0381",
    "pv_perm_drop": "0.6465",
    # 03b section 3: retuned ablation
    "ablation_retuned_ap": "0.3724",
    # 03b section 4: error analysis
    "fn_zero_pv": "65",
    "fn_zero_pv_pct": "71.4%",
    "zero_pv_buyers": "72",
    "zero_pv_buyers_missed_pct": "90.3%",
    "fp_pos_pv": "148",
    "fp_pos_pv_pct": "88.1%",
    "nov_fn": "50",
    "nov_fn_pct": "54.9%",
}

TEAM = [
    ("Ahmed Mohamed Saleh", "23101359"),
    ("Mohamed Hosny Korish", "23101460"),
    ("Mostafa Khamis Abozead", "23101484"),
    ("Mohamed Soliman Mohamed Abdelhamid", "23101462"),
    ("Muhammed Hany Hamdy", "23102359"),
    ("Mostafa Ibrahim Elbhary", "23101482"),
]


def load(name: str) -> dict:
    return json.loads((ARTIFACTS / name).read_text(encoding="utf-8"))


def pct(value: float) -> str:
    return f"{value:.2f}%"


def f4(value: float) -> str:
    return f"{value:.4f}"


def num(value: int) -> str:
    return f"{value:,}"


def by_group(rows: list[dict]) -> dict[str, dict]:
    return {str(r["group"]): r for r in rows}


def extract_figures() -> None:
    FIG_DIR.mkdir(parents=True, exist_ok=True)
    for out_name, (notebook, cell_idx, img_idx) in FIGURES.items():
        nb = json.loads((NOTEBOOKS / notebook).read_text(encoding="utf-8"))
        outputs = nb["cells"][cell_idx].get("outputs", [])
        images = [o["data"]["image/png"] for o in outputs if "image/png" in o.get("data", {})]
        if img_idx >= len(images):
            sys.exit(f"Figure {out_name}: {notebook} cell {cell_idx} has no image #{img_idx}")
        (FIG_DIR / out_name).write_bytes(base64.b64decode(images[img_idx]))


def table(headers: list[str], rows: list[list[str]], cls: str = "") -> str:
    head = "".join(f"<th>{h}</th>" for h in headers)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows)
    class_attr = f' class="{cls}"' if cls else ""
    return f"<table{class_attr}><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def build_values() -> dict[str, str]:
    eda = load("eda_summary.json")
    prep = load("preprocessing_summary.json")
    metrics = load("metrics.json")
    clusters = load("cluster_profiles.json")

    v: dict[str, str] = dict(NOTEBOOK_FACTS)

    k = eda["dataset_kpis"]
    v.update(
        raw_rows=num(k["raw_rows"]),
        dedup_rows=num(k["deduplicated_rows"]),
        dupes=num(k["exact_duplicates_removed"]),
        raw_buyers=num(k["raw_buyers"]),
        raw_cr=pct(k["raw_conversion_rate_pct"]),
        dedup_cr=pct(k["deduplicated_conversion_rate_pct"]),
    )

    pv = eda["pagevalues_split"]
    v.update(
        pv0_sessions=num(pv["zero"]["sessions"]),
        pv0_buyers=num(pv["zero"]["buyers"]),
        pv0_cr=pct(pv["zero"]["conversion_rate_pct"]),
        pvpos_sessions=num(pv["positive"]["sessions"]),
        pvpos_buyers=num(pv["positive"]["buyers"]),
        pvpos_cr=pct(pv["positive"]["conversion_rate_pct"]),
        pv_lift=f'{pv["positive"]["conversion_rate_pct"] / pv["zero"]["conversion_rate_pct"]:.1f}',
        pvpos_buyer_share=pct(100 * pv["positive"]["buyers"] / k["raw_buyers"]),
    )

    months = by_group(eda["by_month"])
    v.update(
        nov_cr=pct(months["Nov"]["conversion_rate_pct"]),
        nov_sessions=num(months["Nov"]["sessions"]),
        nov_buyers=num(months["Nov"]["buyers"]),
        feb_cr=pct(months["Feb"]["conversion_rate_pct"]),
        may_cr=pct(months["May"]["conversion_rate_pct"]),
        may_sessions=num(months["May"]["sessions"]),
        oct_cr=pct(months["Oct"]["conversion_rate_pct"]),
        dec_cr=pct(months["Dec"]["conversion_rate_pct"]),
        n_months=str(len(months)),
    )

    vt = by_group(eda["by_visitor_type"])
    v.update(
        new_cr=pct(vt["New_Visitor"]["conversion_rate_pct"]),
        new_sessions=num(vt["New_Visitor"]["sessions"]),
        ret_cr=pct(vt["Returning_Visitor"]["conversion_rate_pct"]),
        ret_sessions=num(vt["Returning_Visitor"]["sessions"]),
        ret_share=pct(100 * vt["Returning_Visitor"]["sessions"] / k["raw_rows"]),
    )

    wk = by_group(eda["by_weekend"])
    v.update(weekend_cr=pct(wk["True"]["conversion_rate_pct"]), weekday_cr=pct(wk["False"]["conversion_rate_pct"]))

    sd = by_group(eda["by_special_day"])
    near = [r for g, r in sd.items() if g != "0.0"]
    near_cr = 100 * sum(r["buyers"] for r in near) / sum(r["sessions"] for r in near)
    v.update(
        sd0_cr=pct(sd["0.0"]["conversion_rate_pct"]),
        sd_near_cr=pct(near_cr),
        sd_near_sessions=num(sum(r["sessions"] for r in near)),
    )

    tt = by_group(eda["by_traffic_type"])
    v.update(
        tt2_cr=pct(tt["2"]["conversion_rate_pct"]),
        tt2_sessions=num(tt["2"]["sessions"]),
        tt2_buyers=num(tt["2"]["buyers"]),
        tt13_cr=pct(tt["13"]["conversion_rate_pct"]),
        tt13_sessions=num(tt["13"]["sessions"]),
        tt3_cr=pct(tt["3"]["conversion_rate_pct"]),
        tt3_sessions=num(tt["3"]["sessions"]),
    )

    split = prep["split"]
    feats = prep["features"]
    v.update(
        train_rows=num(split["train_rows"]),
        test_rows=num(split["test_rows"]),
        train_pos=pct(100 * split["train_positive_rate"]),
        test_pos=pct(100 * split["test_positive_rate"]),
        n_numeric=str(feats["numeric_count"]),
        n_onehot=str(feats["one_hot_count"]),
        n_features=str(feats["total"]),
        n_engineered=str(len(feats["engineered"])),
    )

    w = metrics["winner"]
    held = w["heldout_at_oof_threshold"]
    dflt = w["heldout_at_default_threshold"]
    cm = w["confusion_matrix_at_oof"]
    base = metrics["baseline"]["heldout_at_default_threshold"]
    v.update(
        winner=w["name"],
        win_params=", ".join(f"{k_}={v_}" for k_, v_ in w["best_params"].items()),
        win_cv_ap=f4(w["cv_pr_auc"]),
        thr=f"{w['oof_threshold']:.4f}",
        win_ap=f4(held["pr_auc"]),
        win_roc=f4(held["roc_auc"]),
        win_prec=f4(held["precision"]),
        win_rec=f4(held["recall"]),
        win_f1=f4(held["f1"]),
        win_acc=f4(held["accuracy"]),
        dflt_prec=f4(dflt["precision"]),
        dflt_rec=f4(dflt["recall"]),
        dflt_f1=f4(dflt["f1"]),
        dflt_acc=f4(dflt["accuracy"]),
        cm_tn=num(cm["tn"]),
        cm_fp=num(cm["fp"]),
        cm_fn=num(cm["fn"]),
        cm_tp=num(cm["tp"]),
        test_buyers=num(metrics["split_sizes"]["test_buyers"]),
        base_ap=f4(base["pr_auc"]),
        base_roc=f4(base["roc_auc"]),
        base_f1=f4(base["f1"]),
        base_rec=f4(base["recall"]),
        ap_gain=f"+{held['pr_auc'] - base['pr_auc']:.4f}",
        f1_gain=f"+{held['f1'] - base['f1']:.4f}",
    )

    abl = metrics["pagevalues_ablation"]
    no_pv = abl["without_pagevalues_at_oof"]
    v.update(
        abl_ap=f4(no_pv["pr_auc"]),
        abl_roc=f4(no_pv["roc_auc"]),
        abl_f1=f4(no_pv["f1"]),
        abl_prec=f4(no_pv["precision"]),
        abl_rec=f4(no_pv["recall"]),
        abl_thr=f"{no_pv['threshold']:.4f}",
        abl_d_ap=f"{abl['delta_pr_auc']:.4f}",
        abl_d_roc=f"{abl['delta_roc_auc']:.4f}",
        abl_d_f1=f"{abl['delta_f1']:.4f}",
        abl_ap_retained=pct(100 * no_pv["pr_auc"] / held["pr_auc"]),
    )
    v["ablation_table"] = table(
        ["Model (held-out, own OOF threshold)", "Threshold", "PR-AUC", "ROC-AUC", "Precision", "Recall", "F1"],
        [
            ["Full feature set", v["thr"], v["win_ap"], v["win_roc"], v["win_prec"], v["win_rec"], v["win_f1"]],
            ["Without <code>PageValues</code>", v["abl_thr"], v["abl_ap"], v["abl_roc"], v["abl_prec"], v["abl_rec"], v["abl_f1"]],
            ["<b>Δ</b>", "", f"<b>{v['abl_d_ap']}</b>", v["abl_d_roc"], "", "", v["abl_d_f1"]],
        ],
        "num",
    )

    # CV comparison: model x strategy grid of mean CV PR-AUC (5-fold, training partition)
    grid: dict[str, dict[str, dict]] = {}
    for row in metrics["cv_comparison"]:
        grid.setdefault(row["model"], {})[row["strategy"]] = row
    order = ["Logistic Regression", "Random Forest", "XGBoost", "LightGBM"]
    cv_rows = []
    best_cv = max(metrics["cv_comparison"], key=lambda r: r["cv_pr_auc_mean"])
    for model in order:
        cells = [model]
        for strat in ["raw", "weighted", "SMOTE"]:
            r = grid[model][strat]
            cell = f"{r['cv_pr_auc_mean']:.4f} ± {r['cv_pr_auc_std']:.4f}"
            if r is best_cv:
                cell = f"<b>{cell}</b>"
            cells.append(cell)
        cv_rows.append(cells)
    v["cv_table"] = table(["Model", "Raw", "Class-weighted", "SMOTE"], cv_rows, "num")
    v["n_cv_configs"] = str(len(metrics["cv_comparison"]))

    v["threshold_table"] = table(
        ["Operating point", "Threshold", "Precision", "Recall", "F1", "Accuracy"],
        [
            ["Default", "0.5000", v["dflt_prec"], v["dflt_rec"], v["dflt_f1"], v["dflt_acc"]],
            ["<b>OOF-optimised (deployed)</b>", v["thr"], v["win_prec"], v["win_rec"], v["win_f1"], v["win_acc"]],
        ],
        "num",
    )

    shap = metrics["top_global_shap_features"][:8]
    v["shap_table"] = table(
        ["#", "Feature", "mean |SHAP|"],
        [[str(i + 1), f"<code>{r['feature']}</code>", f"{r['mean_abs_shap']:.3f}"] for i, r in enumerate(shap)],
        "num compact",
    )
    v["shap_pv"] = f"{shap[0]['mean_abs_shap']:.2f}"
    v["shap_2nd"] = f"{shap[1]['mean_abs_shap']:.2f}"
    v["shap_ratio"] = f"{shap[0]['mean_abs_shap'] / shap[1]['mean_abs_shap']:.1f}"

    curve = {r["k"]: r for r in clusters["selection_curve"]}
    sel_k = clusters["selected_k"]
    v.update(
        k=str(sel_k),
        sil=f"{curve[sel_k]['silhouette']:.3f}",
        sil_k_min=str(min(curve)),
        sil_k_max=str(max(curve)),
        pca_var=pct(100 * sum(clusters["pca"]["explained_variance_ratio"])),
        n_cluster_features=str(len(clusters["behavioral_features"])),
    )
    test_by_id = {c["cluster_id"]: c for c in clusters["test_clusters"]}
    persona_rows = []
    for c in clusters["train_clusters"]:
        t = test_by_id[c["cluster_id"]]
        m = c["feature_means"]
        persona_rows.append([
            c["persona"],
            num(c["sessions"]),
            pct(c["conversion_rate_pct"]),
            pct(t["conversion_rate_pct"]),
            f"{m['ProductRelated']:.1f}",
            f"{m['BounceRates']:.4f}",
            f"{m['PageValues']:.2f}",
        ])
    v["persona_table"] = table(
        ["Persona", "Train sessions", "Train CR", "Test CR", "Product pages", "Bounce rate", "PageValues"],
        persona_rows,
        "num",
    )
    personas = {c["persona"]: c for c in clusters["train_clusters"]}
    deep = personas["Deep Researchers (C1)"]
    bounce = personas["Quick Bouncers (C2)"]
    v.update(
        deep_cr=pct(deep["conversion_rate_pct"]),
        deep_test_cr=pct(test_by_id[deep["cluster_id"]]["conversion_rate_pct"]),
        bounce_cr=pct(bounce["conversion_rate_pct"]),
        bounce_sessions=num(bounce["sessions"]),
        bounce_buyers=num(bounce["buyers"]),
        bounce_br=f"{bounce['feature_means']['BounceRates']:.3f}",
    )

    v["team_rows"] = "".join(f"<tr><td>{name}</td><td>{sid}</td></tr>" for name, sid in TEAM)
    return v


def main() -> None:
    if shutil.which("weasyprint") is None:
        sys.exit("weasyprint CLI not found on PATH (pip install weasyprint)")
    extract_figures()
    values = build_values()
    template = Template((REPORT_DIR / "report.html").read_text(encoding="utf-8"))
    try:
        html = template.substitute(values)  # KeyError on any missing placeholder
    except KeyError as exc:
        sys.exit(f"Missing value for placeholder {exc}")
    BUILD_HTML.parent.mkdir(parents=True, exist_ok=True)
    BUILD_HTML.write_text(html, encoding="utf-8")
    subprocess.run(
        ["weasyprint", "--base-url", str(REPORT_DIR), str(BUILD_HTML), str(OUTPUT_PDF)],
        check=True,
    )
    print(f"Wrote {OUTPUT_PDF.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
