# Component specification

Frontend components for the three PM features. Implementation is **out of scope** for this branch: this file is the brief a coding agent builds from.

- Types: [`api-types.ts`](./api-types.ts) (responses) and [`param-types.ts`](./param-types.ts) (query params). Every prop below uses those types or the existing ones in `src/lib/financial-types.ts`.
- Endpoints, parameter rules and edge cases: [`README.md`](./README.md).
- Conventions follow `.agents/rules/frontend.md`: files in `src/components/dashboard/` (kebab-case), PascalCase named exports, a local `interface <Name>Props`, Tailwind semantic tokens, `Card` wrappers, `h2` titles, and all formatting through `src/lib/financial-utils.ts` (`formatCurrency`, `formatPercent`, month labels per `.skills/financial-data-formatting`).
- Every data component has the three standard states: **loading** (`Skeleton` with the same footprint), **empty** (explicit message), **data**. Errors use a `role="alert"` banner, and the rest of the page keeps rendering.

## Shared decisions

| Topic | Decision |
| --- | --- |
| Where state lives | `App.tsx` owns `dateRange: DateRangeFilter`, `threshold: number` and `view: 'overview' \| 'comparison'`. Components are presentational and receive data and callbacks through props. Fetching stays in `App.tsx` (or a page-level container), never inside table or chart components. |
| Shared date range | One `dateRange` state is shared by both pages. Moving between Overview and Comparison keeps the selected range. |
| Navigation (Feature 3 "new page") | There is no router and no new dependency without asking. Use a `view` state synced to `location.hash` (`#/` = overview, `#/comparison`), switched by `DashboardNav`. |
| Facets | `GET /api/metrics/facets` is fetched **once** at app start and passed down as `facets: FacetsResponse \| null`. |
| Date display | Input values stay `YYYY-MM-DD` strings end to end. Hint labels use a pure helper (e.g. `formatDateLabel('2025-12-02')` → `Dec 2, 2025`) built from string parts, never `new Date(str)`. |

---

## Feature 1 — Date range filter

### Layout

```text
┌ DashboardHeader ──────────────────────────────────────────────┐
│ Financial Overview                        [Dec 2025 – Nov 2026] │
├ DashboardNav ─────────────────────────────────────────────────┤
│ (Overview) (B2B vs B2C)                                        │
├ DateRangeFilter ──────────────────────────────────────────────┤
│ From [2026-01-01]  To [          ]  [Clear]                    │
│ Data available: Dec 2, 2025 – Nov 27, 2026                     │
│ Showing from Jan 1, 2026 onward                    (live text) │
└───────────────────────────────────────────────────────────────┘
  KPIRow · IncomeOutcomeChart · ProfitPercentChart · AnomalyAlertsTable
```

The filter sits right under the header and nav, full width. On `sm+` the two inputs share one row; on mobile they stack.

### `DateRangeFilter` (`date-range-filter.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `value` | `DateRangeFilter` | yes | Current applied range. `{}` = no filter. |
| `onChange` | `(next: DateRangeFilter) => void` | yes | Called only with a **valid** range (see rules). Empty inputs are omitted keys, never `''`. |
| `availableRange` | `Pick<FacetsResponse, 'min_date' \| 'max_date'> \| null` | yes | From facets. `null` while loading or on facets error. |
| `loading` | `boolean` | no | Facets still loading: hint renders a `Skeleton` line. Inputs stay usable. |
| `disabled` | `boolean` | no | Disables both inputs and the Clear button. |

Elements:

- Two native `<input type="date">` with visible `<label>`s "From" and "To". They get `min={availableRange.min_date}` and `max={availableRange.max_date}` when known. The "To" input also gets `min={value.start_date}`, and the "From" input gets `max={value.end_date}`.
- A **Clear** button, shown only when at least one date is set. It calls `onChange({})`.
- `DateRangeHint` (below) for the available range.
- A polite live region (`aria-live="polite"`) that describes the active filter (see the table).

Behaviour:

