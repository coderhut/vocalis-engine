# Vocalis Engine

Vocalis Engine is a local, GPU-accelerated desktop application for AI voice processing. It allows you to transform voices using pre-trained RVC models, apply studio-grade DSP enhancements (EQ, Compression, Limiting), and seamlessly process any audio format (WAV, MP3, M4A, FLAC).

Built with a **Tauri + Rust** frontend and a **FastAPI + PyTorch** backend.

---

## 🛠️ Prerequisites

Because this app runs heavy AI models locally on your hardware, you need a specific environment setup:

1. **NVIDIA GPU**: Required for hardware acceleration (CUDA).
2. **Python 3.10**: The core `rvc-python` engine strictly requires Python 3.10.x.
3. **Node.js**: Required to build the Tauri web frontend.
4. **Rust / Cargo**: Required to compile the Tauri desktop shell.

---

## 📦 First-Time Setup

### 1. Set up the Python Engine (Backend)
Open a terminal in the root directory and create a Python 3.10 virtual environment:
```powershell
# Create the virtual environment using Python 3.10
python -m venv .venv310

# Activate it
.\.venv310\Scripts\Activate.ps1

# Install dependencies
pip install -r engine/requirements.txt
```

### 2. Set up the Tauri UI (Frontend)
Open a terminal in the `ui` folder and install the Node dependencies:
```powershell
cd ui
npm install
```

### 3. Download the Core AI Models (Crucial!)
Because of GitHub's file size limits, the heavy AI models are not included in the repository. 
You **must** download them manually before running the app:

1. Follow the instructions inside `assets/DOWNLOAD_ASSETS.txt` to download `hubert_base.pt` and `rmvpe.pt`.
2. Place both of those files directly inside the `assets/` folder.
3. Download any RVC voice models you want to use (they will have a `.pth` extension) and place them inside the `assets/voice_models/` folder.

---

## 🚀 Running the App

Once everything is installed and your models are in place, launching the app is simple. 

Just run the automated startup script from the root directory:
```powershell
.\start.ps1
```

This script will automatically:
1. Boot up the FastAPI Python backend on `http://127.0.0.1:8000`.
2. Launch the Tauri Desktop Application window.

### Features
- **Universal Format Support**: Drop in MP3, M4A, FLAC, or WAV. The engine normalizes it automatically using a bundled standalone FFmpeg decoder.
- **RVC Preset Mode**: Transform voices using any pre-trained `.pth` RVC model. Pitch shift up to 12 semitones in either direction.
- **Instant Mimic Mode**: Zero-shot voice cloning powered by **Seed-VC**. Upload a 5-10 second clip of any voice, and the engine will instantly mimic it without any training required.
- **Studio Enhancer**: Automatically applies a pre-enhancement noise gate and a post-enhancement broadcast-style mastering chain (EQ tailored to target gender, compression, and limiting).
- **Auto-Caching**: The engine automatically downloads required HuggingFace models for Seed-VC in the background during its first boot.
