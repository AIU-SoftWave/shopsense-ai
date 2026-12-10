"""Leakage-free data preparation for ShopSense AI (issue #3).

This module is the single source of truth for *how the UCI Online Shoppers
dataset becomes a model matrix*. Issues #4 (supervised modelling), #5 (feature
selection / PageValues ablation), #6 (clustering + SHAP) and #7 (artifact
export) import it directly, so the public contract below is frozen.

Contract
--------
1. ``load_dataset()`` reads the raw CSV, drops exact duplicate rows and returns
   the target as ``int8`` in ``0/1`` (``1 == Revenue == purchase``).
2. ``add_features()`` adds the six engineered features. It never mutates its
   input and never looks at the target.
3. ``build_preprocessor()`` returns an **unfitted** ``ColumnTransformer``. You
   must call ``fit`` on ``X_train`` only, then ``transform`` on ``X_test``.
   Fitting on the full dataset leaks test statistics into training; §7 of
   ``notebooks/02_preprocessing_and_fe.ipynb`` proves the difference.
4. The transformed output is **dense ``float64`` numpy**, never sparse, so every
   estimator in ``requirements.txt`` and every ``np.isnan`` check behaves.
5. Column order is deterministic and identical for train and test. Call
   ``get_feature_names(fitted_preprocessor)`` to obtain it. The order is:
   every column of ``NUMERIC_FEATURES`` (raw numerics first, then the six
   engineered features, in the order listed), followed by the one-hot
   expansions in ``CATEGORICAL_FEATURES`` order, with categories sorted
   ascending inside each categorical block (``OneHotEncoder`` default).
6. ``Total_Pages`` and ``Total_Duration`` are exact sums of columns that stay in
   the matrix, so the numeric block is rank-deficient. Read
   :data:`LINEARLY_DEPENDENT_GROUPS` before interpreting coefficients,
   permutation importance or SHAP values; it does not affect this module's
   output shape or the #3 acceptance criteria.

Randomness
----------
Every stochastic call uses ``RANDOM_STATE = 42``.

Typical use
-----------
>>> from src.preprocessing import load_dataset, add_features, split_dataset
>>> df = add_features(load_dataset())                 # 12_205 rows x 24 columns
>>> X_train, X_test, y_train, y_test = split_dataset(df)
>>> prep = build_preprocessor()
>>> Xtr = prep.fit_transform(X_train)                 # fit ONLY here -> (9764, 80)
>>> Xte = prep.transform(X_test)                      # -> (2441, 80)
>>> Xtr.shape[1] == Xte.shape[1]                      # same 80-column axis
True

Public API
----------
``load_dataset``, ``add_features``, ``build_preprocessor``, ``build_pipeline``,
``split_dataset``, ``get_feature_names``, ``outlier_report``, ``skew_report``.
Constants: ``TARGET_COLUMN``, ``RAW_NUMERIC_FEATURES``, ``ENGINEERED_FEATURES``,
``NUMERIC_FEATURES``, ``CATEGORICAL_FEATURES``, ``LINEARLY_DEPENDENT_GROUPS``,
``RANDOM_STATE``, ``TEST_SIZE``.
"""

from __future__ import annotations

from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, RobustScaler

# --------------------------------------------------------------------------- #
# Public constants
# --------------------------------------------------------------------------- #

#: Repository root (``.../shopsense-ai``), derived from this file's location.
PROJECT_ROOT = Path(__file__).resolve().parents[1]

#: Default location of the raw, unmodified UCI CSV (see ``data/DATA_DICTIONARY.md``).
DATA_PATH = PROJECT_ROOT / "data" / "online_shoppers_intention.csv"

#: Name of the binary purchase-intent label column in the raw CSV.
TARGET_COLUMN = "Revenue"

#: Seed for every stochastic operation in the project.
RANDOM_STATE = 42

#: Held-out fraction used by :func:`split_dataset` (80/20, stratified).
TEST_SIZE = 0.2

