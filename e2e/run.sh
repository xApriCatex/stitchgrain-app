#!/bin/bash
# Robot run of the real Stitchgrain on a simulated iPhone (App Pipeline/PLAYBOOK-qa.md).
#   e2e/run.sh <path to the built .app> [output folder]
# Needs: Xcode, Maestro on PATH, python3 with Pillow.
set -uo pipefail
RUN_STARTED="$(date '+%Y-%m-%d %H:%M:%S')"  # the app log is read from here, however long the run takes
APP="$1"
OUT="${2:-e2e-out}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BUNDLE=app.stitchgrain
# Nothing from an earlier run may be measured as if it were this one's.
rm -rf "$OUT"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
touch "$OUT/.started"
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DISABLE_UPDATE_CHECK=true
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export MAESTRO_DRIVER_STARTUP_TIMEOUT=240000

# The newest iOS the Mac has, on a large ordinary iPhone.
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
d = json.load(sys.stdin)["devices"]
best = None
for runtime, devs in d.items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    if not m:
        continue
    ver = (int(m.group(1)), int(m.group(2)))
    for x in devs:
        n = x["name"]
        if not n.startswith("iPhone"):
            continue
        rank = (ver, "Pro Max" in n, "Pro" in n, n)
        if best is None or rank > best[0]:
            best = (rank, x["udid"], n, runtime)
if not best:
    sys.exit("no iPhone simulator on this Mac")
print(best[1])
print(best[2], best[3], file=sys.stderr)
')
test -n "$UDID" || exit 1
echo "Simulator: $UDID"
xcrun simctl shutdown "$UDID" 2>/dev/null || true
# A second try after the simulator itself died starts from a wiped phone, so flow 01 again meets a first run.
if [ "${E2E_ERASE:-0}" = 1 ]; then xcrun simctl erase "$UDID" && echo "Simulator wiped for the second try"; fi
PREFS="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Library/Preferences/com.apple.Preferences"
for K in KeyboardAutocorrection KeyboardCheckSpelling KeyboardPrediction KeyboardShowPredictionBar KeyboardInlinePredictions; do
  defaults write "$PREFS" "$K" -bool NO
