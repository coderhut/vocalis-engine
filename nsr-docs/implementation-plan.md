# Vocalis Engine — Implementation Plan

## Project Summary

Vocalis Engine is a **local-first, GPU-accelerated desktop application** for high-quality AI voice
processing. It runs entirely on the user's machine (no cloud, no subscription) and provides three
core capabilities:

1. **RVC Voice Changing** — AI-based voice identity transformation using pre-trained voice models
2. **DSP Voice Enhancement** — Pre/post audio cleanup for clean input and polished output
3. **Zero-Shot Voice Mimicking** — Instant tone cloning from a short reference audio clip

**Target Platform:** Windows desktop  
**Target Hardware:** NVIDIA RTX 5090 (Lenovo Legion Pro 7)  
**Architecture:** Tauri desktop shell (HTML/CSS/JS frontend) + FastAPI local server (Python voice engine)

---

## System Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│              TAURI DESKTOP WINDOW                        │
│         (HTML / CSS / JavaScript frontend)               │
│   Buttons, sliders, file pickers, waveform display       │
└────────────────────┬────────────────────────────────────┘
                     │  HTTP REST + WebSocket
                     │  (localhost only, never leaves machine)
┌────────────────────▼────────────────────────────────────┐
│           FASTAPI LOCAL SERVER  (Python)                 │
│                                                          │
│  [Input Audio]                                           │
│       ↓                                                  │
│  [STAGE 1 — DSP PRE-ENHANCER]                            │
│    → Highpass Filter (cuts mic rumble below 75Hz)        │
│    → Noise Gate     (silences background hiss)           │
│       ↓                                                  │
│  [STAGE 2 — PROCESSING ENGINE]  ← User selects mode      │
│    ├── Mode A: Preset Voice  → RVC Pipeline              │
│    │           (HuBERT + RMVPE + .pth voice model)       │
│    └── Mode B: Instant Mimic → Seed-VC                   │
│                (zero-shot tone clone from reference clip) │
│       ↓                                                  │
│  [STAGE 3 — DSP POST-ENHANCER]                           │
│    → Peak EQ  → Compressor  → Brickwall Limiter          │
│       ↓                                                  │
│  [Final Mastered Audio Output File]                      │
└──────────────────────────────────────────────────────────┘
```

**Why this split?**
- The voice engine (FastAPI) is completely independent — it can be called by any UI, mobile app, or script
- The Tauri window is just a client — the UI can be redesigned or replaced without touching engine code
- All communication stays on `localhost` — no data ever leaves the machine

---

## Tech Stack

| Component            | Choice                       | License   | Reason                                                              |
|----------------------|------------------------------|-----------|---------------------------------------------------------------------|
| Voice Conversion     | **rvc-python** (Applio-based)| MIT       | Best maintained RVC fork, clean library interface, RMVPE built-in  |
| Voice Mimicking      | **Seed-VC**                  | MIT       | Outperforms OpenVoice V2; any-to-any zero-shot, no training needed |
| DSP Enhancement      | **Pedalboard** (Spotify)     | GPL-3.0   | Native C++ speed, clean Python API, extendable with VST3 plugins   |
| Pitch Detection      | **RMVPE**                    | MIT       | Current gold standard; non-robotic, low-latency pitch tracking     |
| Audio File I/O       | **soundfile + torchaudio**   | BSD       | Fast file handling; torchaudio handles resampling via PyTorch      |
| Real-Time Audio I/O  | **sounddevice**              | MIT       | Clean API, fewer Windows build issues than PyAudio                 |
| ML Backend           | **PyTorch + CUDA 12.x**      | BSD/NVIDIA| GPU-accelerated inference on RTX 5090                              |
| **API Server**       | **FastAPI + Uvicorn**        | MIT       | Industry-standard Python async API; background task support        |
| **Desktop Shell**    | **Tauri**                    | MIT/Apache| Native .exe window; renders HTML/CSS/JS; tiny bundle (~5MB)        |
| **Frontend**         | **HTML + CSS + Vanilla JS**  | —         | Full design freedom; no framework lock-in                          |
| Real-Time Routing    | **VB-Audio Virtual Cable**   | Freeware  | Routes processed audio as a system microphone on Windows           |

> **All components are free to use with no licensing restrictions for this project.**  
> No subscriptions, no API keys, no cloud costs.

---

## Understanding the RVC Model Components

RVC is **not a single model file** — it is a pipeline of three separate models working together:

```
hubert_base.pt   → Content Extractor (Meta/Facebook)
                   Reads audio → strips speaker identity → keeps only "what was said"
                   Download once. Never retrain. Never changes.

