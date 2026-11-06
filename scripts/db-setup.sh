#!/bin/sh
# Local development only. Starts Postgres, creates the test database, applies migrations to
# both databases, and allows the salon_app role to log in with its development password.
set -e

ADMIN="postgres://root:mysecretpassword@localhost:5432"

psql_admin() {
	docker compose exec -T db psql -v ON_ERROR_STOP=1 -U root -d local "$@"
}

docker compose up -d --wait

if ! psql_admin -tAc "select 1 from pg_database where datname = 'salon_test'" | grep -q 1; then
	psql_admin -c 'create database salon_test'
fi

DATABASE_ADMIN_URL="$ADMIN/local" npx drizzle-kit migrate
DATABASE_ADMIN_URL="$ADMIN/salon_test" npx drizzle-kit migrate

psql_admin -c "alter role salon_app login password 'salon_app_dev'"
