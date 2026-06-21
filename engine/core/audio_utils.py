import os
import subprocess
import imageio_ffmpeg

def normalize_audio(input_path: str, output_path: str = None) -> str:
    """
    Decodes any audio file (MP3, M4A, AAC, WAV, etc.) and converts it into
    a standard uncompressed WAV file (44100Hz, Mono, PCM) expected by the engine.
    Uses the bundled FFmpeg binary from imageio_ffmpeg so no system installation is required.
    """
    if not output_path:
        output_path = input_path + ".normalized.wav"
        overwrite_input = True
    else:
        overwrite_input = False

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    
    # Run FFmpeg to convert to 44100Hz mono wav
    cmd = [
        ffmpeg_exe,
        '-y',                 # Overwrite output automatically
        '-i', input_path,     # Input file
        '-ar', '44100',       # Audio sample rate
        '-ac', '1',           # Audio channels (mono)
        '-f', 'wav',          # Force wav format
        output_path
    ]
    
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise Exception(f"FFmpeg failed to decode audio: {result.stderr}")

    if overwrite_input:
        os.replace(output_path, input_path)
        return input_path

    return output_path