rmvpe.pt         → Pitch Detector
                   Tracks the exact pitch contour of the voice frame-by-frame.
                   Download once. Never retrain. Never changes.

<voice_name>.pth → The Voice Identity Model  ← THIS defines whose voice is used
                   Trained on a specific person's voice audio.
                   Swap this file to change the output voice.
                   Download pre-made community models OR train your own in <30 min.
```

With an RTX 5090, training a custom `.pth` voice model from ~10 minutes of clean audio takes
**under 30 minutes at 200–300 epochs**.

---

## Project File Structure

```
vocalis-engine/
│
├── nsr-docs/                            ← Project documentation
│   ├── implementation-plan.md
│   ├── older-implementation-plan.md
│   └── project-description.md
│
├── engine/                              ← Python FastAPI voice processing server
│   ├── main.py                          ← FastAPI app entry point (runs on localhost:8000)
│   ├── routers/
│   │   ├── voice.py                     ← /convert and /mimic API endpoints
│   │   ├── models.py                    ← /models endpoint (lists available .pth files)
│   │   └── jobs.py                      ← /jobs endpoint (track processing status)
│   ├── core/
│   │   ├── voice_engine.py              ← Orchestrates RVC and Seed-VC pipelines
│   │   ├── dsp_enhancer.py              ← Pedalboard pre/post processing chains
│   │   └── realtime_stream.py           ← Phase 2: live audio streaming loop
│   ├── utils/
│   │   ├── audio_io.py                  ← soundfile + torchaudio helpers
│   │   └── model_loader.py              ← Asset discovery and model loading
│   └── requirements.txt
│
├── assets/                              ← AI model files (downloaded once)
│   ├── hubert_base.pt                   ← RVC content extractor
│   ├── rmvpe.pt                         ← RVC pitch detector
│   ├── seed_vc/                         ← Seed-VC checkpoint files
│   │   ├── config.json
│   │   └── model.pt
│   └── voice_models/                    ← .pth voice model files (swap to change voice)
│       ├── male_deep.pth
│       ├── male_deep.index
│       ├── female_bright.pth
│       └── female_bright.index
│
├── ui/                                  ← Tauri desktop shell
│   ├── src-tauri/                       ← Tauri configuration (Rust shell, auto-generated)
│   │   ├── tauri.conf.json              ← Window title, size, app name, sidecar config
│   │   └── Cargo.toml
│   └── frontend/                        ← HTML/CSS/JS frontend
│       ├── index.html
│       ├── styles/
│       │   └── main.css
│       └── scripts/
│           ├── app.js                   ← Main UI logic, API calls to FastAPI
│           ├── mode-switcher.js         ← Mode A / Mode B toggle logic
│           └── file-picker.js           ← Drag-and-drop file input handling
│
└── start.ps1                            ← One-click startup: launches engine + Tauri window
```

---

## Phase 1 — Offline File Processing

### Goal
Accept an input audio file via the UI, process it through the selected engine mode on the GPU,
and return a clean mastered output file. No live streaming yet.

---

### Step 1: Environment Setup

**Python version:** 3.10 (required for PyTorch + RVC ecosystem stability)  
**Node.js version:** 18+ (required for Tauri CLI tooling)

```bash
# ── Python Engine Setup ──────────────────────────────────────────────

# Create virtual environment
python -m venv .venv
.venv\Scripts\activate

# Install PyTorch with CUDA 12.8 support (RTX 5090 Blackwell — sm_120)
# IMPORTANT: cu124 only supports up to sm_90 (Hopper). Use cu128 for RTX 5090.
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu128

# Install voice engine dependencies
pip install rvc-python          # Applio-based RVC wrapper
pip install pedalboard           # Spotify DSP audio effects
pip install soundfile            # Audio file read/write
pip install sounddevice          # Real-time audio I/O (Phase 2 prep)
pip install torchaudio           # Resampling
pip install numpy

# Install FastAPI server
pip install fastapi uvicorn python-multipart aiofiles

# ── Tauri Desktop Shell Setup ─────────────────────────────────────────

