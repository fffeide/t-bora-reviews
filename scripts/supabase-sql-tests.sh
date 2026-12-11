#!/usr/bin/env bash
# Applies every Supabase migration to a throwaway PostgreSQL database and runs
# the behavioural SQL tests in supabase/tests. Uses the standard PG* variables
# (PGHOST, PGPORT, PGUSER, PGPASSWORD). Never point it at a real Supabase project.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${SUPABASE_TEST_DB:-tabora_reviews_test}"
case "${PGHOST:-}" in *supabase.co*|*supabase.com*) echo "Refusing to run against a Supabase host." >&2; exit 2;; esac

psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists \"$DB\"" -c "create database \"$DB\""
run() { psql -q -X -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }

run "$ROOT/supabase/tests/000_supabase_stubs.sql"
for migration in "$ROOT"/supabase/migrations/*.sql; do
  echo "migration $(basename "$migration")"
  run "$migration" 2> >(grep -v 'NOTICE' >&2)
done
for test in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "test $(basename "$test")"
  run "$test"
done
