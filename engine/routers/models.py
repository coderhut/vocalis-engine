import os
from fastapi import APIRouter, HTTPException

router = APIRouter()

VOICE_MODELS_DIR = os.path.join("assets", "voice_models")


@router.get("/", summary="List available voice models")
def list_models():
    """
    Scans the assets/voice_models/ directory and returns all available
    voice model names (stems of .pth files).

    The Tauri UI calls this on startup to populate the model dropdown.
    """
    if not os.path.isdir(VOICE_MODELS_DIR):
        return {"models": []}

    models = [
        os.path.splitext(f)[0]
        for f in os.listdir(VOICE_MODELS_DIR)
        if f.endswith(".pth")
    ]
    return {"models": sorted(models)}


@router.get("/{model_name}", summary="Check if a specific model exists")
def get_model_info(model_name: str):
    """
    Returns metadata about a specific voice model — whether the .pth
    and optional .index file are both present.
    """
    pth_path = os.path.join(VOICE_MODELS_DIR, f"{model_name}.pth")
    index_path = os.path.join(VOICE_MODELS_DIR, f"{model_name}.index")

    if not os.path.exists(pth_path):
        raise HTTPException(
            status_code=404,
            detail=f"Model '{model_name}' not found in {VOICE_MODELS_DIR}",
        )

    return {
        "model_name": model_name,
        "has_pth": True,
        "has_index": os.path.exists(index_path),
        "pth_size_mb": round(os.path.getsize(pth_path) / (1024 * 1024), 2),
    }