| Inputs | Request sent | Live text |
| --- | --- | --- |
| both empty | no date params (whole dataset) | "Showing all available data" |
| only **From** | `start_date` only, open-ended to the newest data | "Showing from Jan 1, 2026 onward" |
| only **To** | `end_date` only, from the oldest data | "Showing up to Mar 31, 2026" |
| both, `start ≤ end` | both params (inclusive on both ends) | "Showing Jan 1, 2026 – Mar 31, 2026" |
| both, `start > end` | **nothing sent**; the last valid range stays applied | inline error "Start date must be on or before end date" |
| a date outside `[min_date, max_date]` | **nothing sent**; the last valid range stays applied | inline error "Pick a date between Dec 2, 2025 and Nov 27, 2026" |

- An input with an error gets `aria-invalid="true"` and `aria-describedby` pointing to the error text.
- `start_date == end_date` is valid (a single day).
- Changes apply immediately when an input holds a complete valid date. There is no Apply button. A native date input only emits `''` or a full `YYYY-MM-DD`, so no debounce is needed.
- If facets failed (`availableRange === null` and not loading), the range-bound check is skipped, the hint shows "Available range unavailable", and filtering still works.

### `DateRangeHint` (`date-range-hint.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `range` | `Pick<FacetsResponse, 'min_date' \| 'max_date'> \| null` | yes | Range to describe. |
| `loading` | `boolean` | no | Renders a one-line `Skeleton`. |

It renders `Data available: {formatDateLabel(min_date)} – {formatDateLabel(max_date)}` in `text-xs text-muted-foreground`. With `range === null` and not loading it renders "Available range unavailable". The range is always the **full dataset** (facets ignore filters), so it never changes when the user filters.

### What the filter affects

On the Overview page, everything currently shown is refetched with the range: `GET /api/metrics?start_date&end_date`. `KPIRow`, `IncomeOutcomeChart`, `ProfitPercentChart` and the header period badge (`formatPeriodLabel`) are recomputed from the filtered movements, and they need no prop changes. `AnomalyAlertsTable` also refetches with the same range (Feature 2). If the filtered range has no movements, the existing components show their current empty states ("No data available to display"), and the KPIs show `$0` / `0.0%`.

One known gap to fix while implementing: `formatPeriodLabel([])` returns `"Last 12 months"`, which would be wrong in the header badge when a filter matches no data. When `dateRange` has at least one bound, the badge must show the selected range (same text as the live region, without "Showing") instead of the label derived from the data.

---

## Feature 2 — Anomaly alerts table

Placed **below the charts** on the Overview page, full width, inside a `Card` titled "Spending anomalies" (`h2`) with the description "Months where outcome rose above the average of the previous months in the selected range".

### `AnomalyAlertsCard` (`anomaly-alerts-card.tsx`): container card

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `alerts` | `AlertsResponse \| null` | yes | `null` = not loaded yet or failed. |
| `threshold` | `number` | yes | Current input value (it may be invalid while the user types). |
| `onThresholdChange` | `(next: number) => void` | yes | Called on every input change with the parsed number (`NaN` when empty). |
| `loading` | `boolean` | no | Request in flight. |
| `error` | `string \| null` | no | Fetch error message. Shown as an inline `role="alert"` inside the card. |
| `rangeHasEnoughPeriods` | `boolean` | yes | `false` when the selected range spans fewer than 2 calendar months (see the empty state). Derived in `App.tsx` from `dateRange` and facets by a pure helper. |

The card renders `AlertThresholdInput` in the `CardHeader` (right-aligned on `sm+`) and `AnomalyAlertsTable` in `CardContent`.

### `AlertThresholdInput` (`alert-threshold-input.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `value` | `number` | yes | Current threshold ratio. |
| `onChange` | `(next: number) => void` | yes | Raw parsed value, including invalid values. |
| `id` | `string` | no | For the label and error association. |

- `<input type="number" min="0.01" max="1" step="0.01">` from `ALERT_THRESHOLD` in `param-types.ts`, with the visible label "Alert threshold".
- Helper text shows the ratio as a percent: `0.3` → "Flag increases above 30%".
- **Out of range** (`< 0.01`, `> 1`, empty/`NaN`): the input gets `aria-invalid="true"` and the error text "Enter a ratio between 0.01 and 1.0" (linked with `aria-describedby`). **No request is sent.** The table keeps showing the last valid result, with a muted note "Showing results for threshold 0.30". Values are never clamped silently.
- Valid values trigger a refetch. Debounce typing by 300 ms so that `0.2` → `0.25` doesn't fire two requests.
- The default on first load is `0.3`. It is not persisted.

