FROM clickhouse/clickhouse-server:26.8.49.6-alpine

# Custom logging and low-resource configs
COPY logs.xml /etc/clickhouse-server/config.d/logs.xml
COPY low-resources.xml /etc/clickhouse-server/config.d/low-resources.xml
COPY memory.xml /etc/clickhouse-server/config.d/memory.xml

# User profile overrides
COPY default-profile-low-resources-overrides.xml /etc/clickhouse-server/users.d/default-profile-low-resources-overrides.xml
# admin-rbac.xml intentionally excluded — Railway entrypoint creates the admin
# user via CLICKHOUSE_USER env var (CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 lets
# it create users); the service users are made by migrate.sh apply.

# Schema migrations: the owner runs /opt/clickhouse-migrations/migrate.sh
# (status | apply | adopt). Nothing runs at startup; no init scripts.
COPY migrations/ /opt/clickhouse-migrations/migrations/
COPY --chmod=755 migrate.sh /opt/clickhouse-migrations/migrate.sh

# ipv4-only.xml intentionally excluded — Docker bridge workaround, not needed on Railway

# Backups: backup.sh / restore.sh run in this image too (a cron service on
# Railway). curl signs the S3 deletes of retention.
RUN apk add --no-cache curl bash
COPY --chmod=755 backup.sh restore.sh /opt/clickhouse-migrations/
