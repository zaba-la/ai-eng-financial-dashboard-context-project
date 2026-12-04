# Frontend specs: data contract

Specification for three PM features on the financial dashboard. **Nothing here is implemented yet**: no React components, no fetch calls, no backend changes. A coding agent should be able to build each feature from these files alone.

| File | Content |
| --- | --- |
| [`api-types.ts`](./api-types.ts) | Response types: `FacetsResponse`, `AlertEntry` / `AlertsResponse`, `CategoryEntry` / `TopCategoriesResponse`, `ValidationErrorResponse` |
| [`param-types.ts`](./param-types.ts) | Query param types: `DateRangeFilter`, `MetricsParams`, `AlertsParams`, `TopCategoriesParams`, plus UI bounds and defaults |
| [`components.md`](./components.md) | Components, props, layout and conditional rendering per feature |
| [`verification.md`](./verification.md) | How each claim was checked against the live API |
| `tsconfig.json` | Type-checks the specs: `cd frontend/specs && npx tsc --noEmit` (or `docker compose exec -w /app/specs frontend npx tsc --noEmit`) |

**Source of truth**: the live OpenAPI at `http://localhost:8000/docs` (`/openapi.json`), backed by `backend/app/routes.py`. Start it with `docker compose up -d`.

## Global rules (all endpoints)

- **Base URL**: `import.meta.env.VITE_API_BASE_URL ?? ""` + path, the same as the existing `App.tsx`.
- **Dates**: `YYYY-MM-DD`, timezone-less, **inclusive** on both ends. Send a key only when it has a value; `start_date=` (empty) → **422**. Never build or parse them with `new Date(str)` (UTC shift in the Americas; see `.skills/financial-data-formatting`).
- **Responses are bare JSON arrays** for alerts and top categories (not `{ data: [...] }`). No pagination.
- **Errors**: invalid params → **HTTP 422** with `ValidationErrorResponse` (`detail[].loc`, `msg`, `type`). The UI validates first so 422 shouldn't happen. If it does, show a generic message, not `msg`. Network or 5xx → `role="alert"` banner, and the page keeps rendering.
- **Dataset**: mock data, 360 movements covering **the 12 months before the current month**, regenerated per request. Dates roll forward each month, so never hardcode years in code, tests or examples. On the day this was written: `min_date = 2025-12-02`, `max_date = 2026-11-27`.
- **No contradictory requests**: the UI never sends `start_date > end_date` (the API would answer `200 []`, which looks like "no data" instead of a mistake).

---

## Feature 1 — Date range filter (Overview page)

### Endpoints

| Call | When | Request type | Response type |
| --- | --- | --- | --- |
| `GET /api/metrics/facets` | once, at app start | none (it takes **no** params) | `FacetsResponse` |
| `GET /api/metrics?start_date&end_date` | on load and every time the range changes | `MetricsParams` (= `DateRangeFilter`) | `FinancialMovement[]` (existing type in `src/lib/financial-types.ts`) |

The PM mentioned "the filter extension on the existing metrics endpoint". **No extension is needed**: `/api/metrics` already accepts `start_date` and `end_date` (verified in OpenAPI). It also accepts `category` and `operation_type`; this feature doesn't send them.

### Parameters

| Param | Type | Required | Valid values | Notes |
| --- | --- | --- | --- | --- |
| `start_date` | `string` | no | real date `YYYY-MM-DD` | UI also requires `min_date ≤ start_date ≤ max_date` and `≤ end_date` |
| `end_date` | `string` | no | real date `YYYY-MM-DD` | UI also requires `min_date ≤ end_date ≤ max_date` and `≥ start_date` |

### Response fields used

`FacetsResponse.min_date` and `.max_date` (`YYYY-MM-DD`) are used for the "Data available" hint and the inputs' `min`/`max`. The other facets fields are not used by this feature.

### Edge cases

