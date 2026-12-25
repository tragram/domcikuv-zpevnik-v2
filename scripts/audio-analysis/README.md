# Audio analysis: tempo, time signature, key

Estimates tempo, time signature and key from each song's linked YouTube video
and fills in the missing ones after you review them. Nothing is written to the
DB until step 4 with `--apply`.

| Step | Command | Reads | Writes |
|---|---|---|---|
| 1. Export | `pnpm run audio:export` | remote DB | `songs.json` |
| 2. Analyze | `pnpm run audio:analyze` | `songs.json`, YouTube | `results.jsonl` |
| 3. Report | `pnpm run audio:report` | `songs.json`, `results.jsonl` | `suggestions.csv` |
| 4. Apply | `pnpm run audio:apply [-- --apply]` | `suggestions.csv` | remote DB |

All working files are git-ignored. Env for steps 1 and 4 comes from
`.dev.vars`, as for `yt:fetch` / `yt:push` (D1 read for export, write for apply).

## Before the first run

- Apply migration `0018_time_signature` to the remote DB (`pnpm run db:migrate:remote`).
- Install [uv](https://docs.astral.sh/uv/) (`winget install astral-sh.uv`). It
  installs Python and the analyzer's dependencies (PyTorch, beat_this, librosa,
  yt-dlp, a bundled ffmpeg) on first use; the first run downloads ~1 GB.
- If yt-dlp fails on YouTube with a "JavaScript runtime" message, install Deno
  (`winget install DenoLand.Deno`).
- If YouTube answers "Sign in to confirm you're not a bot", the run stops at
  once. Re-run with cookies from a browser signed in to YouTube:
  `pnpm run audio:analyze -- --cookies-from-browser firefox`. Firefox works
  while it's open; Chrome and Edge encrypt their cookies so yt-dlp often can't
  read them, and then a `cookies.txt` export with `--cookies FILE` is the way.
  Downloads go through that account, so a spare account is the safer choice.
- PyTorch from PyPI is CPU-only on Windows. That's fine: downloads take longer
  than the analysis. For the GPU, see "CUDA" below.

## 2. Analyze

```bash
pnpm run audio:analyze -- --limit 5   # try a few first
pnpm run audio:analyze                # everything that's left
```

Each video gets one line in `results.jsonl`, so the run can be stopped (Ctrl+C)
and resumed at any time. Failed videos are kept with their error; retry them
with `--retry-errors`. Audio is deleted after analysis (`--keep-audio` keeps it
in `audio-cache/`). Videos longer than 15 minutes are skipped.

Results from early versions of the script have no saved beat times and a BPM
rounded to beat_this's 20 ms grid; `--redo-quantized` analyzes those again.
Add `--skip-reviewed` to leave out videos whose tempo is already saved in
the review on `/dev` or set in the database.

- **Tempo and meter:** [beat_this](https://github.com/CPJKU/beat_this) beat and
  downbeat tracking. BPM is 60 / median beat interval. Beats per bar is the most
  common number of beats between downbeats.
- **Key:** Krumhansl-Kessler key profiles matched against the recording's chroma.

## 3. Review `suggestions.csv`

One row per song. For each field there is the current DB value (`db_*`), the
suggestion, a confidence from 0 to 1, and an `apply_*` column. Put `y` in an
apply column to write that value, and clear it to skip. You can also edit the
suggested value before applying it.

`apply_*` comes pre-filled only where the DB field is **empty** and the
reading is confident:

| Field | Pre-ticked when | Watch out for |
|---|---|---|
| tempo | confidence ≥ 0.6 | Half or double tempo (a slow ballad tracked at 140). |
| time | confidence ≥ 0.8, never 2/4 | The tracker counts 6/8 and 12/8 in dotted quarters, so they come out as 2/4 or 4/4. Rows with 2 or 4 beats per bar have a note saying so. |
| key | `key_check` is `matches` | See below. |

**Keys.** The key labels the *chart*, which may differ from the recording.
`audio_key` is what the recording sounds like. `key_check` compares it with
the chart's key (the DB key, or the first chord if no key is set) raised by
the capo:

- `matches`: the chart plus capo sounds like the recording.
- `relative major/minor`: common detector confusion; usually fine.
- `recording +N st`: the recording is N semitones away. Either the chart is
  in a different key, or the capo is wrong.

`key` is the suggested chart key (`audio_key` lowered by the capo). Keys are
only ever filled in, never replaced. Changing an existing key would need the
chords transposed; use the `yt:push` workflow for that.

**Editing in Excel:** Excel turns `3/4` into a date and may save with `;`.
Semicolons are fine. A mangled time signature is rejected by `audio:apply`
rather than written. VS Code or LibreOffice avoids that problem.

`pnpm run audio:report` can be re-run any time (e.g. after more analysis),
but it **overwrites** `suggestions.csv`, including your ticks.

## 4. Apply

```bash
pnpm run audio:apply             # dry run: lists every change
pnpm run audio:apply -- --apply  # writes to the REMOTE DB
```

All ticked values are validated before anything is written. A field is only
written if the song's current version and that field are unchanged since the
export. Each change is a normal new revision, so it shows up in the song's
history and can be restored from there.

## CUDA

To run beat_this on an NVIDIA GPU, install the CUDA build of PyTorch into the
script's environment instead of the CPU one, e.g.:

```bash
uv run --with torch --index https://download.pytorch.org/whl/cu124 --index-strategy unsafe-best-match scripts/audio-analysis/analyze.py
```
