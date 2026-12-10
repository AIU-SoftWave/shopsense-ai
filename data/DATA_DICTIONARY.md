# Data Dictionary — UCI Online Shoppers Purchasing Intention Dataset

## 1. Dataset Source and Provenance

| Item | Value |
| :--- | :--- |
| Dataset name | Online Shoppers Purchasing Intention Dataset |
| UCI Machine Learning Repository ID | `468` |
| Official dataset page | <https://archive.ics.uci.edu/dataset/468/online+shoppers+purchasing+intention+dataset> |
| Official download archive | <https://archive.ics.uci.edu/static/public/468/online+shoppers+purchasing+intention+dataset.zip> |
| File inside the official archive | `online_shoppers_intention.csv` |
| Local repository path | `data/online_shoppers_intention.csv` |
| Retrieved on | 2026-12-10 |
| UCI DOI | [10.24432/C5F88Q](https://doi.org/10.24432/C5F88Q) |
| License | [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/legalcode) |

The local CSV is a byte-for-byte copy of the `online_shoppers_intention.csv` file contained in the official UCI ZIP archive. It has not been cleaned, filtered, de-duplicated, or otherwise modified.

| Integrity check | Value |
| :--- | :--- |
| CSV size | 1,072,063 bytes |
| CSV SHA-256 | `b3055ee355f59134d851d32641183cb4a8b45def7124d2f50442a042f358e0d9` |
| Download archive SHA-256 | `2972e6184d3ad7beaaa831d9fc2b059dc3ee29df69d1ec593c466a5cd8485d14` |

### Official citation

> Sakar, C. & Kastro, Y. (2018). *Online Shoppers Purchasing Intention Dataset* [Dataset]. UCI Machine Learning Repository. <https://doi.org/10.24432/C5F88Q>.

```bibtex
@dataset{sakar2018online,
  author    = {Sakar, C. and Kastro, Yomi},
  title     = {Online Shoppers Purchasing Intention Dataset},
  year      = {2018},
  publisher = {UCI Machine Learning Repository},
  doi       = {10.24432/C5F88Q},
  url       = {https://archive.ics.uci.edu/dataset/468/online+shoppers+purchasing+intention+dataset}
}
```

### CC BY 4.0 attribution

This dataset is licensed under the Creative Commons Attribution 4.0 International license (CC BY 4.0). Attribution must be given to the dataset creators, C. Sakar and Yomi Kastro, and to the UCI Machine Learning Repository, with a link to the license. The dataset may be shared and adapted for any purpose, including commercial use, provided appropriate credit is given.

---

## 2. Shape Confirmation

The expected shape was **12,330 rows × 18 columns**. This was confirmed from the downloaded file rather than assumed.

| Measure | Official UCI metadata | Measured from `data/online_shoppers_intention.csv` |
| :--- | :---: | :---: |
| Instances (data rows) | 12,330 | **12,330** |
| Features | 17 | 17 |
| Target columns | 1 (`Revenue`) | 1 (`Revenue`) |
| Total columns | 18 | **18** |
| Expected shape confirmed | — | **Yes: 12,330 × 18** |

The dataset represents 12,330 browsing sessions. According to the official dataset description, each session belongs to a different user over a one-year period.

---

## 3. Official Metadata Versus Measured Observations

This document deliberately separates two kinds of information:

- **Official metadata** — descriptions, roles, and declared types published by the UCI Machine Learning Repository for dataset `468`.
- **Measured observations** — values computed directly from the downloaded CSV in this repository.

Measured statistics were produced with Python 3.12.3 and pandas 3.1.2 using `pandas.read_csv("data/online_shoppers_intention.csv")`.

Where UCI's declared type differs from the values actually present in the CSV, both are shown. In particular, UCI declares `Administrative_Duration`, `Informational_Duration`, `PageValues`, and `SpecialDay` as `Integer`, but the downloaded file contains fractional values in those columns. They are therefore treated as numeric/continuous values for analysis, while the official declaration is preserved in the table below.

---

## 4. Data Dictionary — All 18 Columns

| # | Column | Role | Official UCI type | Observed pandas dtype | Meaning | Valid range / allowed categories |
| :---: | :--- | :--- | :---: | :---: | :--- | :--- |
| 1 | `Administrative` | Feature | Integer | `int64` | Number of administrative pages visited during the session. | Observed integers **0–27**. UCI publishes no explicit range. |
| 2 | `Administrative_Duration` | Feature | Integer | `float64` | Total time spent on administrative pages during the session. | Observed **0.0–3398.75**. Fractional values are present, so treat as a continuous duration. UCI does not state the time unit. |
| 3 | `Informational` | Feature | Integer | `int64` | Number of informational pages visited during the session. | Observed integers **0–24**. UCI publishes no explicit range. |
| 4 | `Informational_Duration` | Feature | Integer | `float64` | Total time spent on informational pages during the session. | Observed **0.0–2549.375**. Fractional values are present, so treat as a continuous duration. UCI does not state the time unit. |
| 5 | `ProductRelated` | Feature | Integer | `int64` | Number of product-related pages visited during the session. | Observed integers **0–705**. UCI publishes no explicit range. |
| 6 | `ProductRelated_Duration` | Feature | Continuous | `float64` | Total time spent on product-related pages during the session. | Observed **0.0–63973.52223**. UCI does not state the time unit. |
| 7 | `BounceRates` | Feature | Continuous | `float64` | Percentage of visitors who enter the site through a page and leave ("bounce") without triggering another request to the analytics server during that session. | Observed **0.0–0.2**, expressed as a proportion (0.2 = 20%). UCI publishes no explicit numeric range. |
| 8 | `ExitRates` | Feature | Continuous | `float64` | Percentage of pageviews to a page that were the last pageview in the session. | Observed **0.0–0.2**, expressed as a proportion (0.2 = 20%). UCI publishes no explicit numeric range. |
| 9 | `PageValues` | Feature | Integer | `float64` | Average value of the pages a user visited before completing an e-commerce transaction. | Observed **0.0–361.7637419**. Fractional values are present, so treat as continuous despite UCI's `Integer` declaration. |
| 10 | `SpecialDay` | Feature | Integer | `float64` | Closeness of the visit time to a special day (for example, Mother's Day or Valentine's Day); larger values indicate closer proximity. | Observed values: **0.0, 0.2, 0.4, 0.6, 0.8, 1.0**. Treat as ordinal/continuous; 1.0 is maximum closeness. |
| 11 | `Month` | Feature | Categorical | `str` | Month of the visit. | Observed categories: **Aug, Dec, Feb, Jul, June, Mar, May, Nov, Oct, Sep**. No January or April records are present. |
| 12 | `OperatingSystems` | Feature (categorical code) | Integer | `int64` | Identifier for the visitor's operating system. This is a label code, not a measurement. | Observed integer codes: **1–8**. UCI does not publish a code-to-operating-system mapping. |
| 13 | `Browser` | Feature (categorical code) | Integer | `int64` | Identifier for the visitor's browser. This is a label code, not a measurement. | Observed integer codes: **1–13**. UCI does not publish a code-to-browser mapping. |
| 14 | `Region` | Feature (categorical code) | Integer | `int64` | Identifier for the visitor's region. This is a label code, not a measurement. | Observed integer codes: **1–9**. UCI does not publish a code-to-region mapping. |
| 15 | `TrafficType` | Feature (categorical code) | Integer | `int64` | Identifier for the traffic source through which the visitor arrived. This is a label code, not a measurement. | Observed integer codes: **1–20**. UCI does not publish a code-to-traffic-source mapping. |
| 16 | `VisitorType` | Feature | Categorical | `str` | Visitor type: new visitor, returning visitor, or other. | Allowed observed values: **`New_Visitor`, `Returning_Visitor`, `Other`**. |
| 17 | `Weekend` | Feature | Binary | `bool` | Boolean indicator of whether the visit date is a weekend. | **`True` / `False`** (stored in the CSV as `TRUE` / `FALSE`). |
| 18 | `Revenue` | **Target** | Binary | `bool` | Purchase outcome of the session. `True` means the session ended with a shopping transaction; `False` means it did not. | **`True` / `False`** (stored in the CSV as `TRUE` / `FALSE`). |

### Note on integer-coded categorical columns

`OperatingSystems`, `Browser`, `Region`, and `TrafficType` are stored as integers only because each integer identifies a category. They are **categorical codes, not continuous measurements**. Arithmetic operations such as means, distances, and linear scaling are not meaningful on these raw codes. They should be handled as categorical variables (for example, with one-hot encoding or an explicit categorical dtype) during preprocessing in Issue #2.

The official UCI metadata does not publish the semantic meaning of the numeric codes for these four columns. This dictionary therefore records the observed code sets without inventing a code-to-label mapping.

---

## 5. Target Variable — `Revenue`

`Revenue` is the binary classification target.

| `Revenue` value | Meaning | Count | Percentage of sessions |
| :---: | :--- | ---: | ---: |
| `False` | Session did **not** end with a purchase (non-buyer) | **10,422** | **84.5255%** |
| `True` | Session ended with a purchase (buyer) | **1,908** | **15.4745%** |
| **Total** | — | **12,330** | **100.0000%** |

Class imbalance: approximately **84.53% non-buyers vs. 15.47% buyers**, a majority-to-minority ratio of about **5.46:1**. This imbalance should be considered during modeling in later issues.

The official UCI abstract reports the same class counts: 10,422 negative-class sessions and 1,908 positive-class sessions.

---

## 6. Missing Values

| Measure | Result |
| :--- | ---: |
| Columns checked | 18 |
| Total missing values | **0** |
| Columns with at least one missing value | **0** |

Every column has **0 missing values**. This agrees with the official UCI metadata, which states that the dataset has no missing values.

---

## 7. Exact Duplicate Rows

| Measure | Result |
| :--- | ---: |
| Exact duplicate rows beyond the first occurrence | **125** |
| Duplicate rate | **1.0138%** of 12,330 rows |
| Unique rows | **12,205** |

Duplicate rows are **retained** in `data/online_shoppers_intention.csv` as required. No de-duplication or other cleaning was performed in Issue #1. The dataset has no session identifier, so identical feature rows may represent genuinely separate sessions.

---

## 8. Column Coverage Checklist

All 18 columns are documented above:

- **Numeric features (10):** `Administrative`, `Administrative_Duration`, `Informational`, `Informational_Duration`, `ProductRelated`, `ProductRelated_Duration`, `BounceRates`, `ExitRates`, `PageValues`, `SpecialDay`
- **Categorical/binary features (7):** `Month`, `OperatingSystems`, `Browser`, `Region`, `TrafficType`, `VisitorType`, `Weekend`
- **Target (1):** `Revenue`
- **Total:** 17 features + 1 target = **18 columns**

This matches the official UCI description of **10 numerical and 8 categorical attributes**, where the 8 categorical attributes include the `Revenue` target.

---

## 9. Reproduction Snippet

The measured statistics in this document can be reproduced with:

```python
import pandas as pd

df = pd.read_csv("data/online_shoppers_intention.csv")

print(df.shape)
print(df.columns.tolist())
print(df.isna().sum())
print(df.duplicated().sum())
print(df["Revenue"].value_counts())
print(df["Revenue"].value_counts(normalize=True) * 100)
```

---

## 10. Scope and Limitations

- This document covers **dataset ingestion and schema profiling only**. It does not define preprocessing, feature engineering, or modeling decisions; those belong to later issues.
- The original CSV is preserved without row deletion or value modification. The 125 exact duplicate rows remain in the file.
- UCI does not publish units for the duration columns or semantic mappings for the integer-coded categorical columns. No such information has been invented here.
- UCI's declared `Integer` type for `Administrative_Duration`, `Informational_Duration`, `PageValues`, and `SpecialDay` conflicts with the fractional values observed in the CSV. The observed dtype and ranges are reported alongside the official declaration so downstream work can handle these columns correctly.
- The dataset is licensed under CC BY 4.0; reuse must preserve the attribution and citation given in Section 1.
