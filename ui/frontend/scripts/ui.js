/**
 * ui.js — UI helpers: waveform renderer, log system, drag-drop, mode switching
 */

/* ── Logger ───────────────────────────────────────────────────────── */

const Log = {
  _box: null,
  _ts() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}`;
  },
  _write(msg, cls) {
    if (!this._box) this._box = document.getElementById('logBox');
    const line = document.createElement('p');
    line.className = `log-line ${cls}`;
    line.textContent = `[${this._ts()}] ${msg}`;
    this._box.appendChild(line);
    this._box.scrollTop = this._box.scrollHeight;
  },
  info(msg)    { this._write(msg, 'log-info'); },
  success(msg) { this._write(msg, 'log-success'); },
  error(msg)   { this._write(msg, 'log-error'); },
  warn(msg)    { this._write(msg, 'log-warn'); },
};

/* ── Waveform Renderer ────────────────────────────────────────────── */

const Waveform = {
  async draw(audioFile) {
    const canvas = document.getElementById('waveformCanvas');
    const ctx = canvas.getContext('2d');
    const container = document.getElementById('waveformContainer');

    canvas.width = container.clientWidth - 24;
    canvas.height = 80;

    // Decode audio into float32 samples
    const arrayBuffer = await audioFile.arrayBuffer();
    let audioCtx;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const decoded = await audioCtx.decodeAudioData(arrayBuffer);
      const data = decoded.getChannelData(0);

      const W = canvas.width;
      const H = canvas.height;
      const step = Math.ceil(data.length / W);
      const mid = H / 2;

      ctx.clearRect(0, 0, W, H);

      // Draw centre line
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(W, mid);
      ctx.stroke();

      // Gradient fill
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, '#a78bfa');
      grad.addColorStop(1, '#38bdf8');

      ctx.fillStyle = grad;

      for (let x = 0; x < W; x++) {
        let min = 1, max = -1;
        for (let i = 0; i < step; i++) {
          const v = data[x * step + i] || 0;
          if (v < min) min = v;
          if (v > max) max = v;
        }
        const yTop = mid - (max * mid * 0.9);
        const yBot = mid - (min * mid * 0.9);
        ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
      }

      audioCtx.close();
    } catch (e) {
      Log.warn('Waveform render skipped (unsupported format for preview).');
      if (audioCtx) audioCtx.close();
    }

    container.classList.remove('hidden');
  },

  clear() {
    const canvas = document.getElementById('waveformCanvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    document.getElementById('waveformContainer').classList.add('hidden');
  },
};

/* ── Status Panel Updater ─────────────────────────────────────────── */

const StatusPanel = {
  set(key, value, cls = '') {
    const el = document.getElementById(`${key}Status`);
    if (!el) return;
    el.textContent = value;
    el.className = `status-val ${cls}`;
  },
};

/* ── GPU Badge ────────────────────────────────────────────────────── */

const GpuBadge = {
  set(label, ok) {
    document.getElementById('gpuLabel').textContent = label;
    const dot = document.querySelector('.gpu-dot');
    dot.className = `gpu-dot ${ok ? 'ok' : 'error'}`;
  },
};

/* ── Progress ─────────────────────────────────────────────────────── */

const Progress = {
  show(label = 'Processing...') {
    const c = document.getElementById('progressContainer');
    const fill = document.getElementById('progressFill');
    const lbl = document.getElementById('progressLabel');
    c.classList.remove('hidden');
    lbl.textContent = label;
    // Indeterminate animation — fill cycles 0→90→0
    fill.style.width = '0%';
    this._anim = setInterval(() => {
      const current = parseFloat(fill.style.width) || 0;
      fill.style.width = current < 90 ? `${current + 2}%` : '10%';
    }, 80);
  },
  updateLabel(label) {
    const lbl = document.getElementById('progressLabel');
    if (lbl) lbl.textContent = label;
  },
  hide() {
    clearInterval(this._anim);
    document.getElementById('progressFill').style.width = '100%';
    setTimeout(() => {
      document.getElementById('progressContainer').classList.add('hidden');
      document.getElementById('progressFill').style.width = '0%';
    }, 400);
  },
};

/* ── Drag and Drop Setup ──────────────────────────────────────────── */

function setupDropZone(zoneId, inputId, onFile) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);

  zone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    input.click();
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); });

  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  });
}

/* ── File Size Formatter ──────────────────────────────────────────── */

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
