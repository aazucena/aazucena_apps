FROM clickhouse/clickhouse-server:26.8.49.6-alpine

# Custom logging and low-resource configs
COPY logs.xml /etc/clickhouse-server/config.d/logs.xml
COPY low-resources.xml /etc/clickhouse-server/config.d/low-resources.xml
COPY memory.xml /etc/clickhouse-server/config.d/memory.xml

# User profile overrides
COPY default-profile-low-resources-overrides.xml /etc/clickhouse-server/users.d/default-profile-low-resources-overrides.xml
# admin-rbac.xml intentionally excluded — Railway entrypoint creates the admin
# user via CLICKHOUSE_USER env var; additional RBAC is handled by 03_rbac_security.sql

# Init SQL scripts — run automatically on first boot
COPY scripts/ /docker-entrypoint-initdb.d/

# ipv4-only.xml intentionally excluded — Docker bridge workaround, not needed on Railway
