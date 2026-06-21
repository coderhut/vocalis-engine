import os
import torch
import soundfile as sf
import numpy as np

from engine.core.dsp_enhancer import DSPEnhancer

# Monkey patch torch.load to bypass weights_only=True default in PyTorch 2.6+
# This is required because fairseq and rvc-python use legacy torch.load calls
_original_load = torch.load
def _safe_load(*args, **kwargs):
    kwargs.setdefault('weights_only', False)
    return _original_load(*args, **kwargs)
torch.load = _safe_load

# rvc-python exposes a clean high-level interface over the Applio/RVC pipeline
from rvc_python.infer import RVCInference


class VoiceEngine:
    """
    Orchestrates the full audio transformation pipeline.

    Two processing modes:
      - Mode A (RVC Preset) : converts voice using a pre-trained .pth model file.
      - Mode B (Seed-VC Mimic): zero-shot tone cloning from a reference audio clip.

    Both modes share the same DSP pre/post enhancement chain.
    """

    def __init__(self, assets_dir: str = "assets"):
        """
        Initialises the engine and loads the RVC base models.

        Args:
            assets_dir: Path to the directory containing hubert_base.pt,
                        rmvpe.pt, and the voice_models/ folder.
        """
        self.assets_dir = assets_dir
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.dsp = DSPEnhancer()

        # RVC inference wrapper — loads HuBERT and RMVPE internally
        self.rvc = RVCInference(device=self.device)

        # Seed-VC integration
        import sys
        seed_vc_path = os.path.join(os.path.dirname(__file__), "seed_vc")
        if seed_vc_path not in sys.path:
            sys.path.append(seed_vc_path)
            
        try:
            from seed_vc_wrapper import SeedVCWrapper
            self.seed_vc = SeedVCWrapper(device=torch.device(self.device))
        except Exception as e:
            print(f"[VoiceEngine] Warning: Failed to load Seed-VC: {e}")
            self.seed_vc = None

        print(f"[VoiceEngine] Initialised | device={self.device}")

    # ── Mode A : RVC Preset ──────────────────────────────────────────────────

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
        Converts the source audio into the target voice using a .pth model.

        Args:
            input_path:    Absolute path to the source WAV file.
            output_path:   Absolute path where the converted WAV will be saved.
            model_name:    Stem of the model file (e.g. "female_bright" maps to
                           assets/voice_models/female_bright.pth/.index).
            pitch_shift:   Semitones to shift pitch, range -12 to +12.
                           Positive = higher (male → female).
                           Negative = lower  (female → male).
            target_gender: "female" | "male" — shapes the post-enhancer EQ.
            enhance:       When True, run DSP pre/post enhancement chains.

        Returns:
            Absolute path to the saved output WAV file.
        """
        audio, sr = sf.read(input_path, dtype="float32")

        # Stage 1 — Pre-enhancement
        if enhance:
            audio = self.dsp.apply_pre_enhancement(audio, sr)
            # Write cleaned audio back so RVC can read it from disk
            sf.write(input_path, audio, sr)

        # Stage 2 — RVC voice conversion
        model_path = os.path.join(
            self.assets_dir, "voice_models", f"{model_name}.pth"
        )
        index_path = os.path.join(
            self.assets_dir, "voice_models", f"{model_name}.index"
        )
        if not os.path.exists(index_path):
            index_path = ""

        self.rvc.load_model(model_path, version="v2", index_path=index_path)
        self.rvc.set_params(
            f0up_key=pitch_shift,      # Pitch shift in semitones
            f0method="rmvpe",          # Best pitch extractor for realism
            index_rate=0.75,           # Balance between timbre and conversion
            filter_radius=3,           # Median filter for pitch smoothing
            protect=0.33,              # Protects voiceless consonants
        )
        self.rvc.infer_file(input_path, output_path)

        # Stage 3 — Post-enhancement
        if enhance:
            converted, sr_out = sf.read(output_path, dtype="float32")
            converted = self.dsp.apply_post_enhancement(converted, sr_out, target_gender)
            sf.write(output_path, converted, sr_out)
        print(f"[VoiceEngine] RVC preset done → {output_path}")
        return output_path

    # ── Mode B : Seed-VC Mimic ───────────────────────────────────────────────

    def process_seed_vc_mimic(
        self,
        input_path: str,
        reference_path: str,
        output_path: str,
        enhance: bool = True,
    ) -> str:
        """
        Zero-shot voice mimicking — applies the tone and timbre of the
        reference clip onto the input voice without any model training.

        Args:
            input_path:     Source audio to transform.
            reference_path: Short clip (~5–10 s) of the target voice to mimic.
            output_path:    Path to save the mimicked output WAV.
            enhance:        When True, run DSP pre/post enhancement chains.

        Returns:
            Absolute path to the saved output WAV file.

        Note:
            Seed-VC integration is pending the decision on whether to clone the
            repo directly into engine/ or install via pip. The method signature
            and enhancement hooks are fully wired — only the Seed-VC call inside
            needs to be uncommented once the library is available.
        """
        audio, sr = sf.read(input_path, dtype="float32")

        # Stage 1 — Pre-enhancement
        if enhance:
            audio = self.dsp.apply_pre_enhancement(audio, sr)
            sf.write(input_path, audio, sr)

        # Stage 2 — Seed-VC zero-shot conversion
        if self.seed_vc is None:
            raise Exception("Seed-VC engine is not loaded. Please check logs.")
            
        print("[VoiceEngine] Running Seed-VC inference...")
        # seed_vc.convert_voice streams or returns audio depending on stream_output.
        # Since it contains 'yield', it returns a generator object.
        audio_gen = self.seed_vc.convert_voice(
            source=input_path,
            target=reference_path,
            diffusion_steps=10,
            length_adjust=1.0,
            inference_cfg_rate=0.7,
            f0_condition=False,
            stream_output=False
        )
        
        audio_out = None
        try:
            while True:
                next(audio_gen)
        except StopIteration as e:
            audio_out = e.value
            
        if audio_out is None:
            raise Exception("Seed-VC returned no audio data.")
        
        # Save the raw output from Seed-VC to disk before post-processing
        sf.write(output_path, audio_out, 22050)

        # Stage 3 — Post-enhancement
        if enhance and os.path.exists(output_path):
            audio_out, sr_out = sf.read(output_path, dtype="float32")
            mastered = self.dsp.apply_post_enhancement(
                audio_out, sr_out, target_gender="mimic"
            )
            sf.write(output_path, mastered, sr_out)

        print(f"[VoiceEngine] Seed-VC mimic done → {output_path}")
        return output_path
