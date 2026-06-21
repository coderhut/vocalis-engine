import torch
from fastapi import APIRouter

router = APIRouter()


@router.get("/", summary="Engine health check")
def health():
    """
    Returns the running status of the engine and GPU availability.
    The Tauri UI calls this on startup to confirm the server is ready.
    """
    cuda_available = torch.cuda.is_available()
    gpu_name = torch.cuda.get_device_name(0) if cuda_available else None

    return {
        "status": "ok",
        "cuda": cuda_available,
        "gpu": gpu_name,
        "cuda_version": torch.version.cuda if cuda_available else None,
    }
