"""Run every project scenario in order and identify its failure in the PR check."""
from collections import deque
from os import environ
from pathlib import Path
import re
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parents[1]
PROJECT = {
    "creation": (
        "mapping_worker", "score_studio", "music_listen", "pulse_studio", "control_profiles", "vmd_sampling", "orbit_stage", "relay_stage", "pack_report", "director_paths", "motion_desk", "curve_commit", "travel_desk",
        "tempo_motion", "rehearsal", "dance_show", "director_gestures", "twist_gpu", "skin_ensemble", "three_stage", "three_glb", "dynamics_reference", "stage_worlds",
        "parade", "dynamics_cadence", "acting_desk", "spoken_desk", "v25_browser_test", "lumi", "mmd_outlines_browser", "mmd_materials_workshop", "ensemble", "performers", "studio_sculpt", "flat_cast", "album",
    ),
    "play": (
        "surface_book", "hdr_stage", "texture_quality", "house", "venue_lighting", "venue_orbit", "camera_stage", "session_report", "opening_frame", "note_tiles", "room_audio", "world_audio", "hud_layout", "take_report",
        "controls_live", "records_delivery", "calibration", "audio_buffer", "academy_workshop", "academy_path",
        "notes_contrast", "still_stage", "mobile_views",
    ),
    "storage": (
        "library_integrity", "bible_journey", "offline_install", "desktop_pwa",
        "desktop_package", "edition", "venue_desk", "stance_archive", "texture_paths", "keyboard_director", "recovery_actions", "file_stream",
        "archive_matrix", "author_models", "author_catalogue_browser", "schema_imports", "song_commit", "extension_order", "restore_interruption", "storage_recovery", "model_corpus",
        "gpu_recovery", "gpu_workshops", "preview_clock", "dynamics_preview", "history_lease",
    ),
}
SCENARIOS = tuple(script for group in PROJECT.values() for script in group)
if len(SCENARIOS) != len(set(SCENARIOS)):
    raise ValueError("A browser scenario belongs to two groups")

SUITES = {
    "project": SCENARIOS,
    **PROJECT,
    "scene": ("stage_instancing", "stage_lighting", "mmd_contours", "hud-live", "sfx_preview", "academy_feedback"),
    "live": ("keyboard_studio", "progression", "mmd_materials", "show_expression"),
    "concert": ("cloth_layers", "visemes", "career", "concert_feedback", "concert_post", "concert_mobile"),
    "studio": ("cloth_motion", "voice_cues", "career_xp", "crowd_feedback", "hud_custom", "stage_files", "mmd_append"),
    "matrix": ("scene_matrix", "hud_matrix", "studio_visual_matrix"),
}


def run(script):
    path = f"tests/{script}.py"
    start = time.monotonic()
    print(f"RUN {path}", flush=True)
    tail = deque(maxlen=32)
    command = [sys.executable, "-u", path]
    if environ.get("GITHUB_ACTIONS") == "true" and sys.platform == "linux":
        # A wedged browser must fail its own scenario before the job deadline,
        # so the next scenarios run and all logs can still be uploaded.
        command = ["timeout", "--kill-after=10s", "5m", *command]
    with subprocess.Popen(command, cwd=ROOT, text=True,
                          stderr=subprocess.STDOUT, stdout=subprocess.PIPE,
                          encoding="utf-8", errors="replace") as job:
        for line in job.stdout:
            print(line, end="", flush=True)
            tail.append(line.rstrip())
    passed = job.returncode == 0
    print(f"{'PASS' if passed else 'FAIL'} {path}  {time.monotonic()-start:.1f} s", flush=True)
    if not passed and environ.get("GITHUB_ACTIONS") == "true":
        location = f"file={path}"
        for line in tail:
            match = re.search(re.escape(path)+r'", line (\d+)', line)
            if match:
                location += ",line="+match[1]
                break
        # The runner interprets % escapes. Keep the title static, the detail single-line.
        message = next((line.strip() for line in reversed(tail) if "Error:" in line or line.strip().startswith('assert ')),
                       f"Sortie du scénario avec le code {job.returncode}")
        if job.returncode in (124, 137):
            message = "Délai de 5 min dépassé ou processus interrompu. Dernier jalon · " + (tail[-1] if tail else path)
        text = message[:400].replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
        print(f"::error {location},title={script}::{text}", flush=True)
    return passed


if __name__ == "__main__":
    suite = SUITES[sys.argv[1] if len(sys.argv)>1 else "project"]
    failed = [script for script in suite if not run(script)]
    print(f"Scénarios réussis {len(suite)-len(failed)}/{len(suite)}", flush=True)
    if failed:
        sys.exit("Échecs dans " + ", ".join(failed))
