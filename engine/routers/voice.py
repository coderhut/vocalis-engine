import os
import uuid
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from engine.core.voice_engine import VoiceEngine

router = APIRouter()

# Single shared engine instance — models are loaded once and reused across requests
_engine = VoiceEngine(assets_dir="assets")

# In-memory job store: { job_id: { "status": str, "output": str | None, "error": str | None } }
# For Phase 1 (single-user desktop app) this is sufficient.
_jobs: dict[str, dict] = {}

TEMP_DIR = "temp"
os.makedirs(TEMP_DIR, exist_ok=True)


# ── POST /voice/convert ───────────────────────────────────────────────────────

@router.post("/convert", summary="RVC preset voice conversion (Mode A)")
async def convert_voice(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(..., description="Source WAV audio file to convert"),
    model_name: str = Form("female_bright", description="Voice model name (stem of .pth file)"),
    pitch_shift: int = Form(0, ge=-12, le=12, description="Semitones to shift pitch (-12 to +12)"),
    target_gender: str = Form("female", description="Target gender for EQ shaping: female | male"),
    enhance: bool = Form(True, description="Enable DSP pre/post enhancement"),
):
    """
    Submits an RVC voice conversion job.

    The job runs in the background on the GPU.
    Poll **GET /voice/jobs/{job_id}** to check status and retrieve the output path.
    """
    job_id = str(uuid.uuid4())
    input_path = os.path.join(TEMP_DIR, f"{job_id}_input.wav")
    output_path = os.path.join(TEMP_DIR, f"{job_id}_output.wav")

    from engine.core.audio_utils import normalize_audio

    # Save uploaded file to disk
    content = await audio.read()
    with open(input_path, "wb") as f:
        f.write(content)
        
    # Convert whatever format (M4A/MP3/AAC) into a clean 44.1kHz mono WAV
    try:
        normalize_audio(input_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Audio format error: {str(e)}")

    _jobs[job_id] = {"status": "processing", "output": None, "error": None}

    def _run():
        try:
            _engine.process_rvc_preset(
                input_path=input_path,
                output_path=output_path,
                model_name=model_name,
                pitch_shift=pitch_shift,
                target_gender=target_gender,
                enhance=enhance,
            )
            _jobs[job_id] = {"status": "done", "output": output_path, "error": None}
        except Exception as exc:
            _jobs[job_id] = {"status": "error", "output": None, "error": str(exc)}

    background_tasks.add_task(_run)
    return {"job_id": job_id, "status": "processing"}


# ── POST /voice/mimic ─────────────────────────────────────────────────────────

@router.post("/mimic", summary="Seed-VC zero-shot voice mimic (Mode B)")
async def mimic_voice(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(..., description="Source WAV audio to transform"),
    reference: UploadFile = File(..., description="Reference WAV clip (~5–10 s) of the target voice"),
    enhance: bool = Form(True, description="Enable DSP pre/post enhancement"),
):
    """
    Submits a zero-shot voice mimic job using Seed-VC.

    No model training is required — provide any short reference audio clip
    and the engine will clone that voice's tone and timbre onto the source audio.

    Poll **GET /voice/jobs/{job_id}** to check status.
    """
    job_id = str(uuid.uuid4())
    input_path = os.path.join(TEMP_DIR, f"{job_id}_input.wav")
    ref_path = os.path.join(TEMP_DIR, f"{job_id}_ref.wav")
    output_path = os.path.join(TEMP_DIR, f"{job_id}_output.wav")

    audio_content = await audio.read()
    ref_content = await reference.read()

    with open(input_path, "wb") as f:
        f.write(audio_content)
    with open(ref_path, "wb") as f:
        f.write(ref_content)
        
    from engine.core.audio_utils import normalize_audio
    try:
        normalize_audio(input_path)
        normalize_audio(ref_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Audio format error: {str(e)}")

    _jobs[job_id] = {"status": "processing", "output": None, "error": None}

    def _run():
        try:
            _engine.process_seed_vc_mimic(
                input_path=input_path,
                reference_path=ref_path,
                output_path=output_path,
                enhance=enhance,
            )
            _jobs[job_id] = {"status": "done", "output": output_path, "error": None}
        except Exception as exc:
            _jobs[job_id] = {"status": "error", "output": None, "error": str(exc)}

    background_tasks.add_task(_run)
    return {"job_id": job_id, "status": "processing"}


# ── GET /voice/jobs/{job_id} ──────────────────────────────────────────────────

@router.get("/jobs/{job_id}", summary="Poll job status")
def get_job_status(job_id: str):
    """
    Returns the current status of a processing job.

    Possible statuses:
      - **processing** : GPU is still working on it.
      - **done**       : Conversion complete. `output` contains the file path.
      - **error**      : Something went wrong. `error` contains the message.
    """
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return {"job_id": job_id, **job}


# ── GET /voice/download/{job_id} ─────────────────────────────────────────────

@router.get("/download/{job_id}", summary="Download processed audio file")
def download_output(job_id: str):
    """
    Streams the converted WAV file back to the client (Tauri frontend).
    Only available once the job status is **done**.
    """
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    if job["status"] != "done":
        raise HTTPException(status_code=409, detail=f"Job is not done yet (status: {job['status']}).")

    output_path: Optional[str] = job["output"]
    if not output_path or not os.path.exists(output_path):
        raise HTTPException(status_code=404, detail="Output file not found on disk.")

    return FileResponse(
        path=output_path,
        media_type="audio/wav",
        filename=f"vocalis_output_{job_id[:8]}.wav",
    )
