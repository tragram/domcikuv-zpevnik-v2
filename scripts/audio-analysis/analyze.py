# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = [
#   "beat-this",
#   "torch>=2.0",
#   "einops",
#   "rotary-embedding-torch",
#   "soxr",
#   "tqdm",
#   "librosa>=0.10",
#   "numpy",
#   "yt-dlp[default]",
#   "imageio-ffmpeg",
# ]
# ///
"""
Step 2: estimate tempo, beats per bar and key from each song's YouTube audio.

Reads songs.json (from `pnpm run audio:export`), appends one JSON line per
video to results.jsonl, and skips videos already there, so an interrupted run
resumes where it stopped. Pass --retry-errors to try failed videos again.

    pnpm run audio:analyze -- [--limit N] [--retry-errors] [--keep-audio] [--cpu]
                              [--cookies-from-browser BROWSER | --cookies FILE]
    (same as: uv run scripts/audio-analysis/analyze.py ...)

- Tempo and meter: beat_this (CPJKU) beat and downbeat tracking.
  BPM = 60 / median beat interval; beats per bar = most common number of
  beats between consecutive downbeats.
- Key: Krumhansl-Kessler profiles correlated with the mean CQT chroma.

Audio is downloaded with yt-dlp into audio-cache/ and deleted after analysis
unless --keep-audio is given. ffmpeg comes from the imageio-ffmpeg package.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SONGS_PATH = HERE / "songs.json"
RESULTS_PATH = HERE / "results.jsonl"
CACHE_DIR = HERE / "audio-cache"
REVIEW_PATH = HERE.parent / "youtube-backfill" / "youtube-links.json"

SAMPLE_RATE = 22050
MAX_DURATION_S = 15 * 60  # skip long videos (live sets, compilations)
DOWNLOAD_DELAY_S = 1.0  # be polite to YouTube between downloads

# Krumhansl-Kessler key profiles, index 0 = tonic.
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def load_done(retry_errors: bool, redo_quantized: bool) -> set[str]:
    """Video ids that already have a result line. --retry-errors leaves out failed
    ones; --redo-quantized leaves out results from before beat times were saved
    (their BPM is rounded to beat_this's frame grid)."""
    done: dict[str, bool] = {}
    if RESULTS_PATH.exists():
        for line in RESULTS_PATH.read_text(encoding="utf-8").splitlines():
            if line.strip():
                result = json.loads(line)
                failed = "error" in result
                keep = not (failed and retry_errors) and not (not failed and redo_quantized and "beats" not in result)
                done[result["youtubeId"]] = keep
    return {vid for vid, keep in done.items() if keep}


def reviewed_videos() -> set[str]:
    """Video ids whose tempo is settled: saved in the review on /dev or already
    in the database (as of the last yt:fetch)."""
    if not REVIEW_PATH.exists():
        sys.exit(f"--skip-reviewed needs {REVIEW_PATH.name}; run `pnpm run yt:fetch` first.")
    items = json.loads(REVIEW_PATH.read_text(encoding="utf-8"))["items"]
    reviewed: set[str] = set()
    for item in items:
        if item.get("tempoSaved") or item.get("dbTempo"):
            reviewed.update(v for v in (item.get("youtubeId"), item.get("dbYoutubeId")) if v)
    return reviewed


def review_videos() -> list[dict]:
    """Videos picked in the review on /dev, also those not pushed to the
    database yet (songs.json only has what the database had at export)."""
    if not REVIEW_PATH.exists():
        return []
    songs = []
    for item in json.loads(REVIEW_PATH.read_text(encoding="utf-8"))["items"]:
        vid = item.get("youtubeId") if item.get("youtubeSaved") else item.get("dbYoutubeId")
        if vid:
            songs.append({"songId": item["songId"], "title": item["title"], "artist": item["artist"], "youtubeId": vid})
    return songs


class BotCheck(Exception):
    """YouTube wants a signed-in session; every further download would fail too."""


def download(youtube_id: str, cookie_options: dict) -> Path:
    from yt_dlp import YoutubeDL
    from yt_dlp.utils import DownloadError, match_filter_func

    CACHE_DIR.mkdir(exist_ok=True)
    options = {
        **cookie_options,
        # YouTube's format URLs need a JS challenge solved; without a runtime
        # only thumbnails come back. Node is already here for pnpm; yt-dlp
        # leaves it off unless asked.
        "js_runtimes": {"deno": {}, "node": {}},
        # Some googlevideo.com servers are unreachable from some networks
        # (every retry times out), so fail fast; --retry-errors tries again later.
        "retries": 2,
        "fragment_retries": 2,
        "socket_timeout": 10,
        "format": "bestaudio/best",
        "outtmpl": str(CACHE_DIR / f"{youtube_id}.%(ext)s"),
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "match_filter": match_filter_func(f"duration < {MAX_DURATION_S}"),
    }
    with YoutubeDL(options) as ydl:
        try:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={youtube_id}", download=True)
        except DownloadError as error:
            if "confirm you" in str(error) and "not a bot" in str(error):
                raise BotCheck(str(error)) from error
            raise
        if info is None:
            raise RuntimeError("video unavailable")
        path = Path(ydl.prepare_filename(info))
    if not path.exists():
        raise RuntimeError(f"skipped: longer than {MAX_DURATION_S // 60} min, or not downloadable")
    return path


def decode(path: Path) -> np.ndarray:
    """Mono float32 samples at SAMPLE_RATE, decoded with the bundled ffmpeg."""
    import imageio_ffmpeg

    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(path),
        "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "f32le", "-",
    ]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def tempo_and_meter(beats: np.ndarray, downbeats: np.ndarray) -> dict:
    result: dict = {}
    if len(beats) >= 8:
        intervals = np.diff(beats)
        median = float(np.median(intervals))
        steady = np.abs(intervals - median) <= 0.08 * median
        # Beat times come on beat_this's 50 fps frame grid, so the median
        # interval alone is quantized to 0.02 s (130.4, 136.4, 142.9... BPM).
        # The mean of the steady intervals averages that rounding away.
        result["bpm"] = round(60.0 / float(np.mean(intervals[steady])), 1)
        result["bpmConfidence"] = round(float(np.mean(steady)), 3)
    if len(downbeats) >= 4:
        counts = [
            int(np.sum((beats >= start - 1e-3) & (beats < end - 1e-3)))
            for start, end in zip(downbeats[:-1], downbeats[1:])
        ]
        counts = [c for c in counts if c > 0]
        if counts:
            values, frequency = np.unique(counts, return_counts=True)
            best = int(np.argmax(frequency))
            result["beatsPerBar"] = int(values[best])
            result["meterConfidence"] = round(float(frequency[best] / len(counts)), 3)
    return result