### `AnomalyAlertsTable` (`anomaly-alerts-table.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `alerts` | `AlertsResponse` | yes | Rows to render, already sorted by `period` asc (API order). Don't re-sort. |
| `loading` | `boolean` | no | Renders 3 skeleton rows under the header. |
| `emptyMessage` | `string` | yes | Text for the empty state (chosen by the card, see below). |

Semantic `<table>` with a `<caption class="sr-only">` and `<th scope="col">`. Numbers are right-aligned with `tabular-nums`.

| # | Column header | Source field | Data type | Display |
| --- | --- | --- | --- | --- |
| 1 | Period | `period` (`string`, `YYYY-MM`) | text | Month label `Mar 2026` (month-label helper, not `new Date(str)`) |
| 2 | Outcome | `outcome_total` (`number`, USD) | currency | `formatCurrency` → `$88,077` |
| 3 | Avg. of previous months | `baseline_average` (`number`, USD) | currency | `formatCurrency` |
| 4 | Increase | `increase_ratio` (`number`, ratio) | percent | `'+' + formatPercent(increase_ratio * 100)` → `+46.9%`, using the outcome badge colour (`--outcome-badge`) |

Column 3 is **not** a "3-period moving average" as the PM wrote: the API returns the mean of **all** previous periods in the range. The header says what the number really is. See `README.md` → PM mismatches.

### Empty and error states (explicit, the table never disappears)

The card always renders the table area. It picks one of these:

| Condition | What renders |
| --- | --- |
| `loading` and no previous data | `AnomalyAlertsTable` with skeleton rows |
| `error` | Inline `role="alert"`: "Couldn't load anomaly alerts." The threshold input stays usable. |
| `alerts.length === 0` and `!rangeHasEnoughPeriods` | Table header plus one full-width row: "Select a range of at least two months to detect anomalies." |
| `alerts.length === 0` (normal) | Table header plus one full-width row: "No anomalies above {formatPercent(threshold*100)} in the selected period." |
| `alerts.length > 0` | Rows |

The empty row is a real `<tr><td colSpan={4}>` so screen readers still announce the table. When a refetch is in flight with previous data, the old rows stay with `aria-busy="true"` on the table, so there is no flash of skeleton.

---

## Feature 3 — B2B vs B2C comparison page

Rendered when `view === 'comparison'` (`#/comparison`). It reuses `DashboardHeader`, `DashboardNav` and `DateRangeFilter` (same shared `dateRange`).

### Layout

```text
DashboardHeader · DashboardNav · DateRangeFilter
┌ BusinessLineComparisonPage ───────────────────────────────────┐
│ ┌ BusinessLinePanel (B2B) ──┐  ┌ BusinessLinePanel (B2C) ──┐  │
│ │ B2B · Total $615,541      │  │ B2C · Total $642,606      │  │
│ │ TopCategoriesTable        │  │ TopCategoriesTable        │  │
│ └───────────────────────────┘  └───────────────────────────┘  │
│ ┌ BusinessLineTotalsChart ───────────────────────────────────┐ │
│ │  ███ B2B   ████ B2C   (total income)                       │ │
│ └────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────┘
```

The two panels sit side by side (`grid-cols-1 lg:grid-cols-2`, B2B on the left) and stack on mobile with B2B first. The chart spans the full width below both panels.

### `DashboardNav` (`dashboard-nav.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `view` | `'overview' \| 'comparison'` | yes | Active view. |
| `onViewChange` | `(next: 'overview' \| 'comparison') => void` | yes | Also updates `location.hash`. |

A `<nav aria-label="Dashboard views">` with two links (`href="#/"`, `href="#/comparison"`), labelled "Overview" and "B2B vs B2C". The active link gets `aria-current="page"`.

### `BusinessLineComparisonPage` (`business-line-comparison-page.tsx`): page container

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `dateRange` | `DateRangeFilter` | yes | Applied range. |

It owns the two requests for its data (B2B and B2C top categories, in parallel with `Promise.all`), so it is the only Feature 3 component that fetches. It derives the totals and shares in render (no extra state) and passes them down. Each request is `TopCategoriesParams = { ...TOP_CATEGORIES_DEFAULTS, business_type, ...dateRange }`. Each panel tracks its own loading and error state, so one failing line doesn't blank the other.

