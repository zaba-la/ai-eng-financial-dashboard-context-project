/**
 * API response types for the three frontend-spec features
 * (date range filter, anomaly alerts table, B2B vs B2C comparison).
 *
 * Source of truth: live OpenAPI at http://localhost:8000/openapi.json
 * (FastAPI `/docs`), backend models in `backend/app/routes.py`.
 * Every property below was checked against `components.schemas` there;
 * see `verification.md` for the trail.
 *
 * Wire format rules (see `.agents/rules/api-contract.md`):
 * - JSON fields are `snake_case`; these types keep them as-is.
 * - OpenAPI `format: date` is a timezone-less `YYYY-MM-DD` string. Never
 *   parse it with `new Date(str)` + local getters (UTC-shift bug).
 * - All money values are USD floats rounded to 2 decimals by the backend.
 *
 * Domain literal unions are reused from the existing app so specs and
 * implementation cannot drift.
 */
import {
  type BusinessType,
  type Category,
  type OperationType,
} from '@/lib/financial-types'

/** Calendar date as sent by the API: `YYYY-MM-DD` (OpenAPI `format: date`). */
export type IsoDate = string

/**
 * Response of `GET /api/metrics/facets` (OpenAPI schema `MetricsFacets`).
 *
 * Takes no query parameters: it always describes the **whole** dataset,
 * regardless of any filter the user has applied.
 *
 * Used by:
 * - Feature 1: `min_date` / `max_date` feed the "available range" hint and
 *   the `min` / `max` attributes of the date inputs.
 * - Feature 3: the same hint on the comparison page.
 *
 * Note: facets are NOT broken down per business type. `categories` is one
 * global list mixing income and outcome categories, so it cannot tell which
 * categories each group has (see `README.md` → Feature 3, PM mismatch).
 */
export interface FacetsResponse {
  /** Operation types present in the dataset, sorted alphabetically. Today: `['income', 'outcome']`. */
  operation_types: OperationType[]
  /** Business lines present in the dataset, sorted alphabetically. Today: `['B2B', 'B2C']`. */
  business_types: BusinessType[]
  /**
   * Every category present in the dataset (income and outcome mixed),
   * sorted alphabetically. Today: all 5 values of `Category`.
   */
  categories: Category[]
  /** Oldest movement date in the dataset, `YYYY-MM-DD`. Rolls forward daily (mock data covers the last 12 months). */
  min_date: IsoDate
  /** Most recent movement date in the dataset, `YYYY-MM-DD`. Always `>= min_date`. */
  max_date: IsoDate
}

/**
 * One item of `GET /api/metrics/alerts` (OpenAPI schema `MetricsAlert`).
 *
 * A period is flagged when
 * `(outcome_total - baseline_average) / baseline_average > threshold`
 * (strictly greater). The first period of the filtered range can never be
 * flagged because it has no previous periods.
 */
export interface AlertEntry {
  /**
   * Period key. Format depends on `group_by` (the spec always uses the
   * default `month`): month `YYYY-MM`, week `YYYY-Www` (ISO week),
   * day `YYYY-MM-DD`. Display it with the financial-data-formatting skill
   * helpers, never via `new Date()`.
   */
  period: string
  /** Total outcome (spend) recorded in `period`, USD, 2 decimals, `>= 0`. */
  outcome_total: number
  /**
   * Average outcome of **all** previous periods inside the filtered range
   * (cumulative mean from the first period in range up to `period - 1`),
   * USD, 2 decimals, always `> 0`.
   * Not a 3-period moving average, despite the PM brief (verified in
   * `detect_outcome_alerts`).
   */
  baseline_average: number
  /**
   * Increase over the baseline as a **ratio**, 4 decimals
   * (e.g. `0.4685` = +46.85 %). Always `> threshold` of the request.
   * Multiply by 100 only for display (`formatPercent`).
   */
  increase_ratio: number
}

/**
 * Response of `GET /api/metrics/alerts`: a bare JSON array, not an object.
 * Sorted by `period` ascending. Empty array `[]` when nothing exceeds the
 * threshold (HTTP 200, not 404).
 */
export type AlertsResponse = AlertEntry[]

/**
 * One item of `GET /api/metrics/categories/top`
 * (OpenAPI schema `TopCategoryItem`).
 *
 * The API returns no share/percentage. The "% of group total" column is
 * derived on the frontend (see `components.md` → `TopCategoriesTable`).
 */
export interface CategoryEntry {
  /** Category name as a literal union value, e.g. `'sales'`. Display label is a frontend concern. */
  category: Category
  /** Echo of the requested `operation_type`. Always `'income'` for Feature 3. */
  operation_type: OperationType
  /** Sum of `amount` for this category within the filters, USD, 2 decimals, `> 0`. */
  total_amount: number
}

/**
 * Response of `GET /api/metrics/categories/top`: a bare JSON array.
 * Sorted by `total_amount` descending, at most `limit` items, `[]` when no
 * movement matches. Income currently only uses `sales` and `others`, so in
 * practice it holds 0–2 items even with `limit=5`.
 */
export type TopCategoriesResponse = CategoryEntry[]

/**
 * FastAPI validation error body, returned with HTTP 422 for any invalid
 * query param (bad date, `threshold < 0`, `limit` outside 1–20,
 * unknown `business_type`, …). Declared in OpenAPI as `HTTPValidationError`.
 */
export interface ValidationErrorResponse {
  /** List of problems. Optional in the OpenAPI schema; FastAPI always sends it in practice. */
  detail?: ValidationErrorItem[]
}

/** One entry of `ValidationErrorResponse.detail` (OpenAPI `ValidationError`). */
export interface ValidationErrorItem {
  /** Location of the bad input, e.g. `['query', 'threshold']`. */
  loc: (string | number)[]
  /** Human-readable message in English. Do not show it raw to users. */
  msg: string
  /** Pydantic error code, e.g. `'greater_than_equal'`. */
  type: string
  /** The rejected raw value (untyped in OpenAPI), e.g. `'-1'`. */
  input?: unknown
  /** Extra constraint data, e.g. `{ ge: 0 }`. OpenAPI types it as a free-form object. */
  ctx?: Record<string, unknown>
}