#: Numeric columns exactly as they appear in the raw CSV.
RAW_NUMERIC_FEATURES: tuple[str, ...] = (
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "PageValues",
    "SpecialDay",
)

#: Engineered numeric features created by :func:`add_features`, in output order.
ENGINEERED_FEATURES: tuple[str, ...] = (
    "Total_Pages",
    "Total_Duration",
    "Avg_Product_Time",
    "Product_Page_Ratio",
    "Bounce_to_Exit_Ratio",
    "Is_Peak_Month",
)

#: All numeric inputs to the scaler: raw numerics, then engineered features.
NUMERIC_FEATURES: tuple[str, ...] = RAW_NUMERIC_FEATURES + ENGINEERED_FEATURES

#: Exact linear dependencies introduced by the engineered aggregates, mapped
#: aggregate -> the raw components that are **still present** in the matrix.
#: ``Total_Pages`` and ``Total_Duration`` are therefore rank-redundant with their
#: components (16 numeric columns have rank 14). Consequence for #4/#5/#6:
#: linear coefficients are not unique, permutation importance is split across the
#: group, and SHAP attributes the same effect to the aggregate and its parts. Use
#: this map to drop the aggregate, or to group the features together, before
#: interpreting importances. It does not affect #3's acceptance criteria.
LINEARLY_DEPENDENT_GROUPS: dict[str, tuple[str, ...]] = {
    "Total_Pages": ("Administrative", "Informational", "ProductRelated"),
    "Total_Duration": (
        "Administrative_Duration",
        "Informational_Duration",
        "ProductRelated_Duration",
    ),
}

#: Categorical inputs. ``Weekend`` is a bool and is one-hot encoded as
#: ``Weekend_False``/``Weekend_True``; the four integer code columns are treated
#: as categories, not magnitudes (``OperatingSystems_1`` is not "less than"
#: ``OperatingSystems_2``).
CATEGORICAL_FEATURES: tuple[str, ...] = (
    "Month",
    "VisitorType",
    "OperatingSystems",
    "Browser",
    "Region",
    "TrafficType",
    "Weekend",
)

#: Months flagged by ``Is_Peak_Month`` (issue #3 specification).
PEAK_MONTHS: tuple[str, ...] = ("Nov", "May", "Dec")

#: Columns expected in the raw CSV (18). Used to validate the input loudly.
RAW_COLUMNS: tuple[str, ...] = (
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "PageValues",
    "SpecialDay",
    "Month",
    "OperatingSystems",
    "Browser",
    "Region",
    "TrafficType",
    "VisitorType",
    "Weekend",
    "Revenue",
)

#: Numerical guard used by ``Bounce_to_Exit_Ratio`` so it is defined at 0 exit.
EXIT_EPSILON = 1e-5


# --------------------------------------------------------------------------- #
# Loading & cleaning
# --------------------------------------------------------------------------- #