def key_of(signal: np.ndarray) -> dict:
    import librosa

    chroma = librosa.feature.chroma_cqt(y=signal, sr=SAMPLE_RATE, hop_length=4096)
    profile = chroma.mean(axis=1)
    if not np.any(profile):
        return {}
    best = (-2.0, 0, "major")
    for tonic in range(12):
        for mode, template in (("major", MAJOR_PROFILE), ("minor", MINOR_PROFILE)):
            r = float(np.corrcoef(profile, np.roll(template, tonic))[0, 1])
            if r > best[0]:
                best = (r, tonic, mode)
    r, tonic, mode = best
    # librosa's chroma starts at C, so the tonic index is a pitch class with C = 0.
    return {"keyPitchClass": tonic, "keyMode": mode, "keyConfidence": round(r, 3)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--limit", type=int, help="analyze at most N videos this run")
    parser.add_argument("--retry-errors", action="store_true", help="re-analyze videos that failed before")
    parser.add_argument(
        "--redo-quantized",
        action="store_true",
        help="re-analyze results from older versions of this script (no saved beat times, BPM rounded)",
    )
    parser.add_argument(
        "--skip-reviewed",
        action="store_true",
        help="skip videos whose tempo is already saved in the review on /dev or set in the database",
    )
    parser.add_argument("--keep-audio", action="store_true", help="keep downloaded audio in audio-cache/")
    parser.add_argument("--cpu", action="store_true", help="don't use a GPU even if one is available")
    parser.add_argument(
        "--cookies-from-browser",
        metavar="BROWSER",
        help="send YouTube cookies from this browser (firefox, edge, chrome, ...) to get past the bot check",
    )
    parser.add_argument("--cookies", metavar="FILE", help="send YouTube cookies from a Netscape cookies.txt file")
    # `pnpm run audio:analyze -- --limit 3` passes the "--" through; drop it.
    args = parser.parse_args([a for a in sys.argv[1:] if a != "--"])
    # Czech titles must not crash printing when output is piped on Windows.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    if not SONGS_PATH.exists():
        sys.exit("No songs.json found. Run `pnpm run audio:export` first.")
    songs = json.loads(SONGS_PATH.read_text(encoding="utf-8"))["songs"]
    exported = {song["youtubeId"] for song in songs}
    extra = [song for song in review_videos() if song["youtubeId"] not in exported]
    if extra:
        print(f"{len(extra)} more videos from the review file (not in songs.json).")
    songs = songs + extra

    cookie_options: dict = {}
    if args.cookies_from_browser:
        cookie_options["cookiesfrombrowser"] = (args.cookies_from_browser,)
    if args.cookies:
        cookie_options["cookiefile"] = args.cookies

    done = load_done(args.retry_errors, args.redo_quantized)
    todo: list[dict] = []
    seen: set[str] = set()
    for song in songs:
        vid = song["youtubeId"]
        if vid not in done and vid not in seen:
            seen.add(vid)
            todo.append(song)
    if args.skip_reviewed:
        reviewed = reviewed_videos()
        skipped = sum(1 for song in todo if song["youtubeId"] in reviewed)
        todo = [song for song in todo if song["youtubeId"] not in reviewed]
        print(f"Skipping {skipped} videos with a reviewed tempo.")
    if args.limit is not None:
        todo = todo[: args.limit]
    print(f"{len(songs)} songs, {len(done)} videos already analyzed, {len(todo)} to do.")
    if not todo:
        return

    import torch
    from beat_this.inference import Audio2Beats

    device = "cuda" if torch.cuda.is_available() and not args.cpu else "cpu"
    print(f"Loading beat_this on {device}...")
    tracker = Audio2Beats(checkpoint_path="final0", device=device, dbn=False)

    failures = 0
    with RESULTS_PATH.open("a", encoding="utf-8") as out:
        for index, song in enumerate(todo, 1):
            vid = song["youtubeId"]
            label = f"[{index}/{len(todo)}] {song['artist']} - {song['title']}"
            result: dict = {"youtubeId": vid}
            audio_path: Path | None = None
            started = time.monotonic()
            try:
                audio_path = download(vid, cookie_options)
                signal = decode(audio_path)
                if len(signal) < SAMPLE_RATE * 20:
                    raise RuntimeError("audio shorter than 20 s")
                beats, downbeats = tracker(signal, SAMPLE_RATE)
                result.update(tempo_and_meter(np.asarray(beats), np.asarray(downbeats)))
                # Raw beat times, so tempo/meter can be recomputed without re-downloading.
                result["beats"] = [round(float(b), 2) for b in beats]
                result["downbeats"] = [round(float(b), 2) for b in downbeats]
                result.update(key_of(signal))
                summary = (
                    f"{result.get('bpm', '?')} BPM, {result.get('beatsPerBar', '?')}/bar, "
                    f"key {result.get('keyPitchClass', '?')} {result.get('keyMode', '')}"
                )
            except KeyboardInterrupt:
                print("\nInterrupted; finished videos are saved. Re-run to continue.")
                break
            except BotCheck:
                # Not recorded as a failure: the video is fine, the session isn't.
                print(
                    f"{label}: YouTube asks to sign in to prove this isn't a bot.\n"
                    "Stopping. Re-run with cookies from a browser signed in to YouTube, e.g.\n"
                    "  pnpm run audio:analyze -- --cookies-from-browser firefox"
                )
                break
            except Exception as error:  # one bad video must not stop the run
                failures += 1
                message = " ".join(str(error).split()) or type(error).__name__
                if "timed out" in message:
                    host = message.split("host='", 1)[1].split("'", 1)[0] if "host='" in message else "the video server"
                    message = f"download timed out: {host} unreachable (retry later with --retry-errors)"
                result["error"] = message[:200]
                summary = f"ERROR {result['error']}"
            finally:
                if audio_path and audio_path.exists() and not args.keep_audio:
                    audio_path.unlink()
            out.write(json.dumps(result) + "\n")
            out.flush()
            print(f"{label}: {summary} ({time.monotonic() - started:.0f} s)")
            time.sleep(DOWNLOAD_DELAY_S)

    print(f"\nDone ({failures} failed). Next: `pnpm run audio:report`.")


if __name__ == "__main__":
    main()
