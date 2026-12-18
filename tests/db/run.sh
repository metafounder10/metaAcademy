#!/usr/bin/env bash
# Database tests: builds a fresh database from the migrations and runs the checks in tests/db/*.test.sql.
# Needs a Postgres 15+ server. Connection comes from the usual PG* variables (PGHOST, PGUSER, PGPASSWORD, PGPORT).
# Locally on Linux:  sudo -u postgres npm run test:db
# Drops and recreates the database named by TEST_DB (default metaacademy_test).
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${TEST_DB:-metaacademy_test}"
dropdb --if-exists "$DB"
createdb "$DB"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")
"${PSQL[@]}" -f tests/db/fake_supabase.sql
for f in supabase/migrations/*.sql; do
  echo "migrate  $f"
  "${PSQL[@]}" -f "$f"
done
status=0
for t in tests/db/*.test.sql; do
  echo "test     $t"
  if ! "${PSQL[@]}" -f "$t"; then status=1; fi
done
dropdb "$DB"
if [ "$status" = 0 ]; then echo "database tests passed"; else echo "database tests FAILED"; fi
exit "$status"