# Install Tauri CLI (requires Node.js + Rust toolchain)
npm install -g @tauri-apps/cli
```

> **Verify GPU first:** Run `nvidia-smi` to confirm CUDA version before installing PyTorch.  
> RTX 5090 requires CUDA 12.4+. Match the PyTorch wheel to your CUDA version.

---

### Step 2: One-Time Asset Downloads

Before running, place the following files in the `assets/` directory:

| File | Source | Purpose |
|------|--------|---------|
| `hubert_base.pt` | [HuggingFace — lj1995/VoiceConversionWebUI](https://huggingface.co/lj1995/VoiceConversionWebUI) | Content extractor for RVC |
| `rmvpe.pt` | Same repo as above | Pitch detection for RVC |
| `seed_vc/model.pt` | [Seed-VC GitHub](https://github.com/Plachtaa/seed-vc) | Zero-shot mimic engine |
| `voice_models/*.pth` | [weights.gg](https://weights.gg) / HuggingFace | Voice identity models |

---

### Step 3: DSP Enhancer Module (`engine/core/dsp_enhancer.py`)

```python
import numpy as np
from pedalboard import Pedalboard, NoiseGate, HighpassFilter, PeakFilter, Compressor, Limiter, Deesser


class DSPEnhancer:
    """
    Pre-processing: cleans raw audio before AI inference.
    Post-processing: masters AI output to broadcast-ready quality.
    """

    def apply_pre_enhancement(self, audio: np.ndarray, sr: int) -> np.ndarray:
        """
        Strips background noise and mic rumble before feeding the AI engine.
        Prevents RVC from treating ambient noise as part of the voice.
        """
        rack = Pedalboard([
            HighpassFilter(cutoff_frequency_hz=75),       # Cuts low-end AC hum / mic bumps
            NoiseGate(threshold_db=-42, release_ms=120),  # Silences room hiss between words
        ])
        return rack(audio, sr)

    def apply_post_enhancement(self, audio: np.ndarray, sr: int,
                               target_gender: str = "female") -> np.ndarray:
        """
        Shapes the AI output to sound polished and broadcast-ready.
        EQ curve is tuned differently for male vs female voice targets.
        De-esser tames harsh S/T sounds for radio-ready clarity.
        """
        # Female voices: boost upper-mid presence (~3200Hz)
        # Male voices: boost lower-mid warmth (~220Hz)
        eq_freq = 3200 if target_gender == "female" else 220

        rack = Pedalboard([
            PeakFilter(frequency_hz=eq_freq, gain_db=2.0, q=1.2),
            Deesser(ratio=5.0),                                        # Tames harsh S/T sounds
            Compressor(threshold_db=-15, ratio=3.2, attack_ms=10, release_ms=150),
            Limiter(threshold_db=-1.0),
        ])
        return rack(audio, sr)
```

---

### Step 4: Core Voice Engine (`engine/core/voice_engine.py`)

```python
import os
import torch
import soundfile as sf
import numpy as np
from engine.core.dsp_enhancer import DSPEnhancer
from rvc_python.infer import RVCInference


class VoiceEngine:
    """
    Routes audio through the selected processing mode:
      - Mode A: RVC Preset  (pre-trained .pth voice model)
      - Mode B: Seed-VC Mimic (zero-shot tone cloning from reference clip)
    """

    def __init__(self, assets_dir: str = "assets"):
        self.assets_dir = assets_dir
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.dsp = DSPEnhancer()
        self.rvc = RVCInference(device=self.device)
        self.seed_vc = None  # Initialised in Step 5 (Seed-VC integration)

    def process_rvc_preset(
        self,
        input_path: str,
        output_path: str,
        model_name: str,
        pitch_shift: int = 0,
        target_gender: str = "female",
        enhance: bool = True,
    ) -> str:
        """
        Mode A: Converts voice identity using a pre-trained .pth voice model.
        pitch_shift: semitones (-12 to +12). Positive = higher pitch (male→female).
        """
        audio, sr = sf.read(input_path)

        if enhance:
            audio = self.dsp.apply_pre_enhancement(audio, sr)

        model_path = os.path.join(self.assets_dir, "voice_models", f"{model_name}.pth")
        index_path = os.path.join(self.assets_dir, "voice_models", f"{model_name}.index")

        self.rvc.load_model(model_path, index_path)
        converted = self.rvc.infer(
            input_path=input_path,
            f0_up_key=pitch_shift,
            f0_method="rmvpe",
            index_rate=0.75,
            filter_radius=3,
            protect=0.33,
        )

        if enhance:
            converted = self.dsp.apply_post_enhancement(converted, sr, target_gender)

        sf.write(output_path, converted, sr)
        return output_path

    def process_seed_vc_mimic(
        self,
        input_path: str,
        reference_path: str,
        output_path: str,
        enhance: bool = True,
    ) -> str:
        """
        Mode B: Zero-shot voice mimicking.
        Applies the tone/timbre of the reference clip onto the input voice.
        No model training required.
        """
        audio, sr = sf.read(input_path)

        if enhance:
            audio = self.dsp.apply_pre_enhancement(audio, sr)
            sf.write(input_path, audio, sr)

        # Seed-VC full integration added in Step 5
        # self.seed_vc.convert(input_path, reference_path, output_path)

        if enhance:
            audio_out, sr_out = sf.read(output_path)
            mastered = self.dsp.apply_post_enhancement(audio_out, sr_out, target_gender="mimic")
            sf.write(output_path, mastered, sr_out)

        return output_path
```

---

### Step 5: FastAPI Server (`engine/main.py` + `engine/routers/voice.py`)

The FastAPI server is the bridge between the Tauri UI and the Python voice engine.
It runs on `localhost:8000` and is only accessible from the local machine.

```python
# engine/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from engine.routers import voice, models, jobs

app = FastAPI(title="Vocalis Engine", version="1.0.0")

# Allow Tauri frontend (localhost) to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["tauri://localhost", "http://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(voice.router, prefix="/voice")
app.include_router(models.router, prefix="/models")
app.include_router(jobs.router, prefix="/jobs")
```

```python
# engine/routers/voice.py
import uuid
from fastapi import APIRouter, UploadFile, File, BackgroundTasks
from engine.core.voice_engine import VoiceEngine

router = APIRouter()
engine = VoiceEngine()

# In-memory job tracker so the UI can poll processing status
jobs: dict = {}

@router.post("/convert")
async def convert_voice(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(...),
    model_name: str = "female_bright",
    pitch_shift: int = 0,
    target_gender: str = "female",
    enhance: bool = True,
):
    """Mode A: RVC preset voice conversion."""
    job_id = str(uuid.uuid4())
    jobs[job_id] = {"status": "processing", "output": None}

    input_path = f"temp/{job_id}_input.wav"
    output_path = f"temp/{job_id}_output.wav"

    with open(input_path, "wb") as f:
        f.write(await audio.read())

    def run():
        engine.process_rvc_preset(input_path, output_path, model_name, pitch_shift, target_gender, enhance)
        jobs[job_id] = {"status": "done", "output": output_path}

    background_tasks.add_task(run)
    return {"job_id": job_id}


@router.post("/mimic")
async def mimic_voice(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(...),
    reference: UploadFile = File(...),
    enhance: bool = True,
):
    """Mode B: Seed-VC zero-shot voice mimic."""
    job_id = str(uuid.uuid4())
    jobs[job_id] = {"status": "processing", "output": None}

    input_path = f"temp/{job_id}_input.wav"
    ref_path   = f"temp/{job_id}_ref.wav"
    output_path = f"temp/{job_id}_output.wav"

    with open(input_path, "wb") as f:
        f.write(await audio.read())
    with open(ref_path, "wb") as f:
        f.write(await reference.read())

    def run():
        engine.process_seed_vc_mimic(input_path, ref_path, output_path, enhance)
        jobs[job_id] = {"status": "done", "output": output_path}

    background_tasks.add_task(run)
    return {"job_id": job_id}


@router.get("/jobs/{job_id}")
def get_job_status(job_id: str):
    """Poll this endpoint to check if processing is complete."""
    return jobs.get(job_id, {"status": "not_found"})
```

---

### Step 6: Tauri UI — Key API Calls (`ui/frontend/scripts/app.js`)

The frontend just makes standard HTTP calls to the FastAPI server. No special framework needed.

```javascript
// Submit audio for RVC preset conversion
async function convertVoice(audioFile, modelName, pitchShift, targetGender, enhance) {
    const formData = new FormData();
    formData.append("audio", audioFile);

    const params = new URLSearchParams({ model_name: modelName, pitch_shift: pitchShift,
                                         target_gender: targetGender, enhance });

    const res = await fetch(`http://localhost:8000/voice/convert?${params}`, {
        method: "POST", body: formData
    });
    const { job_id } = await res.json();
    return pollJobStatus(job_id);
}

// Poll until processing is complete
async function pollJobStatus(jobId) {
    while (true) {
        const res = await fetch(`http://localhost:8000/voice/jobs/${jobId}`);
        const job = await res.json();
        if (job.status === "done") return job.output;
        if (job.status === "error") throw new Error("Processing failed");
        await new Promise(r => setTimeout(r, 500)); // poll every 500ms
    }
}
```

---

### Step 7: UI Layout

```
┌─────────────────────────────────────────────────────────┐
│  Vocalis Engine                          [—]  [□]  [✕]  │
├─────────────────────────────────────────────────────────┤
│                                                          │
│   ┌──────────────────────────────────────────────────┐  │
│   │        Drag & Drop Input Audio File Here          │  │
│   │             or  [ Browse File ]                   │  │
│   └──────────────────────────────────────────────────┘  │
│                                                          │
│   MODE:  [ ● Preset Voice ]   [ ○ Instant Mimic ]       │
│                                                          │
│   ── Preset Voice Controls ────────────────────────     │
│   Voice Model:   [ female_bright  ▼ ]                   │
│   Pitch Shift:   [ ──────●────── ]  +4 semitones        │
│   Target Gender: [ ● Female ]  [ ○ Male ]               │
│                                                          │
│   ── Studio Enhancer ──────────────────────────────     │
│   [✓] Enable DSP Voice Enhancer                         │
│       Pre:  Noise Gate + Highpass Filter                 │
│       Post: EQ + De-esser + Compressor + Limiter        │
│                                                          │
│   Output Path:  [ Browse... ]   /output/result.wav      │
│                                                          │
│   [ ▶  Process Audio ]                                  │
│                                                          │
│   Status: Ready ●          GPU: RTX 5090 ✓ (CUDA 12.4) │
└─────────────────────────────────────────────────────────┘
```

*(In Mimic Mode, the Voice Model dropdown and Pitch Slider are hidden and replaced by
a second file picker for the reference audio clip.)*

---

### Step 8: One-Click Startup Script (`start.ps1`)

```powershell
# start.ps1 — Launches both the engine and the Tauri window together

Write-Host "Starting Vocalis Engine server..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "cd engine; ..\.venv\Scripts\activate; uvicorn main:app --host 127.0.0.1 --port 8000"

Start-Sleep -Seconds 2   # Give FastAPI time to start

Write-Host "Launching Vocalis Engine UI..."
cd ui
npm run tauri dev
```

---

## Phase 2 — Real-Time Live Streaming (Future)

Once Phase 1 is stable, the architecture extends to support live microphone input.
Because the engine is already a server, Phase 2 is an **additive extension** —
existing Phase 1 endpoints are untouched.

```
[Live Mic]
    → sounddevice input stream (chunk: 1024–2048 samples)
    → DSP Pre-Enhancer (on raw buffer)
    → RVC Real-Time Core (C++ RMVPE, <50ms latency on RTX 5090)
    → DSP Post-Enhancer (on converted buffer)
    → Overlap-Add crossfade (removes click artifacts between buffers)
    → VB-Audio Virtual Cable (appears as a system microphone)
```

New additions for Phase 2:
1. **New FastAPI WebSocket endpoint** (`/voice/stream`) — streams audio chunks in real-time
2. **Refactor engine** to process `numpy` chunk arrays instead of full file paths
3. **Overlap-add crossfading** at buffer seams to eliminate audio clicking
4. **Latency monitor** widget in the UI (target: <50ms round-trip on RTX 5090)
5. VB-Audio Cable setup guide bundled with the app

> Phase 2 adds a new endpoint and a new UI panel. **All Phase 1 code remains unchanged.**

---

## Execution Roadmap

| Step | Task | Est. Time |
|------|------|-----------|
| 1 | Environment setup (Python venv + CUDA verify + Node.js + Tauri CLI) | 1–2 hrs |
| 2 | Download assets (hubert_base.pt, rmvpe.pt, Seed-VC, sample .pth models) | 1 hr |
| 3 | Build and test `dsp_enhancer.py` in isolation (terminal only) | 2–3 hrs |
| 4 | Integrate `rvc-python` — terminal test: WAV file in, converted WAV out | 2–4 hrs |
| 5 | Integrate Seed-VC — terminal test: WAV + reference in, mimicked WAV out | 2–4 hrs |
| 6 | Wire both modes into `voice_engine.py` | 1–2 hrs |
| 7 | Build FastAPI server with `/convert`, `/mimic`, `/jobs` endpoints | 2–3 hrs |
| 8 | Build Tauri shell + HTML/CSS/JS frontend | 4–6 hrs |
| 9 | End-to-end test: file in via UI → GPU processes → output returned to UI | 2 hrs |
| 10 | Phase 2: WebSocket real-time streaming loop | 1–2 days |

---

## Open Questions / Decisions Pending

- [ ] **Seed-VC integration method** — direct repo clone into `engine/` or pip install?
- [ ] **Voice model distribution** — bundled with the app or downloaded by user on first run?
- [ ] **Output format** — WAV only, or also MP3/FLAC export options?
- [ ] **Phase 2 priority** — move to real-time immediately after Phase 1, or polish UI first?
- [ ] **App icon / branding assets** — needed before Tauri packaging
