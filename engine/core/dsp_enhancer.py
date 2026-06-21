import numpy as np
from pedalboard import (
    Pedalboard,
    NoiseGate,
    HighpassFilter,
    PeakFilter,
    Compressor,
    Limiter,
)


class DSPEnhancer:
    """
    Two-stage audio processor:

    Pre-enhancement  — cleans the raw source audio before it enters the AI engine.
                       Prevents RVC from treating background noise as part of the voice.

    Post-enhancement — masters the AI output to broadcast-ready quality.
                       Shapes EQ, compresses dynamics, and limits peaks.
    """

    # ── Pre-Enhancement ──────────────────────────────────────────────────────

    def apply_pre_enhancement(self, audio: np.ndarray, sr: int) -> np.ndarray:
        """
        Runs a noise-gate and highpass filter on the raw input audio.

        Args:
            audio: Float32 numpy array of audio samples.
            sr:    Sample rate of the audio (e.g. 44100).

        Returns:
            Cleaned audio array, same shape as input.
        """
        rack = Pedalboard([
            # Cut low-end rumble, desk thumps, and AC hum below 75 Hz
            HighpassFilter(cutoff_frequency_hz=75),
            # Silence background hiss / room tone between words
            NoiseGate(threshold_db=-42, release_ms=120),
        ])
        return rack(audio, sr)

    # ── Post-Enhancement ─────────────────────────────────────────────────────

    def apply_post_enhancement(
        self,
        audio: np.ndarray,
        sr: int,
        target_gender: str = "female",
    ) -> np.ndarray:
        """
        Applies an EQ curve, dynamic compression, and a brickwall limiter
        to the AI-converted voice for a polished, radio-ready output.

        The EQ centre frequency is tuned per target gender:
          - female: boosts upper-mid presence  (~3200 Hz)
          - male  : boosts lower-mid warmth    (~220 Hz)

        Args:
            audio:         Float32 numpy array of converted audio.
            sr:            Sample rate of the audio.
            target_gender: "female" | "male" | "mimic" (mimic skips EQ tilt).

        Returns:
            Mastered audio array, same shape as input.
        """
        # Choose EQ frequency based on target gender
        if target_gender == "female":
            eq_freq = 3200
        elif target_gender == "male":
            eq_freq = 220
        else:
            # Neutral mid-point for mimic mode — minimal colouration
            eq_freq = 1000

        rack = Pedalboard([
            # Gentle presence boost tuned to the target voice type
            PeakFilter(cutoff_frequency_hz=eq_freq, gain_db=2.0, q=1.2),
            # Glue the dynamic range together for consistent perceived loudness
            Compressor(threshold_db=-15, ratio=3.2, attack_ms=10, release_ms=150),
            # Brickwall ceiling — prevents any clipping or distortion on export
            Limiter(threshold_db=-1.0),
        ])
        return rack(audio, sr)
