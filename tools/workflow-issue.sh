#!/usr/bin/env bash
# Keep one open issue per scheduled-workflow failure, so a failed run that has
# no pull request to fail still reaches the maintainers.
#
#   workflow-issue.sh open  "<title>" <body-file>  open the issue, or comment on it
#   workflow-issue.sh close "<title>"               close it once the run passes
#
# Requires GH_TOKEN, GH_REPO, and RUN_URL (the run that reports).
set -euo pipefail

action=$1
title=$2
number="$(gh issue list --state open --search "in:title \"$title\"" --json number,title \
  --jq "map(select(.title == \"$title\")) | first | .number // empty")"

case "$action" in
  open)
    body="$(cat "$3")"$'\n\n'"Run: $RUN_URL"
    if [ -n "$number" ]; then
      gh issue comment "$number" --body "$body"
    else
      gh issue create --title "$title" --body "$body"
    fi
    ;;
  close)
    if [ -n "$number" ]; then
      gh issue close "$number" --comment "Resolved: $RUN_URL passed."
    fi
    ;;
  *)
    echo "usage: $0 open|close <title> [body-file]" >&2
    exit 2
    ;;
esac
