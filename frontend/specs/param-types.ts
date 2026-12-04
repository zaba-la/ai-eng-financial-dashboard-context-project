/**
 * Query-parameter types for the three frontend-spec features.
 *
 * Source of truth: `paths.*.get.parameters` in the live OpenAPI
 * (http://localhost:8000/openapi.json). Names are the exact wire names
 * (`snake_case`). Omit a key (or leave it `undefined`) to not send it;
 * never send an empty string — FastAPI rejects `start_date=` with 422.
 */
import { type BusinessType, type OperationType } from '@/lib/financial-types'
import { type IsoDate } from './api-types'

/**
 * Optional, inclusive date window shared by every feature.
 *
 * Accepted by `GET /api/metrics`, `/api/metrics/alerts` and
 * `/api/metrics/categories/top`. NOT accepted by `/api/metrics/facets`.
 *
 * - Both omitted → whole dataset.
 * - Only one set → open-ended range on the other side (verified: the API
 *   filters each bound independently).
 * - `start_date > end_date` → API answers 200 with `[]`; the UI blocks this
 *   case before calling (see `components.md` → `DateRangeFilter`).
 */
export interface DateRangeFilter {
  /**
   * First day included, `YYYY-MM-DD` (OpenAPI `string`, `format: date`).
   * Must be a real calendar date, otherwise 422. Optional.
   */
  start_date?: IsoDate
  /**
   * Last day included, `YYYY-MM-DD` (OpenAPI `string`, `format: date`).
   * Must be a real calendar date, otherwise 422. Optional.
   */
  end_date?: IsoDate
}

/**
 * Params of `GET /api/metrics` once Feature 1 is wired. The endpoint
 * already supports the date filter today; no backend change is needed.
 * The dashboard does not use the endpoint's `category` / `operation_type`
 * filters, so they are left out on purpose.
 */
export type MetricsParams = DateRangeFilter

/** Period granularity accepted by `group_by` (OpenAPI enum `day | week | month`). */
export type GroupBy = 'day' | 'week' | 'month'

/** Params of `GET /api/metrics/alerts` (Feature 2). */
export interface AlertsParams extends DateRangeFilter {
  /**
   * Minimum increase ratio that triggers an alert (strict `>`).
   * API accepts any number `>= 0` (default `0.3`); the **UI** restricts it
   * to `0.01 – 1.0`, step `0.01`, and never sends a value outside that range.
   * Ratio, not percent: `0.3` = 30 %.
   */
  threshold: number
  /**
   * Aggregation period. API default `month`; the anomaly table always sends
   * (or omits, equivalently) `month`. Kept optional for future use.
   */
  group_by?: GroupBy
  /**
   * Restrict to one business line. Omitted by Feature 2 (the table covers
   * both lines). Values: `'B2B' | 'B2C'`.
   */
  business_type?: BusinessType
}

/** Params of `GET /api/metrics/categories/top` (Feature 3). */
export interface TopCategoriesParams extends DateRangeFilter {
  /**
   * Which side of the ledger to rank. API default is `'outcome'`, so
   * Feature 3 must always send `'income'` explicitly.
   */
  operation_type: OperationType
  /** Max items to return, integer `1 – 20` (API default `5`). Feature 3 sends `5`. */
  limit: number
  /**
   * Business line to rank. Required by Feature 3 (one request per panel:
   * `'B2B'` and `'B2C'`), although optional in the API — omitting it mixes
   * both lines.
   */
  business_type: BusinessType
}

/** Bounds the UI enforces on `AlertsParams.threshold` (stricter than the API's `>= 0`). */
export const ALERT_THRESHOLD = {
  min: 0.01,
  max: 1,
  step: 0.01,
  default: 0.3,
} as const

/** Values Feature 3 sends for every top-categories request. */
export const TOP_CATEGORIES_DEFAULTS = {
  operation_type: 'income',
  limit: 5,
} as const satisfies Pick<TopCategoriesParams, 'operation_type' | 'limit'>