def load_dataset(
    path: str | Path | None = None,
    *,
    drop_duplicates: bool = True,
    verbose: bool = False,
) -> pd.DataFrame:
    """Load the raw UCI Online Shoppers CSV and return a clean dataframe.

    Parameters
    ----------
    path:
        CSV to read. Defaults to :data:`DATA_PATH`
        (``data/online_shoppers_intention.csv``).
    drop_duplicates:
        When ``True`` (default) exact duplicate rows are removed. The raw file
        contains 125 duplicates; this yields **12_205 rows**. Pass ``False``
        only to reproduce the before/after comparison in the notebook.
    verbose:
        Print the raw and cleaned row counts.

    Returns
    -------
    pandas.DataFrame
        Columns in :data:`RAW_COLUMNS` order, index reset, no missing values,
        with:

        * ``Revenue`` as ``int8`` in ``{0, 1}`` where ``1`` means a purchase.
        * ``Weekend`` as ``bool``.
        * ``Month`` and ``VisitorType`` as ``str``.
        * every other column numeric (``int64`` or ``float64``).

    Raises
    ------
    FileNotFoundError
        If ``path`` does not exist.
    ValueError
        If the CSV is missing any of :data:`RAW_COLUMNS`.

    Notes
    -----
    This function performs *no* scaling, encoding or imputation. All learned
    transformations live in :func:`build_preprocessor` and are fitted later.
    """
    csv_path = Path(path) if path is not None else DATA_PATH
    if not csv_path.exists():
        raise FileNotFoundError(f"Dataset not found: {csv_path}")

    df = pd.read_csv(csv_path)

    missing = [c for c in RAW_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"CSV is missing required columns: {missing}")

    raw_rows = len(df)
    if drop_duplicates:
        df = df.drop_duplicates()

    df = df.loc[:, list(RAW_COLUMNS)].copy()
    df[TARGET_COLUMN] = df[TARGET_COLUMN].astype("int8")
    df["Weekend"] = df["Weekend"].astype(bool)
    df["Month"] = df["Month"].astype(str)
    df["VisitorType"] = df["VisitorType"].astype(str)
    df = df.reset_index(drop=True)

    if verbose:
        print(f"raw rows        : {raw_rows}")
        print(f"duplicates      : {raw_rows - len(df)}")
        print(f"cleaned rows    : {len(df)}")
        print(f"missing values  : {int(df.isna().sum().sum())}")

    return df


