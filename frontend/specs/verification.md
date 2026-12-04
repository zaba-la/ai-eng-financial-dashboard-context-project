# Verification trail

How the specs were checked. Legend: ✅ verified in `/docs` / OpenAPI · ❌ PM claim that is wrong (corrected in the spec) · ❓ not verifiable from the API (decision taken in the spec).

Environment: `docker compose up -d`, schema from `curl localhost:8000/openapi.json`, probes with `curl`. Dataset range on that day: `2025-12-02 … 2026-11-27`.

## Types (`api-types.ts`, `param-types.ts`)

| Claim | Status | Evidence |
| --- | --- | --- |
| `MetricsFacets` = `operation_types`, `business_types`, `categories`, `min_date`, `max_date`, all required | ✅ | `components.schemas.MetricsFacets.required` |
| `/facets` takes no query params | ✅ | `paths./api/metrics/facets.get` has no `parameters` |
| `MetricsAlert` = `period: string`, `outcome_total`, `baseline_average`, `increase_ratio: number`, all required | ✅ | `components.schemas.MetricsAlert` |
| Alerts and top categories responses are arrays | ✅ | Response schema `type: array` for both |
| `TopCategoryItem` = `category` (enum of 5), `operation_type`, `total_amount` | ✅ | `components.schemas.TopCategoryItem` |
| `/api/metrics` accepts `start_date`, `end_date` as `format: date`, optional | ✅ | `anyOf [string/date, null]`, `required: false` |
| `threshold` `minimum: 0`, default `0.3`, no maximum | ✅ | schema + `curl ...alerts?threshold=-1` → 422 `greater_than_equal` |
| `limit` 1–20, default 5 | ✅ | schema + `limit=0` → 422 |
| `operation_type` default on top categories is `outcome` | ✅ | schema `default: "outcome"` |
| `business_type` is case-sensitive | ✅ | `business_type=b2b` → 422 `literal_error` |
| `HTTPValidationError.detail[]` has `loc`, `msg`, `type` (required) and `input`, `ctx` (optional) | ✅ | `components.schemas.ValidationError` |

## Behaviour (README edge cases)

| Probe | Result | Used in |
| --- | --- | --- |
| `alerts` (default) | 3 rows: `2026-03` 0.4685, `2026-06` 0.335, `2026-08` 0.3118 | F2 examples |
| `alerts?threshold=1` | `[]` | F2 edge 1 |
| `alerts?start_date=2026-03-01&end_date=2026-03-31` | `[]` | F2 edge 2 |
| `alerts?start_date=2026-02-01&end_date=2026-03-31` | `2026-03` with `increase_ratio` 2.5425 | F2 edge 4 (baseline depends on range) |
| `metrics?start_date=2026-10-01&end_date=2026-01-01` | `[]` (200) | F1 edge 3 |
| `metrics?start_date=` | 422 | Global rule: no empty params |
| `metrics?start_date=2026-13-01` | 422 `date_from_datetime_parsing` | Global errors |
| `metrics?start_date=2026-11-27` | 1 row (inclusive bound) | F1 edge 1, inclusive dates |
| `categories/top?operation_type=income&limit=5&business_type=B2B` | `sales` 557903.97, `others` 57636.75 | F3 example, edge 3 |
| same, `business_type=B2C` | `sales` 574193.41, `others` 68412.74 | F3 example |
| `categories/top?...&start_date=2099-01-01` | `[]` | F3 edge 1 |

## PM claims

| PM claim | Status | Note |
| --- | --- | --- |
| Metrics endpoint needs a filter extension | ❌ | Already supports dates |
| Baseline = 3-period moving average | ❌ | Cumulative mean (`detect_outcome_alerts` in `routes.py`) |
| Facets give categories per group | ❌ | One global list |
| Top categories give % of group | ❌ | Only `total_amount`; derived in UI |
| Threshold range 0.01–1.0 | ❓ | API only enforces `≥ 0`; UI enforces the PM range |
| One page for B2B vs B2C | ❓ | No router in the app: hash view (`#/comparison`), no new dependency |
