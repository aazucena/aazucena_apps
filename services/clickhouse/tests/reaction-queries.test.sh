#!/usr/bin/env bash
# The analytics reaction queries, taken from the routes so the routes are what is
# tested, on seeded rows:
# - trajectories: the confirm step (index 100) stays out of length, R and the steps;
#   visitorScore is the newest reaction row's score, null included (a withdrawn 👍
#   reads empty, not +1);
# - reactions/top: one vote per answer per emoji, so one answer's churn counts once.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"
repo="$(cd "$dir/../../.." && pwd)"
stats="$repo/apps/analytics/src/app/api/stats"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

# The SQL of `const <name> = \`` up to the closing backtick, with the route's
# CONFIRM_STEP_INDEX filled in. Fails when anything else is interpolated.
route_sql() {
  local file="$1" name="$2" sql
  sql="$(awk -v start="const $name = \`" '
    index($0, start) { on = 1; next }
    on && /^[[:space:]]*`/ { exit }
    on { print }
  ' "$file" | sed 's/\${CONFIRM_STEP_INDEX}/100/g')"
  [ -n "$sql" ] || return 1
  case "$sql" in *'${'*) return 1 ;; esac
  printf '%s\n' "$sql"
}

list_sql="$(route_sql "$stats/trajectories/route.ts" listQuery)" || fail "cannot read listQuery"
steps_sql="$(route_sql "$stats/trajectories/route.ts" stepsQuery)" || fail "cannot read stepsQuery"
top_sql="$(awk '
  /query: `/ { on = 1; next }
  on && /^[[:space:]]*`/ { exit }
  on { print }
' "$stats/reactions/top/route.ts")"
[ -n "$top_sql" ] || fail "cannot read the top query"

ch_up || fail "container did not start"
out="$(ch_migrate apply 2>&1)" || fail "apply failed: $out"

# brain_t1: steps 0-4 (0.5 each) plus two confirm rows at 100 (one with the old
# reward 1.0). brain_t2: one step. brain_c: a confirm with no answer steps.
ch_query "INSERT INTO analytics.ai_trajectories (trajectory_id, step_index, state, action, reward, metadata, sessionId)
  SELECT 'brain_t1', number, '{}', 'A', 0.5, '{}', '' FROM numbers(5)" || fail "seed t1"
ch_query "INSERT INTO analytics.ai_trajectories (trajectory_id, step_index, state, action, reward, metadata, sessionId) VALUES
  ('brain_t1', 100, '{}', 'VISITOR_REACTION_CONFIRMED', 1.0, '{}', ''),
  ('brain_t1', 100, '{}', 'VISITOR_REACTION_CONFIRMED', 0.0, '{}', ''),
  ('brain_t2', 0, '{}', 'A', 1.0, '{}', ''),
  ('brain_c', 100, '{}', 'VISITOR_REACTION_CONFIRMED', 0.0, '{}', '')" || fail "seed steps"

# brain_t1: 👍 added (+1), then removed (null). brain_t2: null, then 0.5.
ch_query "INSERT INTO analytics.visitor_reactions_log (at, trajectory_id, visitor_hash, emoji, action, meaning, tone, score) VALUES
  (now64(3) - INTERVAL 20 SECOND, 'brain_t1', '0123456789abcdef', '👍', 'add', '', '', 1),
  (now64(3) - INTERVAL 10 SECOND, 'brain_t1', '0123456789abcdef', '👍', 'remove', '', '', NULL),
  (now64(3) - INTERVAL 20 SECOND, 'brain_t2', '0123456789abcdef', '🤯', 'add', '', '', NULL),
  (now64(3) - INTERVAL 10 SECOND, 'brain_t2', '0123456789abcdef', '', 'confirm', 'It helped', 'positive', 0.5)" \
  || fail "seed reactions"

# id, timestamp, totalReward, length, agent, visitorScore
list="$(ch_query "$list_sql FORMAT TSV")" || fail "list query failed"
echo "$list"
row() { echo "$list" | awk -F '\t' -v id="$1" '$1 == id'; }
[ "$(row brain_t1 | cut -f4)" = 5 ] || fail "brain_t1 length is '$(row brain_t1 | cut -f4)', want 5"
[ "$(row brain_t1 | cut -f3)" = 2.5 ] || fail "brain_t1 R is '$(row brain_t1 | cut -f3)', want 2.5"
[ "$(row brain_t1 | cut -f6)" = '\N' ] || fail "brain_t1 visitorScore is '$(row brain_t1 | cut -f6)', want null after the removal"
[ "$(row brain_t2 | cut -f6)" = 0.5 ] || fail "brain_t2 visitorScore is '$(row brain_t2 | cut -f6)', want 0.5"
[ -z "$(row brain_c)" ] || fail "brain_c (a confirm step only) is listed"

steps="$(ch_query "$steps_sql FORMAT TSV")" || fail "steps query failed"
[ "$(echo "$steps" | awk -F '\t' '$1 == "brain_t1"' | wc -l)" = 5 ] || fail "brain_t1 steps: $steps"
echo "$steps" | awk -F '\t' '$2 == 100' | grep -q . && fail "the steps query returns a step 100"

# Top: 100 adds of 🎉 on one answer, 🤔 once on each of two answers.
ch_query "INSERT INTO analytics.visitor_reactions_log (trajectory_id, visitor_hash, emoji, action, meaning, tone, score)
  SELECT 'brain_x', '0123456789abcdef', '🎉', 'add', '', '', NULL FROM numbers(100)" || fail "seed churn"
ch_query "INSERT INTO analytics.visitor_reactions_log (trajectory_id, visitor_hash, emoji, action, meaning, tone, score) VALUES
  ('brain_y', '0123456789abcdef', '🤔', 'add', '', '', NULL),
  ('brain_z', 'fedcba9876543210', '🤔', 'add', '', '', NULL)" || fail "seed top"
top="$(ch_query "$top_sql FORMAT TSV")" || fail "top query failed"
echo "$top"
[ "$(echo "$top" | head -1)" = "$(printf '🤔\t2')" ] || fail "🤔 (two answers) does not lead the top list"
[ "$(echo "$top" | awk -F '\t' '$1 == "🎉" { print $2 }')" = 1 ] || fail "🎉 churned on one answer does not count once"

echo "reaction-queries ok"