def add_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of ``df`` with the six engineered features appended.

    Parameters
    ----------
    df:
        Output of :func:`load_dataset` **or** a subset of it. Must contain the
        raw columns the formulas need (see Notes). The input is not mutated.

    Returns
    -------
    pandas.DataFrame
        ``df`` plus :data:`ENGINEERED_FEATURES` appended in that order. Row
        order and index are preserved, so ``y = df[TARGET_COLUMN]`` stays
        aligned. All six new columns are numeric; ``Is_Peak_Month`` is ``int8``.

    Raises
    ------
    ValueError
        If a column required by a formula is absent.

    Notes
    -----
    Formulas (issue #3 specification):

    * ``Total_Pages`` = ``Administrative + Informational + ProductRelated``
    * ``Total_Duration`` = ``Administrative_Duration + Informational_Duration
      + ProductRelated_Duration``
    * ``Avg_Product_Time`` = ``ProductRelated_Duration / (ProductRelated + 1)``
    * ``Product_Page_Ratio`` = ``ProductRelated / (Total_Pages + 1)``
    * ``Bounce_to_Exit_Ratio`` = ``BounceRates / (ExitRates + 1e-5)``
    * ``Is_Peak_Month`` = ``1`` if ``Month in {"Nov", "May", "Dec"}`` else ``0``

    Every formula is row-local: it uses only that session's own columns and
    never the target, so it cannot leak test information. The ``+1`` and
    ``+1e-5`` denominators keep the ratios finite for zero-activity sessions.

    ``Total_Pages`` and ``Total_Duration`` are exact sums of columns that remain
    in the matrix, so they add no new rank: see
    :data:`LINEARLY_DEPENDENT_GROUPS`. Keep them for the required rubric deliverable
    and for tree models, but drop or group them before interpreting linear
    coefficients, permutation importance or SHAP values.
    """
    required = (
        "Administrative",
        "Administrative_Duration",
        "Informational",
        "Informational_Duration",
        "ProductRelated",
        "ProductRelated_Duration",
        "BounceRates",
        "ExitRates",
        "Month",
    )
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"add_features() needs columns: {missing}")

    out = df.copy()

    out["Total_Pages"] = (
        out["Administrative"] + out["Informational"] + out["ProductRelated"]
    ).astype("int64")
    out["Total_Duration"] = (
        out["Administrative_Duration"]
        + out["Informational_Duration"]
        + out["ProductRelated_Duration"]
    )
    out["Avg_Product_Time"] = out["ProductRelated_Duration"] / (
        out["ProductRelated"] + 1
    )
    out["Product_Page_Ratio"] = out["ProductRelated"] / (out["Total_Pages"] + 1)
    out["Bounce_to_Exit_Ratio"] = out["BounceRates"] / (
        out["ExitRates"] + EXIT_EPSILON
    )
    out["Is_Peak_Month"] = out["Month"].isin(PEAK_MONTHS).astype("int8")

    return out


# --------------------------------------------------------------------------- #
# Leakage-free transformation
# --------------------------------------------------------------------------- #


def build_preprocessor() -> ColumnTransformer:
    """Build the **unfitted**, deterministic preprocessing ``ColumnTransformer``.

    Returns
    -------
    sklearn.compose.ColumnTransformer
        Two named branches, both applied to the columns listed in
        :data:`NUMERIC_FEATURES` / :data:`CATEGORICAL_FEATURES`:

        ``("num", RobustScaler(), NUMERIC_FEATURES)``
            Median/IQR scaling. Chosen over ``StandardScaler`` because the
            duration and ``PageValues`` distributions are heavily right-skewed
            and contain genuine high-engagement buyers that must **not** be
            deleted (issue #3 pitfall). ``RobustScaler`` is outlier-resistant,
            preserves rank order, and needs no ``log1p``.

        ``("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES)``
            ``handle_unknown="ignore"`` emits an all-zero block for a category
            unseen during ``fit`` instead of raising. This is what makes the
            exported artifact safe for live traffic that shows up with a month
            or traffic type absent from ``X_train``.

        ``sparse_threshold=0.0`` forces a **dense** ``float64`` output and
        ``remainder="drop"`` guarantees only the declared columns survive.

        Both branches are single-step ``Pipeline`` objects, so reach the fitted
        estimator through the nested step name::

            prep.named_transformers_["num"].named_steps["scaler"]   # RobustScaler
            prep.named_transformers_["cat"].named_steps["onehot"]   # OneHotEncoder

    Notes
    -----
    The returned object is stateless until fitted. Call ``fit_transform`` on
    ``X_train`` and plain ``transform`` on ``X_test``/live data::

        prep = build_preprocessor()
        X_train_t = prep.fit_transform(X_train)
        X_test_t  = prep.transform(X_test)

    Fitting on the concatenation of train and test would leak the test
    medians/IQRs and category vocabulary into training. Do not do it.

    ``NUMERIC_FEATURES`` is linearly rank-deficient by construction:
    ``Total_Pages`` and ``Total_Duration`` are exact sums of columns that remain
    in the matrix. See :data:`LINEARLY_DEPENDENT_GROUPS` before reading linear
    coefficients, permutation importance or SHAP values.

    Examples
    --------
    >>> prep = build_preprocessor()
    >>> sorted(name for name, _, _ in prep.transformers)
    ['cat', 'num']
    """
    numeric_pipeline = Pipeline(steps=[("scaler", RobustScaler())])

    categorical_pipeline = Pipeline(
        steps=[
            (
                "onehot",
                OneHotEncoder(
                    handle_unknown="ignore",
                    sparse_output=False,
                    dtype=np.float64,
                ),
            )
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, list(NUMERIC_FEATURES)),
            ("cat", categorical_pipeline, list(CATEGORICAL_FEATURES)),
        ],
        remainder="drop",
        sparse_threshold=0.0,
        verbose_feature_names_out=False,
    )


def build_pipeline(estimator=None) -> Pipeline:
    """Wrap :func:`build_preprocessor` and an estimator into one ``Pipeline``.

    Parameters
    ----------
    estimator:
        Any scikit-learn compatible estimator, e.g.
        ``LogisticRegression(max_iter=1000, class_weight="balanced")``. When
        ``None`` a ``RandomForestClassifier(random_state=RANDOM_STATE)`` is used
        so the pipeline is immediately runnable.

    Returns
    -------
    sklearn.pipeline.Pipeline
        Steps ``("prep", build_preprocessor())`` then ``("model", estimator)``.
        Fit it on ``(X_train, y_train)`` only; the scaler and encoder inside are
        fitted on the training fold by construction, which is exactly what
        issue #4 needs for its cross-validation and SMOTE experiments
        (``imblearn.pipeline.Pipeline`` can reuse ``build_preprocessor()``).

    Examples
    --------
    >>> pipe = build_pipeline()
    >>> pipe.named_steps["model"]                    # doctest: +SKIP
    RandomForestClassifier(random_state=42)
    """
    if estimator is None:
        estimator = RandomForestClassifier(random_state=RANDOM_STATE)

    return Pipeline(steps=[("prep", build_preprocessor()), ("model", estimator)])


def split_dataset(
    df: pd.DataFrame,
    *,
    test_size: float = TEST_SIZE,
    random_state: int = RANDOM_STATE,
    target_column: str = TARGET_COLUMN,
):
    """Stratified train/test split performed **before** any fitting.

    Parameters
    ----------
    df:
        Dataframe returned by :func:`add_features` (raw + engineered columns).
    test_size:
        Fraction held out. Default :data:`TEST_SIZE` (``0.2``).
    random_state:
        Seed. Default :data:`RANDOM_STATE` (``42``) — the project-wide value.
    target_column:
        Label column to isolate as ``y``. Default :data:`TARGET_COLUMN`.

    Returns
    -------
    X_train, X_test, y_train, y_test
        ``X_*`` are dataframes with every column except ``target_column``;
        ``y_*`` are ``pandas.Series`` of ``int8`` ``{0, 1}``. ``stratify`` keeps
        the ~15.5% purchase rate in both partitions.

    Notes
    -----
    This is deliberately the *only* splitting entry point in the project: the
    split happens on raw+engineered values, so no scaler, encoder, imputer or
    resampler can ever see the test rows.
    """
    from sklearn.model_selection import train_test_split

    if target_column not in df.columns:
        raise ValueError(f"{target_column!r} not in dataframe")

    X = df.drop(columns=[target_column])
    y = df[target_column].astype("int8")

    return train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=random_state,
        stratify=y,
    )


# --------------------------------------------------------------------------- #
# Introspection helpers
# --------------------------------------------------------------------------- #


def get_feature_names(preprocessor: ColumnTransformer) -> list[str]:
    """Return the model-matrix column names, in output order, after fitting.

    Parameters
    ----------
    preprocessor:
        A **fitted** object from :func:`build_preprocessor`.

    Returns
    -------
    list[str]
        ``len(...)`` equals ``X_transformed.shape[1]``. Order is
        ``NUMERIC_FEATURES`` first, then the categorical blocks in
        ``CATEGORICAL_FEATURES`` order. Names are **unprefixed** because
        ``verbose_feature_names_out=False``: the first 16 entries are exactly
        ``NUMERIC_FEATURES``, and categorical entries look like ``"Month_Aug"``
        or ``"Weekend_True"`` (no ``cat__`` prefix).

    Raises
    ------
    sklearn.exceptions.NotFittedError
        If ``preprocessor`` has not been fitted.

    Examples
    --------
    >>> names = get_feature_names(prep)              # doctest: +SKIP
    >>> names[:3]                                     # doctest: +SKIP
    ['Administrative', 'Administrative_Duration', 'Informational']
    >>> names[16]                                     # doctest: +SKIP
    'Month_Aug'
    """
    return [str(n) for n in preprocessor.get_feature_names_out()]


def outlier_report(
    df: pd.DataFrame,
    columns: Sequence[str] | None = None,
    *,
    iqr_multiplier: float = 1.5,
) -> pd.DataFrame:
    """Count IQR-based outliers per numeric column **without** dropping rows.

    Parameters
    ----------
    df:
        Dataframe with numeric columns (raw or engineered).
    columns:
        Columns to inspect. Defaults to :data:`RAW_NUMERIC_FEATURES`.
    iqr_multiplier:
        Fence width. ``1.5`` is the Tukey convention; ``3.0`` is "extreme".

    Returns
    -------
    pandas.DataFrame
        One row per column with ``q1``, ``q3``, ``iqr``, ``lower_fence``,
        ``upper_fence``, ``outlier_count`` and ``outlier_pct``, sorted by
        ``outlier_pct`` descending.

    Notes
    -----
    Exists so the notebook (and issue #5's error analysis) can *justify*
    keeping skewed sessions. High ``ProductRelated_Duration`` and ``PageValues``
    rows are frequently real buyers, so they are retained and neutralised by
    ``RobustScaler`` in the pipeline instead of being deleted.
    """
    cols = list(columns) if columns is not None else list(RAW_NUMERIC_FEATURES)
    records = []
    for col in cols:
        series = pd.to_numeric(df[col], errors="coerce").dropna()
        q1, q3 = series.quantile([0.25, 0.75])
        iqr = q3 - q1
        lower = q1 - iqr_multiplier * iqr
        upper = q3 + iqr_multiplier * iqr
        count = int(((series < lower) | (series > upper)).sum())
        records.append(
            {
                "column": col,
                "q1": float(q1),
                "q3": float(q3),
                "iqr": float(iqr),
                "lower_fence": float(lower),
                "upper_fence": float(upper),
                "outlier_count": count,
                "outlier_pct": round(100 * count / max(len(series), 1), 3),
            }
        )
    return pd.DataFrame.from_records(records).sort_values(
        "outlier_pct", ascending=False, ignore_index=True
    )


def skew_report(
    df: pd.DataFrame, columns: Iterable[str] | None = None
) -> pd.DataFrame:
    """Report skewness and kurtosis to justify ``RobustScaler`` over ``log1p``.

    Parameters
    ----------
    df:
        Dataframe with numeric columns.
    columns:
        Columns to inspect. Defaults to :data:`NUMERIC_FEATURES` that exist.

    Returns
    -------
    pandas.DataFrame
        ``column``, ``skew``, ``kurtosis``, ``zero_share`` (fraction of exactly
        zero values), sorted by ``skew`` descending.

    Notes
    -----
    ``|skew| > 1`` is a common threshold for "heavily skewed". Reporting it
    documents the decision to keep raw values and let ``RobustScaler``
    (median/IQR, rank-preserving, outlier-resistant) handle them, rather than
    applying ``log1p`` which would need integer offsets for the ratio features.
    """
    cols = (
        list(columns)
        if columns is not None
        else [c for c in NUMERIC_FEATURES if c in df.columns]
    )
    records = []
    for col in cols:
        series = pd.to_numeric(df[col], errors="coerce")
        records.append(
            {
                "column": col,
                "skew": round(float(series.skew()), 3),
                "kurtosis": round(float(series.kurt()), 3),
                "zero_share": round(float((series == 0).mean()), 3),
            }
        )
    return pd.DataFrame.from_records(records).sort_values(
        "skew", ascending=False, ignore_index=True
    )


__all__ = [
    "PROJECT_ROOT",
    "DATA_PATH",
    "TARGET_COLUMN",
    "RANDOM_STATE",
    "TEST_SIZE",
    "RAW_COLUMNS",
    "RAW_NUMERIC_FEATURES",
    "ENGINEERED_FEATURES",
    "NUMERIC_FEATURES",
    "CATEGORICAL_FEATURES",
    "PEAK_MONTHS",
    "LINEARLY_DEPENDENT_GROUPS",
    "load_dataset",
    "add_features",
    "build_preprocessor",
    "build_pipeline",
    "split_dataset",
    "get_feature_names",
    "outlier_report",
    "skew_report",
]
