import traceback
import soundfile as sf
import torch

# Monkey patch torch.load to bypass weights_only=True default in PyTorch 2.6+
_original_load = torch.load
def _safe_load(*args, **kwargs):
    kwargs.setdefault('weights_only', False)
    return _original_load(*args, **kwargs)
torch.load = _safe_load

from rvc_python.infer import RVCInference

try:
    rvc = RVCInference()
    rvc.load_model('assets/voice_models/CuteFemale.pth', version='v2')
    rvc.set_params(f0up_key=0)
    
    # We need a dummy input wav
    import numpy as np
    dummy = np.zeros(44100, dtype=np.float32)
    sf.write('temp/test.wav', dummy, 44100)
    
    rvc.infer_file('temp/test.wav', 'temp/test_out.wav')
    print("SUCCESS")
except Exception as e:
    print(traceback.format_exc())