| # | Case | API behaviour (verified) | UI must show |
| --- | --- | --- | --- |
| 1 | Only **From** filled | Filters `create_date ≥ start_date`, no upper bound | Data from that date onward; live text "Showing from {date} onward" |
| 2 | Only **To** filled | Filters `create_date ≤ end_date`, no lower bound | Data up to that date; "Showing up to {date}" |
| 3 | `start_date > end_date` | `200 []` | Inline error "Start date must be on or before end date"; **no request**; the previous data stays |
| 4 | Range valid but has no movements (e.g. a single day without data) | `200 []` | KPIs `$0` / `0.0%`, charts "No data available to display", header badge shows the selected range (not "Last 12 months") |
| 5 | Date outside `[min_date, max_date]` typed by hand | Accepted, returns fewer or no rows | Inline error "Pick a date between {min} and {max}"; no request |
| 6 | Facets request fails | n/a | Hint "Available range unavailable"; inputs work without `min`/`max`; skip check 5 |
| 7 | Both cleared | Full dataset | "Showing all available data" |

---

## Feature 2 — Anomaly alerts table (Overview page, below the charts)

### Endpoint

| Call | When | Request type | Response type |
| --- | --- | --- | --- |
| `GET /api/metrics/alerts?threshold&start_date&end_date` | on load, when the threshold changes (valid values only, 300 ms debounce), and when the date range changes | `AlertsParams` | `AlertsResponse` (= `AlertEntry[]`) |

### Parameters

| Param | Type | Required | API accepts | UI sends | Notes |
| --- | --- | --- | --- | --- | --- |
| `threshold` | `number` | API: no (default `0.3`); UI: always sends it | any `≥ 0` (else 422) | `0.01 – 1.0`, step `0.01`, default `0.3` | Ratio, not percent. Alert when `increase_ratio > threshold` (strict) |
| `group_by` | `'day' \| 'week' \| 'month'` | no | enum | omitted (= `month`) | The table is monthly |
| `start_date` / `end_date` | `string` | no | `YYYY-MM-DD` | from Feature 1's `dateRange` | Same rules as Feature 1 |
| `business_type` | `'B2B' \| 'B2C'` | no | enum | omitted | The table covers both lines |

### Response → columns

| Column | Field | Type | Display |
| --- | --- | --- | --- |
| Period | `period` | `string` `YYYY-MM` | `Mar 2026` |
| Outcome | `outcome_total` | `number` USD | `$88,077` |
| Avg. of previous months | `baseline_average` | `number` USD | `$59,978` |
| Increase | `increase_ratio` | `number` ratio (4 dp) | `+46.9%` (× 100) |

The response is sorted by `period` ascending; keep that order. Rows always satisfy `increase_ratio > threshold`.

### Edge cases

| # | Case | API behaviour (verified) | UI must show |
| --- | --- | --- | --- |
| 1 | No period exceeds the threshold (e.g. `threshold=1` on the full range) | `200 []` | The table stays, with the header plus the row "No anomalies above 100.0% in the selected period." **It never disappears.** |
| 2 | Range covers fewer than 2 months (e.g. `2026-03-01…2026-03-31`) | `200 []`: the first period has no baseline and can't be flagged | Row "Select a range of at least two months to detect anomalies." |
| 3 | Threshold out of range in the UI (`0`, `1.5`, `-1`, empty) | Not sent (the API would accept `0` and `1.5` and return 422 for `-1`) | `aria-invalid` + "Enter a ratio between 0.01 and 1.0"; the last valid rows stay, with the note "Showing results for threshold X" |
| 4 | The date range changes the baseline | The baseline only uses months **inside** the range, so the same month can change: `2026-03` gives `0.4685` on the full range but `2.5425` with `start_date=2026-02-01` | Nothing special: always refetch on range change and never cache rows across ranges |
| 5 | Request fails | n/a | Inline `role="alert"` "Couldn't load anomaly alerts."; the threshold input stays usable |

---

## Feature 3 — B2B vs B2C comparison (new page `#/comparison`)

### Endpoints

| Call | When | Request type | Response type |
| --- | --- | --- | --- |
| `GET /api/metrics/categories/top?operation_type=income&limit=5&business_type=B2B[&start_date&end_date]` | on page open and on range change | `TopCategoriesParams` | `TopCategoriesResponse` |
| same with `business_type=B2C` | in parallel with the one above | `TopCategoriesParams` | `TopCategoriesResponse` |
| `GET /api/metrics/facets` | already loaded at app start (Feature 1) | none | `FacetsResponse` (only for the date hint) |

