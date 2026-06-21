/**
 * api.js — Vocalis Engine FastAPI Client
 * All communication with the Python backend (localhost:8000) lives here.
 */

const API_BASE = 'http://127.0.0.1:8000';
const POLL_INTERVAL_MS = 600;

const Api = {

  /* ── Health ──────────────────────────────────────────────────── */

  async getHealth() {
    const res = await fetch(`${API_BASE}/health/`);
    if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
    return res.json(); // { status, cuda, gpu, cuda_version }
  },

  /* ── Models ──────────────────────────────────────────────────── */

  async listModels() {
    const res = await fetch(`${API_BASE}/models/`);
    if (!res.ok) throw new Error(`Failed to list models: ${res.status}`);
    return res.json(); // { models: string[] }
  },

  /* ── Voice Conversion (Mode A) ───────────────────────────────── */

  async submitConvert({ audioFile, modelName, pitchShift, targetGender, enhance }) {
    const form = new FormData();
    form.append('audio', audioFile);
    form.append('model_name', modelName);
    form.append('pitch_shift', String(pitchShift));
    form.append('target_gender', targetGender);
    form.append('enhance', String(enhance));

    const res = await fetch(`${API_BASE}/voice/convert`, { method: 'POST', body: form });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Convert request failed: ${res.status}`);
    }
    return res.json(); // { job_id, status }
  },

  /* ── Voice Mimic (Mode B) ────────────────────────────────────── */

  async submitMimic({ audioFile, referenceFile, enhance }) {
    const form = new FormData();
    form.append('audio', audioFile);
    form.append('reference', referenceFile);
    form.append('enhance', String(enhance));

    const res = await fetch(`${API_BASE}/voice/mimic`, { method: 'POST', body: form });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Mimic request failed: ${res.status}`);
    }
    return res.json(); // { job_id, status }
  },

  /* ── Job Polling ─────────────────────────────────────────────── */

  async pollJob(jobId, onProgress) {
    return new Promise((resolve, reject) => {
      let dots = 0;

      const interval = setInterval(async () => {
        try {
          const res = await fetch(`${API_BASE}/voice/jobs/${jobId}`);
          const job = await res.json();

          dots = (dots + 1) % 4;
          if (onProgress) onProgress('processing', `Processing on GPU${'.'.repeat(dots)}`);

          if (job.status === 'done') {
            clearInterval(interval);
            resolve(job);
          } else if (job.status === 'error') {
            clearInterval(interval);
            reject(new Error(job.error || 'Processing failed on engine.'));
          }
        } catch (err) {
          clearInterval(interval);
          reject(err);
        }
      }, POLL_INTERVAL_MS);
    });
  },

  /* ── Download ────────────────────────────────────────────────── */

  getDownloadUrl(jobId) {
    return `${API_BASE}/voice/download/${jobId}`;
  },

  async downloadOutput(jobId, filename = 'vocalis_output.wav') {
    const res = await fetch(this.getDownloadUrl(jobId));
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    const blob = await res.blob();
    const buffer = await blob.arrayBuffer();

    // Check if we are running inside Tauri
    if (window.__TAURI_INTERNALS__) {
      try {
        const { save } = window.__TAURI__.dialog;
        const { writeFile } = window.__TAURI__.fs;
        
        const savePath = await save({
          filters: [{ name: 'Audio', extensions: ['wav'] }],
          defaultPath: filename,
        });

        if (savePath) {
          // If the user didn't cancel the dialog, save the file
          await writeFile(savePath, new Uint8Array(buffer));
          console.log(`Saved to ${savePath}`);
        }
        return;
      } catch (err) {
        console.error("Tauri save failed:", err);
        // Fall through to browser download if Tauri save fails
      }
    }

    // Fallback for development in browser
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};