### `BusinessLinePanel` (`business-line-panel.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `businessType` | `BusinessType` | yes | `'B2B'` or `'B2C'`. Used for the title and `aria-labelledby`. |
| `categories` | `TopCategoriesResponse \| null` | yes | API rows for this line. `null` = loading or failed. |
| `loading` | `boolean` | no | Skeleton for the total and 5 skeleton rows. |
| `error` | `string \| null` | no | Inline `role="alert"`: "Couldn't load {businessType} income." |

A `Card` with the `h2` "{businessType} income" and a subtitle "Total {formatCurrency(total)}", where `total = sum(categories[].total_amount)`. The body is a `TopCategoriesTable`.

### `TopCategoriesTable` (`top-categories-table.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `rows` | `TopCategoryRow[]` | yes | Display rows (see below), API order (`total_amount` desc). |
| `loading` | `boolean` | no | 5 skeleton rows. |
| `emptyMessage` | `string` | yes | Text for the empty state. |
| `caption` | `string` | yes | Screen-reader caption, e.g. "Top income categories, B2B". |

`TopCategoryRow` is a **view type**. Add it to `src/lib/financial-types.ts` when implementing (camelCase, since it is derived):

```ts
interface TopCategoryRow {
  category: Category        // from CategoryEntry.category
  totalAmount: number       // CategoryEntry.total_amount (USD)
  shareOfGroup: number      // percent 0–100, totalAmount / groupTotal * 100
}
```

Built by a pure helper `toTopCategoryRows(entries: TopCategoriesResponse): TopCategoryRow[]` in `financial-utils.ts`, with tests. `groupTotal` is the sum of **all** returned `total_amount`. Because `Category` has only 5 values and the request uses `limit=5`, the response always contains every income category of the group, so that sum **is** the group's total income. If `groupTotal` is `0`, `shareOfGroup` is `0` (never `NaN`).

| Column | Type | Display |
| --- | --- | --- |
| Category | `Category` | Capitalised label (`sales` → "Sales"), via a small label map in `lib` |
| Income | `number` | `formatCurrency` |
| % of {businessType} total | `number` (0–100) | `formatPercent` → `90.6%` |

Shares can add up to 100.0% ± 0.1 because of rounding. That's fine; don't force-adjust.

**Empty top-5** (`rows.length === 0`, which the API returns when the range has no income for that line): the panel keeps its card, the subtitle reads "Total $0", and the table renders its header plus one row `<td colSpan={3}>` with "No income recorded for {businessType} in the selected period." Each panel decides its own empty state, so one panel can be empty while the other has data.

The PM asked for "top 5" rows, but the data today has only 2 income categories (`sales`, `others`), so a panel shows 1–2 rows in practice. The table must not pad to 5 or show placeholder rows.

### `BusinessLineTotalsChart` (`business-line-totals-chart.tsx`)

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `data` | `BusinessLineTotal[]` | yes | Exactly two points, B2B then B2C. |
| `loading` | `boolean` | no | `ChartCardSkeleton`. |

```ts
interface BusinessLineTotal {   // view type, add to financial-types.ts
  businessType: BusinessType   // 'B2B' | 'B2C'
  totalIncome: number          // USD, sum of that panel's total_amount
}
```

- A Recharts vertical `BarChart` in the standard chart card (`Card` → header "Total income: B2B vs B2C" → `ResponsiveContainer height={280}`). It is lazy-loaded with `React.lazy` + `Suspense` (`ChartCardSkeleton` fallback), and it passes `title` and `desc` to the chart for accessibility.
- **Two data points**: X = business line (`B2B`, `B2C`), Y = total income in USD for the selected range. Y-axis ticks use `$12k`, and the tooltip uses `formatCurrency`. Bars use `--chart-income`; add `--chart-b2b` / `--chart-b2c` tokens in both `:root` and `.dark` if the lines need different colours.
- Below the chart, a text summary for screen readers and quick reading: "B2C income is 4.4% higher than B2B" (or "equal"). The difference is relative to the smaller total. When one total is 0, show only the totals.
- One panel empty (total 0): still render both bars; the empty one has height 0 and its tooltip shows `$0`.
- **Both** totals 0: render the standard empty state "No data available to display" instead of the bars.
- If either panel request failed, the chart shows "Comparison unavailable" (it never draws half a comparison).