The PM's URL omits `business_type`. Without it the API **mixes both lines**, so each panel must send its own value. That makes two requests, one per panel.

### Parameters

| Param | Type | Required | API accepts | UI sends |
| --- | --- | --- | --- | --- |
| `operation_type` | `'income' \| 'outcome'` | API: no, **default `outcome`** | enum | always `'income'` (omitting it would rank spend) |
| `limit` | `number` (int) | no (default 5) | `1 – 20` (else 422) | `5` |
| `business_type` | `'B2B' \| 'B2C'` | API: no; UI: yes | enum, case-sensitive (`b2b` → 422) | `'B2B'` / `'B2C'` |
| `start_date` / `end_date` | `string` | no | `YYYY-MM-DD` | shared `dateRange` |

### Derived values (frontend, pure helpers in `src/lib/financial-utils.ts`)

- `groupTotal = Σ total_amount` of that panel's response. Because `Category` has 5 values and `limit=5`, the response is exhaustive, so this is the group's real total income.
- `shareOfGroup = total_amount / groupTotal × 100` (0 when `groupTotal` is 0).
- Chart points: `[{ businessType: 'B2B', totalIncome: groupTotal(B2B) }, { businessType: 'B2C', totalIncome: groupTotal(B2C) }]`.

Example (full range, day of writing): B2B = sales $557,904 (90.6%) + others $57,637 (9.4%) = **$615,541**; B2C = **$642,606**.

### Edge cases

| # | Case | API behaviour (verified) | UI must show |
| --- | --- | --- | --- |
| 1 | A line has no income in the range (e.g. range outside the data) | `200 []` | That panel: "Total $0" plus the row "No income recorded for {B2B/B2C} in the selected period." The other panel renders normally |
| 2 | Both lines empty | `[]` and `[]` | Both panel empty states; the chart shows "No data available to display" instead of two zero bars |
| 3 | Fewer than 5 categories | Today income only has `sales` and `others` → 1–2 rows | Show only the returned rows; no padding or placeholder rows |
| 4 | One of the two requests fails | n/a | The failing panel shows an inline alert; the other panel still renders; the chart shows "Comparison unavailable" |
| 5 | `start_date > end_date` | `200 []` (for both) | Blocked by `DateRangeFilter` (Feature 1, case 3), no request |

---

## PM brief vs real API (resolved in this spec)

| PM wording | Reality (OpenAPI / `routes.py`) | Resolution |
| --- | --- | --- |
| F1: "filter extension on the existing metrics endpoint" | `/api/metrics` already has `start_date` / `end_date` | No backend change; just send them |
| F2: "moving average of the 3 previous periods" | `baseline_average` = mean of **all** previous periods in the range | Column labelled "Avg. of previous months". If the PM really needs 3 periods, that is a **backend change** (new param or field). Ask before implementing |
| F2: "percentage increase" | API returns `increase_ratio` (fraction, 4 dp) | UI multiplies by 100 for display |
| F2: threshold "between 0.01 and 1.0" | API accepts any `≥ 0`, with no upper bound | Bounds enforced in the UI only (`ALERT_THRESHOLD`) |
| F3: "available categories for each group from facets" | Facets return one global `categories` list (income + outcome mixed); there is no per-business-type facet | Each panel's categories come from its own top-categories response; facets are only used for the date hint |
| F3: "% of the group total" | The API returns no percentage | Derived on the frontend (`shareOfGroup`) |
| F3: endpoint URL without `business_type` | Without it, both lines are mixed | One request per panel with `business_type` |
| F3: "top 5 categories" | Income only uses 2 categories in the data | The table shows what comes back (1–2 rows) |

## Definition of done for the implementation (later)

Frontend `npm run build`, `npm run lint` and `npm test` (also with `TZ=America/Mexico_City`) pass. New pure helpers (`toTopCategoryRows`, `formatDateLabel`, the range validation, `rangeHasEnoughPeriods`) have unit tests, including a range that crosses a year boundary and a date on the 1st of a month.
