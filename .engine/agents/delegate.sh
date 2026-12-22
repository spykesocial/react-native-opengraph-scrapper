#!/bin/bash
# Run ONE worker agent on a focused task file and print its report.
# Usage: bash .engine/agents/delegate.sh <task-file> [model]
set -u

TASK_FILE="${1:-}"
MODEL="${2:-${ENGINE_WORKER_MODEL:-}}"
OPENCODE="${ENGINE_OPENCODE_BIN:-opencode}"

if [[ -z "$TASK_FILE" ]]; then
  echo "usage: delegate.sh <task-file> [model]" >&2
  exit 2
fi
if [[ ! -f "$TASK_FILE" ]]; then
  echo "delegate: task file not found: $TASK_FILE" >&2
  exit 2
fi
if [[ "${ENGINE_AGENT_DEPTH:-0}" -ge 1 ]]; then
  echo "delegate: depth limit reached — workers cannot delegate. Do the work yourself." >&2
  exit 3
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="$ROOT/.engine/agents/out"
mkdir -p "$OUT_DIR"
STAMP="$(date +%s)-$$"
OUT="$OUT_DIR/worker-$STAMP.log"
ERR="$OUT_DIR/worker-$STAMP.err"
REPORT="$OUT_DIR/worker-$STAMP.md"
MSG="$(mktemp)"

# Compose the worker message: shared worker rules (with report path) + the task.
awk -v report="$REPORT" -v taskfile="$TASK_FILE" '
  {
    if ($0 == "__TASK__") {
      print "## Your task"
      print ""
      while ((getline line < taskfile) > 0) print line
      close(taskfile)
    } else {
      gsub(/__REPORT_PATH__/, report)
      print
    }
  }
' "$ROOT/.engine/agents/worker-prompt.md" > "$MSG"

echo "[delegate] model=${MODEL:-default} task=$TASK_FILE"
echo "[delegate] log -> $OUT (raw events) / $ERR (cli logs)"

# The raw `--format json` event stream is the worker's machine log: the engine
# parses it to attribute this worker's model tokens to the exact feature that
# delegated it (specs/055-ai-token-usage). CLI diagnostics go to `$ERR`, and
# the human artefact remains the worker's report (`$REPORT`).
#
# `--dir` was dropped from later OpenCode builds (they run in the working
# directory), and an unknown flag makes the CLI exit before it ever starts a
# session. So only pass it when the CLI advertises it, and always run from
# $ROOT as well.
ARGS=(run --auto --print-logs --format json)
if "$OPENCODE" run --help 2>&1 | grep -q -- '--dir'; then
  ARGS=(run --dir "$ROOT" --auto --print-logs --format json)
fi
if [[ -n "$MODEL" ]]; then
  ARGS+=(--model "$MODEL")
fi

export ENGINE_AGENT_DEPTH=$((${ENGINE_AGENT_DEPTH:-0} + 1))

cd "$ROOT" || exit 4

if command -v timeout >/dev/null 2>&1; then
  timeout "${ENGINE_WORKER_TIMEOUT:-1200}" "$OPENCODE" "${ARGS[@]}" < "$MSG" > "$OUT" 2> "$ERR"
else
  "$OPENCODE" "${ARGS[@]}" < "$MSG" > "$OUT" 2> "$ERR"
fi
CODE=$?
rm -f "$MSG"

echo "[delegate] worker exited with code $CODE"
echo "===== worker report ====="
if [[ -s "$REPORT" ]]; then
  cat "$REPORT"
else
  echo "(no report file written — tail of the run:)"
  tail -n 40 "$ERR" 2>/dev/null
  tail -n 20 "$OUT"
fi
echo "========================="
exit $CODE
