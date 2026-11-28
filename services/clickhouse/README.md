# 📊 AAZUCENA_LYTICS // ClickHouse OLAP Node

This service provides the high-performance OLAP (Online Analytical Processing) backbone for the portfolio's telemetry and engineering intelligence.

## 🚀 Role

- **Data Warehouse:** Stores high-volume telemetry events, AI trajectories, and system integrity logs.
- **Aggregation:** Uses Materialized Views (`mv_daily_event_summary`, etc.) to accelerate dashboard queries.
- **Security:** Implements RBAC (Role-Based Access Control) with restricted users for ingestion and viewing.

## 🛠️ Tech Stack

- **Engine:** ClickHouse Server (Latest)
- **Interface:** `clickhouse-connect` (Python) / HTTP (Port 8123)
- **Optimization:** Low-resource configuration for <2GB RAM environments.

## 📁 Key Files

- `scripts/01_init_analytics_schema.sql`: Core table definitions.
- `scripts/02_materialized_views.sql`: Performance aggregation layer.
- `scripts/03_rbac_security.sh`: User and permission management (passwords from the environment).
- `backup.sh`: Automated native database backups.

## 🔗 Integration

- **Ingestion:** Receives data via the Analytics Dashboard's ingestion API.
- **Querying:** Queried by the `intel-engine` and `analytics` app for real-time insights.

## 🔑 User passwords and rotation

`telemetry_ingest` and `dashboard_viewer` are created on first boot by `scripts/03_rbac_security.sh`, which reads `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` and aborts if either is unset. No password lives in the repo.

The two previous passwords were committed in plaintext, and git history still holds them. Rotation is required:

1. Set `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` to new values on the Railway service.
2. Apply them to the running database (init scripts do not run on an existing volume) through `clickhouse-client` on the service:

   ```sql
   ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY '<new ingest password>';
   ALTER USER dashboard_viewer IDENTIFIED WITH sha256_password BY '<new viewer password>';
   ```

3. Set the same values as `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` in the analytics app's Vercel environment and redeploy.

## 🧪 Tests

`bash services/clickhouse/tests/run.sh` runs every `tests/*.test.sh`. `no-committed-secrets.test.sh` fails when a file outside `tests/` (Markdown aside) holds a literal `IDENTIFIED ... BY '...'` password.