done
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b | tail -2
# Upgrade run (APP-CHECKLIST 43ez, 43gp; added by App Pipeline tools/add_upgrade_run.py): with E2E_OLD_APP set, the
# version live on the store runs the flows before E2E_SWITCH_BEFORE, then the app under test is installed over it with
# its data kept, as an App Store update does. The new build is opened once and left alone, then every row the old version
# saved, marks included, must be unchanged (check_kept_rows.py): the flow after that changes a thread and the name, so
# comparing any later would blame the update for the robot's own edits (run 50990561019). The rest runs on the carried-over data.
OLD_APP="${E2E_OLD_APP:-}"
SWITCH_BEFORE="${E2E_SWITCH_BEFORE:-03-threads}"
KEPT_IGNORE="${E2E_KEPT_IGNORE:-}"
UPDATED=0; KEPT_CHECKED=0  # never taken from the caller's environment
plistof() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Info.plist" 2>/dev/null; }
# Copies every SQLite database of the app (with its journal, then folded in) into $1; fails when there is none.
app_dbs() {
  local DATA F X
  DATA="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null)" || return 1
  rm -rf "$1"; mkdir -p "$1"
  while read -r F; do
    [ -n "$F" ] || continue
    cp "$F" "$1/" || return 1
    for X in -wal -shm; do [ -f "$F$X" ] && cp "$F$X" "$1/"; done
  done < <(find "$DATA" \( -name '*.db' -o -name '*.sqlite' \) -type f 2>/dev/null)
  for F in "$1"/*.db "$1"/*.sqlite; do [ -f "$F" ] && sqlite3 "$F" "pragma wal_checkpoint(TRUNCATE);" >/dev/null 2>&1; done
  find "$1" -maxdepth 1 -type f \( -name '*.db' -o -name '*.sqlite' \) | grep -q .
}
kept_rows() {
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  sleep 2
  app_dbs "$OUT/db-after-update" || { echo "FAILED: the new build's database could not be copied"; return 1; }
  python3 "$HERE/check_kept_rows.py" "$OUT/db-before-update" "$OUT/db-after-update" --ignore "$KEPT_IGNORE"
}
if [ -n "$OLD_APP" ]; then
  test -d "$OLD_APP" || { echo "ROBOT RUN FAILED: no old app at $OLD_APP"; exit 1; }
  OLD_V="$(plistof "$OLD_APP" CFBundleShortVersionString)"; NEW_V="$(plistof "$APP" CFBundleShortVersionString)"
  for A in "$OLD_APP" "$APP"; do
    [ "$(plistof "$A" CFBundleIdentifier)" = "$BUNDLE" ] || { echo "ROBOT RUN FAILED: $A is not $BUNDLE"; exit 1; }
  done
  [ -n "$OLD_V" ] && [ -n "$NEW_V" ] && [ "$OLD_V" != "$NEW_V" ] ||
    { echo "ROBOT RUN FAILED: old app version '$OLD_V' and new '$NEW_V' must both be set and differ"; exit 1; }
  # The workflow names the live build's commit: the old app must have been built from exactly that.
  if [ -n "${E2E_OLD_COMMIT:-}" ] && [ "$(head -1 "$(dirname "$OLD_APP")/BUILT-FROM.txt" 2>/dev/null)" != "commit $E2E_OLD_COMMIT" ]; then
    echo "ROBOT RUN FAILED: the old app was not built from the live commit $E2E_OLD_COMMIT"; exit 1
  fi
  echo "UPGRADE RUN: old app $OLD_V ($(head -1 "$(dirname "$OLD_APP")/BUILT-FROM.txt" 2>/dev/null)) runs the flows before $SWITCH_BEFORE, then $NEW_V is installed over it"
  python3 "$HERE/check_kept_rows.py" --selftest || { echo "ROBOT RUN FAILED: check_kept_rows.py misjudged its samples"; exit 1; }
fi
xcrun simctl install "$UDID" "${OLD_APP:-$APP}" || exit 1
if [ -n "$OLD_APP" ]; then
  [ "$(plistof "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" app)" CFBundleShortVersionString)" = "$OLD_V" ] ||
    { echo "ROBOT RUN FAILED: the old version is not the one installed"; exit 1; }
fi
NAME="$(basename "$APP" .app)"

container() { xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null; }
# The app's own database, read directly: the screen saying something is not proof that anything was stored.
db() { local DATA; DATA="$(container)" || return 1; find "$DATA" -name stitchgrain.db -type f 2>/dev/null | head -1; }
sql() { local FILE; FILE="$(db)"; [ -n "$FILE" ] && sqlite3 -readonly "$FILE" "$1" 2>&1 | tr '\n' ';'; }
# check_rows <what> <expected output> <sql>
check_rows() {
  local GOT=""
  for _ in $(seq 1 10); do
    GOT="$(sql "$3")"
    if [ "$GOT" = "$2" ]; then echo "Database: $1 (ok: $(echo "$GOT" | head -c 60))"; return 0; fi
    sleep 2
  done
  echo "FAILED: the app's database $1: got '$(echo "${GOT:-no database file}" | head -c 300)', needed '$(echo "$2" | head -c 300)'."
  return 1
}

CELLS_SQL="select id, json_extract(json,'$.cells') from item where kind = 'pattern'"
DONE_SQL="select id, json from item where kind = 'done'"
PATTERN_SQL="select id, json from item where kind = 'pattern'"
ASKED_SQL="select json from item where kind = 'setting' and id = 'rateAsked'"
CELLS="none yet"; DONE="none yet"; PATTERN="none yet"  # what the app stored after one flow, compared after the next

# Maestro's helper on the phone never answering at all (its log ends still polling "XCUITest driver status check",
# no step ever ran) is the Mac's fault too (run 46149869567). Only the log's last lines count: every passing run
# also polls a few times while the helper starts.
driver_never_started() {
  L="$(find "$OUT/$F" -name maestro.log 2>/dev/null | head -1)"
  [ -n "$L" ] && tail -3 "$L" | grep -q "XCUITest driver status check"
}

# How often the flow just run finished this step, by the robot's own log (the console names only the flow).
steps_done() {
  local L; L="$(find "$OUT/$F" -name maestro.log 2>/dev/null | head -1)"
  if [ -n "$L" ]; then grep -cF "onCommandFinished: $1 COMPLETED" "$L"; else echo 0; fi
}

# A crash report written since this run began: then a failure is the app's, whatever else died with it (43gd).
crashed() { sleep 5; [ -n "$(find "$HOME/Library/Logs/DiagnosticReports" -type f -newer "$OUT/.started" -iname "*$NAME*" 2>/dev/null)" ]; }
booted() { xcrun simctl list devices | grep "$UDID" | grep -q "(Booted)"; }
driver_died() { grep -rqs -e "DeviceUnreachableException" -e "Device became unreachable" -e "IOSDriverTimeoutException" -e "iOS driver not ready in time" "$OUT/$F" "$OUT/$F.console"; }
# The picture of the phone taken at the failure (stood) was read and shows more than a plain colour.
content() { python3 -c 'import sys; sys.path.insert(0, sys.argv[1]); import check_shots as c; sys.exit(0 if c.ink(sys.argv[2]) >= c.FLOOR else 1)' "$HERE" "$OUT/$F-at-failure.png" 2>/dev/null; }
yn() { if "$@" >/dev/null; then echo yes; else echo no; fi; }
# What the app and the phone were doing when a flow failed, kept before any retry (43gv). From Cratebox.
stood() {
  rm -f "$OUT/$F-at-failure.png"  # never an earlier try's picture: no picture proves nothing
  xcrun simctl io "$UDID" screenshot "$OUT/$F-at-failure.png" >/dev/null 2>&1 || true
  local PID; PID="$(pgrep -f "\.app/$NAME\$" | head -1)"
  if [ -n "$PID" ]; then
    echo "The app was running (pid $PID); where its threads stood: $F-where-the-app-stood.txt"
    sample "$PID" 3 -file "$OUT/$F-where-the-app-stood.txt" >/dev/null 2>&1 || true
    awk '/Call graph:/{on=1} on' "$OUT/$F-where-the-app-stood.txt" 2>/dev/null | head -45 || true
  else
    echo "The app was not running when the flow failed."
  fi
}
# The rule on running a failed flow again is judged on hand-made cases first, ones that must not be repeated included.
python3 "$HERE/retry_rule.py" --selftest || { echo "ROBOT RUN FAILED: retry_rule.py misjudged its samples"; exit 1; }

# So are the two checkers that read the backup file and the screenshots (43ad).
python3 "$HERE/check_backup.py" --selftest || { echo "ROBOT RUN FAILED: check_backup.py misjudged its samples"; exit 1; }
python3 "$HERE/check_shots.py" --selftest || { echo "ROBOT RUN FAILED: check_shots.py misjudged its samples"; exit 1; }

# The Mac closes the app between flows, never the robot's own close, which can take its driver down (43ge).
close_app() {
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do pgrep -f "\.app/$NAME\$" >/dev/null || return 0; sleep 0.5; done
  echo "FAILED: the app was still running 10 s after it was closed"; return 1
}

# One photo for the app to chart, newer than the phone's own samples, then a restart so Photos has settled.
xcrun simctl addmedia "$UDID" "$HERE/cat.jpg" || exit 1
xcrun simctl shutdown "$UDID" || true
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b | tail -1

# Apple's photo service can take most of a minute to hand a picked photo over, longer while the robot reads the screen (runs
# 50562734860, 50566020196, 50576541435). So nothing looks meanwhile. The sign is the folder the app saves its upright copy
# in, written to since this flow began: the copy itself is gone a second later, once the cut-out has read it (run
# 50578775911 missed it for that reason). Not written after 4 minutes of quiet is the app's failure; 01 then proves the page.
photo_arrived() {
  local DIR T0=$SECONDS
  DIR="$(container)/Library/Caches/ImageManipulator"
  while [ $((SECONDS - T0)) -lt "${PHOTO_WAIT:-240}" ]; do
    if [ -d "$DIR" ] && [ "$DIR" -nt "$OUT/.picking" ]; then echo "The photo arrived $((SECONDS - T0)) s after the robot let go"; return 0; fi
    sleep 1
  done
  echo "FAILED: the picked photo never reached the app in ${PHOTO_WAIT:-240} s with nothing reading the screen"; return 1
}

# One warm-up start of the robot, judged by nothing, so flow 01 meets a settled phone (43fq). It has its own time limit.
maestro --device "$UDID" test "$HERE/warmup.yaml" --debug-output="$OUT/warmup" --flatten-debug-output >"$OUT/warmup.txt" 2>&1 &
WARM=$!
for _ in $(seq 1 300); do kill -0 "$WARM" 2>/dev/null || break; sleep 1; done
if kill -0 "$WARM" 2>/dev/null; then kill "$WARM" 2>/dev/null; echo "Robot warm-up: gave up after 5 minutes"; else echo "Robot warm-up: done"; fi

# The flows, in order (APP-CHECKLIST 43ag): every one must exist and run, and a flow file not in this list fails.
FLOWS="00-pick-photo 01-make-pattern 02-mark 03-threads 04-settings 05-delete-cancel 06-delete"
FAILED=0
for X in "$HERE"/flows/*.yaml; do
  case " $FLOWS " in *" $(basename "$X" .yaml) "*) ;; *) echo "FAILED: flow $(basename "$X") is not in the list in run.sh"; FAILED=1 ;; esac
done
for F in $FLOWS; do
  # Upgrade run: the first flow on the new build has run; everything the old version saved must still be there.
  if [ "${UPDATED:-0}" = 1 ] && [ "${KEPT_CHECKED:-0}" = 0 ]; then
    kept_rows || { FAILED=1; break; }
    KEPT_CHECKED=1
  fi
  if [ -n "$OLD_APP" ] && [ "$F" = "$SWITCH_BEFORE" ]; then
    echo "==== update: $NEW_V installed over $OLD_V, data kept ===="
    xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
    sleep 2
    app_dbs "$OUT/db-before-update" || { echo "FAILED: the old version left no database"; FAILED=1; break; }
    xcrun simctl install "$UDID" "$APP" || { echo "FAILED: installing the new build over the old one"; FAILED=1; break; }
    NOW_V="$(plistof "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" app)" CFBundleShortVersionString)"
    [ "$NOW_V" = "$NEW_V" ] || { echo "FAILED: the installed version is '$NOW_V', not the new $NEW_V"; FAILED=1; break; }
    echo "Installed now: $NOW_V"
    UPDATED=1
    xcrun simctl launch "$UDID" "$BUNDLE" >/dev/null || { echo "FAILED: the new build did not open"; FAILED=1; break; }
    sleep 40
    pgrep -f "\.app/$NAME\$" >/dev/null || { echo "FAILED: the new build closed by itself on the old data"; FAILED=1; break; }
    xcrun simctl io "$UDID" screenshot "$OUT/first-open-after-update.png" >/dev/null 2>&1 || true
    kept_rows || { FAILED=1; break; }
    KEPT_CHECKED=1
  fi
  FLOW="$HERE/flows/$F.yaml"
  echo "==== $F ===="
  # Which app this flow meets: "no" is the version on the store, whose first pages are not the new ones (00 and 01 say where).
  NEW_BUILD=yes; if [ -n "$OLD_APP" ] && [ "$UPDATED" = 0 ]; then NEW_BUILD=no; fi
  if [ ! -f "$FLOW" ]; then echo "FAILED: flow $F.yaml is missing"; FAILED=1; continue; fi
  [ "$F" != 00-pick-photo ] || touch "$OUT/.picking"
  VERDICT=fail
  for TRY in 1 2; do
    # 01 goes on in the app 00 left open with the photo in it.
    case "$F" in 01-*) ;; *) close_app || { FAILED=1; CODE=1; break; } ;; esac
    maestro --device "$UDID" test "$FLOW" -e NEW_BUILD=$NEW_BUILD \
      --test-output-dir="$OUT/$F" --debug-output="$OUT/$F/debug" --flatten-debug-output \
      --format=JUNIT --output="$OUT/$F.xml" 2>&1 | tee "$OUT/$F.console"
    CODE=${PIPESTATUS[0]}  # the console is kept: a driver that never starts leaves its words only there
    [ $CODE -ne 0 ] || break
    stood
    # Whose fault: retry_rule.py says "again" (this flow once more), "rerun" (the whole run, from a wiped phone) or "fail".
    VERDICT="$(python3 "$HERE/retry_rule.py" try=$TRY earlier_failure=$FAILED crashed=$(yn crashed) booted=$(yn booted) \
      driver_died=$(yn driver_died) never_started=$(yn driver_never_started) \
      blank=$(yn python3 "$HERE/blank_view.py" "$OUT/$F") content=$(yn content) untouched=$(yn python3 "$HERE/nothing_done.py" "$OUT/$F"))"
    echo "Verdict on $F: $VERDICT"
    if [ "$VERDICT" = again ]; then
      echo "ROBOT DRIVER DIED before $F had done anything (the phone is still up): running $F once more; first try kept in $F-driver-died"
      mv "$OUT/$F-at-failure.png" "$OUT/$F-driver-died-at-failure.png" 2>/dev/null
      mv "$OUT/$F" "$OUT/$F-driver-died"; mv "$OUT/$F.xml" "$OUT/$F-driver-died.xml" 2>/dev/null
      continue
    fi
    break
  done
  if [ $CODE -ne 0 ]; then
    FAILED=1
    echo "FAILED: $F (exit $CODE)."
    # The simulated phone or the robot's driver dying mid-flow is the Mac's fault, not the app's (APP-CHECKLIST 43fl):
    # exit 75 so the workflow may start once more from a wiped phone. Every other failure stays a failure.
    if [ "${VERDICT:-fail}" = rerun ]; then
      echo "SIMULATOR DIED during $F: the phone or the robot's driver on it stopped answering, so this run proves nothing either way."
      exit 75
    fi
    python3 "$HERE/failure_report.py" "$OUT/$F" "$UDID" || true
    # Every later flow needs the photo from 00 and the pattern from 01.
    case "$F" in 00-*|01-*) break ;; esac
    continue
  fi
  # What the app really stored after each flow: the screen saying it is not proof that it was saved.
  case "$F" in
    00-*)
      photo_arrived || { FAILED=1; stood; break; } ;;
    01-*)
      check_rows "holds one whole pattern with no marks" "1|1|1|1;" "select count(*), json_extract(json,'$.w') = 120, length(json_extract(json,'$.cells')) = json_extract(json,'$.w') * json_extract(json,'$.h'), json_array_length(json,'$.threads') between 5 and 20 from item where kind = 'pattern'" || { FAILED=1; break; }
      check_rows "has an empty progress row of the right length" "1|1;" "select length(replace(trim(d.json,'\"'),'0','')) = 0, length(trim(d.json,'\"')) = (length(json_extract(p.json,'$.cells')) + 3) / 4 from item d join item p on p.id = d.id and p.kind = 'pattern' where d.kind = 'done'" || { FAILED=1; break; }
      # A tap meant for Keep that landed on the keyboard would have left a letter in it.
      check_rows "has the name as it was typed" "My pattern;" "select json_extract(json,'$.name') from item where kind = 'pattern'" || { FAILED=1; break; }
      # The steps only the new version has must have run: a branch skipped by mistake proves nothing. They make the chart twice.
      if [ "$NEW_BUILD" = yes ] && { [ "$(steps_done 'Tap on "Make the chart"')" -lt 2 ] || [ "$(steps_done 'Tap on "Name of the pattern"')" -lt 1 ]; }; then
        echo "FAILED: the steps for the new version in $F did not run"; FAILED=1; break
      fi
      # Before 1.1.0 nothing was noted about asking.
      [ "$NEW_BUILD" = no ] || check_rows "noted exactly one ask for a rating, after the kept pattern" "1;" "$ASKED_SQL" || { FAILED=1; break; }
      CELLS="$(sql "$CELLS_SQL")" ;;
    02-*)
      check_rows "holds the stitches marked by finger" "1;" "select length(replace(trim(json,'\"'),'0','')) > 2 from item where kind = 'done'" || FAILED=1
      check_rows "still holds the same chart" "$CELLS" "$CELLS_SQL" || FAILED=1
      [ "$NEW_BUILD" = no ] || check_rows "asked for no second rating after a few marks" "1;" "$ASKED_SQL" || FAILED=1
      DONE="$(sql "$DONE_SQL")" ;;
    03-*)
      # Updated from 1.0.1: a pattern with a few stitches marked used up no question there, and opening the app asks none.
      [ -z "$OLD_APP" ] || check_rows "shows no rating asked for on opening after the update" "0;" "$ASKED_SQL" || FAILED=1
      check_rows "has the swapped thread, and the marks untouched" "1|1;" "select (select json like '%\"3843\"%' from item where kind = 'pattern'), (select length(replace(trim(json,'\"'),'0','')) > 2 from item where kind = 'done')" || FAILED=1
      check_rows "keeps every mark where it was" "$DONE" "$DONE_SQL" || FAILED=1
      check_rows "keeps every stitch where it was" "$CELLS" "$CELLS_SQL" || FAILED=1
      check_rows "has the new name" "My pattern two;" "select json_extract(json,'$.name') from item where kind = 'pattern'" || FAILED=1
      PATTERN="$(sql "$PATTERN_SQL")" ;;
    04-*)
      check_rows "unchanged after looking round" "1|1;" "select (select count(*) from item where kind = 'pattern'), (select count(*) from item where kind = 'done')" || FAILED=1
      check_rows "has the same pattern to the letter" "$PATTERN" "$PATTERN_SQL" || FAILED=1
      check_rows "has the same marks" "$DONE" "$DONE_SQL" || FAILED=1
      python3 "$HERE/check_backup.py" "$(container)/Library/Caches/shares" "$(db)" || FAILED=1 ;;
    05-*)
      check_rows "has the same pattern to the letter after Cancel" "$PATTERN" "$PATTERN_SQL" || FAILED=1
      check_rows "has the same marks after Cancel" "$DONE" "$DONE_SQL" || FAILED=1 ;;
    06-*)
      check_rows "holds no pattern, marks or set-aside copy after Delete" "0;" "select count(*) from item where kind != 'setting'" || FAILED=1 ;;
  esac
done

# Upgrade run: the switch flow was the last one, or the check never ran.
if [ -n "$OLD_APP" ] && [ "${FAILED:-0}" = 0 ]; then
  if [ "${UPDATED:-0}" = 1 ] && [ "${KEPT_CHECKED:-0}" = 0 ]; then kept_rows && KEPT_CHECKED=1 || FAILED=1; fi
  [ "${KEPT_CHECKED:-0}" = 1 ] || { echo "FAILED: the upgrade step never ran or was never checked"; FAILED=1; }
fi
if ! xcrun simctl spawn "$UDID" log show --start "$RUN_STARTED" --style compact \
  --predicate "processImagePath CONTAINS \"$NAME\"" > "$OUT/app.log" 2> "$OUT/app-log-errors.txt"; then
  echo "FAILED: collecting the app's log failed: $(head -c 300 "$OUT/app-log-errors.txt")"; FAILED=1
fi
grep -n -i -E "fatal|exception|crash|sqlite" "$OUT/app.log" | tail -40 || true
sleep 5
CRASHES="$(find "$HOME/Library/Logs/DiagnosticReports" -type f -newer "$OUT/.started" -iname "*$NAME*" 2>/dev/null)"
if [ -n "$CRASHES" ]; then
  echo "The app CRASHED during the run:"; echo "$CRASHES"
  FAILED=1
  echo "$CRASHES" | while read -r C; do cp "$C" "$OUT"/ 2>/dev/null || true; done
fi

echo "==== screenshots ===="
python3 "$HERE/check_shots.py" "$OUT" || FAILED=1
xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
if [ $FAILED -ne 0 ]; then echo "ROBOT RUN FAILED"; exit 1; fi
echo "ROBOT RUN PASSED"
