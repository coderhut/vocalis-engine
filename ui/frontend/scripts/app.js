/**
 * app.js — Vocalis Engine main application controller
 * Wires all UI events to API calls and manages application state.
 */

/* ── State ────────────────────────────────────────────────────────── */

const state = {
  mode: 'preset',       // 'preset' | 'mimic'
  audioFile: null,
  referenceFile: null,
  currentJobId: null,
  enhance: true,
  pitchShift: 0,
  targetGender: 'male',
  selectedModel: '',
};

/* ── DOM refs ─────────────────────────────────────────────────────── */

const $ = (id) => document.getElementById(id);

const els = {
  processBtn:       $('processBtn'),
  modelSelect:      $('modelSelect'),
  refreshModels:    $('refreshModels'),
  pitchSlider:      $('pitchSlider'),
  pitchValue:       $('pitchValue'),
  enhancerToggle:   $('enhancerToggle'),
  enhancerChain:    $('enhancerChain'),
  presetControls:   $('presetControls'),
  mimicControls:    $('mimicControls'),
  fileInfoBar:      $('fileInfoBar'),
  selectedFileName: $('selectedFileName'),
  fileMeta:         $('fileMeta'),
  clearFile:        $('clearFile'),
  mainDropZone:     $('mainDropZone'),
  outputCard:       $('outputCard'),
  downloadBtn:      $('downloadBtn'),
  processAgainBtn:  $('processAgainBtn'),
  refFileName:      $('refFileName'),
  browseBtn:        $('browseBtn'),
  audioInput:       $('audioInput'),
  mainRecordSection:$('mainRecordSection'),
  
  // Recording
  recordBtn:        $('recordBtn'),
  recordingIndicator:$('recordingIndicator'),
  recordTimer:      $('recordTimer'),
  stopRecordingBtn: $('stopRecordingBtn'),
  discardRecordingBtn:$('discardRecordingBtn'),
  
  recordRefBtn:     $('recordRefBtn'),
  recordRefIndicator:$('recordRefIndicator'),
  recordRefTimer:   $('recordRefTimer'),
  stopRefBtn:       $('stopRefBtn'),
  discardRefBtn:    $('discardRefBtn'),
};

/* ── Initialise ───────────────────────────────────────────────────── */

async function init() {
  Log.info('Vocalis Engine starting...');
  setupEventListeners();
  await checkEngine();
  await loadModels();
}

/* ── Engine Health Check ──────────────────────────────────────────── */

async function checkEngine() {
  try {
    const health = await Api.getHealth();
    const gpuLabel = health.gpu || 'CPU only';
    GpuBadge.set(gpuLabel, health.cuda);
    StatusPanel.set('server', 'Online', 'ok');
    StatusPanel.set('gpu', health.gpu || 'None', health.cuda ? 'ok' : 'warn');
    StatusPanel.set('cuda', health.cuda_version || 'N/A', health.cuda ? 'ok' : 'warn');
    Log.success(`Engine online | GPU: ${gpuLabel} | CUDA: ${health.cuda_version || 'N/A'}`);
  } catch (err) {
    GpuBadge.set('Engine offline', false);
    StatusPanel.set('server', 'Offline', 'error');
    Log.error(`Engine not reachable: ${err.message}`);
    Log.warn('Start the engine with: uvicorn engine.main:app --host 127.0.0.1 --port 8000');
  }
}

/* ── Load Voice Models ────────────────────────────────────────────── */

async function loadModels() {
  try {
    const { models } = await Api.listModels();
    els.modelSelect.innerHTML = '';

    if (models.length === 0) {
      els.modelSelect.innerHTML = '<option value="">No models found — add .pth files to assets/voice_models/</option>';
      Log.warn('No voice models found. Add .pth files to assets/voice_models/');
      return;
    }

    models.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      els.modelSelect.appendChild(opt);
    });

    state.selectedModel = models[0];
    Log.success(`Loaded ${models.length} voice model(s)`);
  } catch (err) {
    els.modelSelect.innerHTML = '<option value="">Could not load models</option>';
    Log.error(`Model list failed: ${err.message}`);
  }
}

/* ── Event Listeners ──────────────────────────────────────────────── */

function setupEventListeners() {

  // Mode switcher
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  // Model select
  els.modelSelect.addEventListener('change', () => {
    state.selectedModel = els.modelSelect.value;
  });

  // Refresh models
  els.refreshModels.addEventListener('click', loadModels);

  // Pitch slider
  els.pitchSlider.addEventListener('input', () => {
    state.pitchShift = parseInt(els.pitchSlider.value, 10);
    const sign = state.pitchShift > 0 ? '+' : '';
    els.pitchValue.textContent = `${sign}${state.pitchShift} st`;
  });

  // Gender toggle
  document.querySelectorAll('.gender-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.gender-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.targetGender = btn.dataset.gender;
      StatusPanel.set('mode', `Preset · ${state.targetGender}`);
    });
  });

  // Enhancer toggle
  els.enhancerToggle.addEventListener('change', () => {
    state.enhance = els.enhancerToggle.checked;
    els.enhancerChain.classList.toggle('disabled', !state.enhance);
    StatusPanel.set('enhancer', state.enhance ? 'On' : 'Off', state.enhance ? 'ok' : '');
    Log.info(`Studio Enhancer: ${state.enhance ? 'enabled' : 'disabled'}`);
  });

  // Main drop zone
  setupDropZone('mainDropZone', 'audioInput', handleAudioFile);

  // Browse button
  els.browseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.audioInput.click(); });

  // Clear file
  els.clearFile.addEventListener('click', clearAudioFile);

  // Recording (Main Audio)
  els.recordBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.start('audio'); });
  els.stopRecordingBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.stop(); });
  els.discardRecordingBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.discard(); });

  // Reference drop zone (mimic mode)
  setupDropZone('referenceDropZone', 'referenceInput', handleReferenceFile);

  // Recording (Reference Audio)
  els.recordRefBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.start('reference'); });
  els.stopRefBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.stop(); });
  els.discardRefBtn.addEventListener('click', (e) => { e.stopPropagation(); Recorder.discard(); });

  // Process button
  els.processBtn.addEventListener('click', processAudio);

  // Download button
  els.downloadBtn.addEventListener('click', () => {
    if (state.currentJobId) {
      Api.downloadOutput(state.currentJobId, `vocalis_${state.mode}_output.wav`);
      Log.info('Downloading output file...');
    }
  });

  // Process again
  els.processAgainBtn.addEventListener('click', resetToReady);
}

/* ── Mode Switching ───────────────────────────────────────────────── */

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  els.presetControls.classList.toggle('hidden', mode !== 'preset');
  els.mimicControls.classList.toggle('hidden', mode !== 'mimic');
  StatusPanel.set('modeStatus', mode === 'preset' ? 'Preset' : 'Mimic');
  Log.info(`Mode switched to: ${mode === 'preset' ? 'Preset Voice' : 'Instant Mimic'}`);
  updateProcessButton();
}

/* ── Recording ────────────────────────────────────────────────────── */

const Recorder = {
  stream: null,
  mediaRecorder: null,
  chunks: [],
  timerInterval: null,
  isRecording: false,
  startTime: 0,
  targetType: null, // 'audio' | 'reference'

  async start(type) {
    if (this.isRecording) return;
    this.targetType = type;
    
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      Log.error('Microphone access denied or not found. Check Windows Privacy settings.');
      return;
    }

    this.mediaRecorder = new MediaRecorder(this.stream, { mimeType: 'audio/webm' });
    this.chunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.mediaRecorder.onstop = () => {
      this.stream.getTracks().forEach(t => t.stop());
      clearInterval(this.timerInterval);
      this.updateUI(false);

      if (this.chunks.length > 0) {
        const blob = new Blob(this.chunks, { type: 'audio/webm' });
        const file = new File([blob], `recorded_${this.targetType}_${Date.now()}.webm`, { type: 'audio/webm' });
        if (this.targetType === 'audio') {
          handleAudioFile(file);
        } else {
          handleReferenceFile(file);
        }
      }
      this.isRecording = false;
    };

    this.mediaRecorder.start();
    this.isRecording = true;
    this.startTime = Date.now();
    this.updateUI(true);

    this.timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
      const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const secs = String(elapsed % 60).padStart(2, '0');
      const timeStr = `${mins}:${secs}`;
      
      if (this.targetType === 'audio') {
        els.recordTimer.textContent = timeStr;
      } else {
        els.recordRefTimer.textContent = timeStr;
      }

      if (elapsed >= 60) {
        this.stop(); // Auto stop at 60 seconds
      }
    }, 1000);
  },

  stop() {
    if (this.isRecording && this.mediaRecorder) {
      this.mediaRecorder.stop();
    }
  },

  discard() {
    if (this.isRecording && this.mediaRecorder) {
      this.chunks = []; // clear chunks before stopping
      this.mediaRecorder.stop();
      Log.info('Recording cancelled.');
    }
  },

  updateUI(isRecording) {
    if (this.targetType === 'audio') {
      els.recordBtn.classList.toggle('hidden', isRecording);
      els.recordingIndicator.classList.toggle('hidden', !isRecording);
    } else {
      els.recordRefBtn.classList.toggle('hidden', isRecording);
      els.recordRefIndicator.classList.toggle('hidden', !isRecording);
    }
  }
};

/* ── Audio File Handling ──────────────────────────────────────────── */

async function handleAudioFile(file) {
  state.audioFile = file;
  els.selectedFileName.textContent = file.name;
  els.fileMeta.textContent = formatFileSize(file.size);
  els.fileInfoBar.classList.remove('hidden');
  els.mainDropZone.classList.add('hidden');
  els.mainRecordSection.classList.add('hidden');

  Log.info(`Audio loaded: ${file.name} (${formatFileSize(file.size)})`);
  await Waveform.draw(file);
  updateProcessButton();
}

function clearAudioFile() {
  state.audioFile = null;
  els.audioInput.value = '';
  els.fileInfoBar.classList.add('hidden');
  els.mainDropZone.classList.remove('hidden');
  els.mainRecordSection.classList.remove('hidden');
  els.outputCard.classList.add('hidden');
  Waveform.clear();
  updateProcessButton();
  Log.info('Audio file cleared.');
}

function handleReferenceFile(file) {
  state.referenceFile = file;
  els.refFileName.textContent = file.name;
  Log.info(`Reference clip loaded: ${file.name}`);
  updateProcessButton();
}

/* ── Process Button State ─────────────────────────────────────────── */

function updateProcessButton() {
  const hasAudio = !!state.audioFile;
  const hasRef   = state.mode === 'mimic' ? !!state.referenceFile : true;
  const hasModel = state.mode === 'preset' ? !!state.selectedModel : true;
  els.processBtn.disabled = !(hasAudio && hasRef && hasModel);
}

/* ── Main Processing Flow ─────────────────────────────────────────── */

async function processAudio() {
  if (!state.audioFile) return;

  els.processBtn.disabled = true;
  els.processBtn.classList.add('loading');
  els.processBtn.querySelector('.btn-text').textContent = 'Processing...';
  els.outputCard.classList.add('hidden');

  Progress.show('Uploading audio to engine...');
  Log.info(`Starting ${state.mode === 'preset' ? 'RVC preset' : 'Seed-VC mimic'} conversion...`);

  try {
    let jobResult;

    if (state.mode === 'preset') {
      const { job_id } = await Api.submitConvert({
        audioFile:    state.audioFile,
        modelName:    state.selectedModel,
        pitchShift:   state.pitchShift,
        targetGender: state.targetGender,
        enhance:      state.enhance,
      });
      state.currentJobId = job_id;
      Log.info(`Job submitted: ${job_id.substring(0, 8)}... | Model: ${state.selectedModel} | Pitch: ${state.pitchShift > 0 ? '+' : ''}${state.pitchShift}st`);
      jobResult = await Api.pollJob(job_id, (_, label) => Progress.updateLabel(label));

    } else {
      if (!state.referenceFile) throw new Error('No reference file selected for mimic mode.');
      const { job_id } = await Api.submitMimic({
        audioFile:     state.audioFile,
        referenceFile: state.referenceFile,
        enhance:       state.enhance,
      });
      state.currentJobId = job_id;
      Log.info(`Mimic job submitted: ${job_id.substring(0, 8)}...`);
      jobResult = await Api.pollJob(job_id, (_, label) => Progress.updateLabel(label));
    }

    Progress.hide();
    onSuccess(jobResult);

  } catch (err) {
    Progress.hide();
    onError(err);
  }
}

/* ── Success & Error Handlers ─────────────────────────────────────── */

function onSuccess(job) {
  els.outputCard.classList.remove('hidden');
  Log.success(`Conversion complete! Job: ${state.currentJobId.substring(0, 8)}...`);
  resetProcessButton();
}

function onError(err) {
  Log.error(`Processing failed: ${err.message}`);
  resetProcessButton();
  StatusPanel.set('server', 'Error', 'error');
  setTimeout(() => StatusPanel.set('server', 'Online', 'ok'), 3000);
}

function resetProcessButton() {
  els.processBtn.classList.remove('loading');
  els.processBtn.querySelector('.btn-text').textContent = 'Process Audio';
  updateProcessButton();
}

function resetToReady() {
  clearAudioFile();
  els.outputCard.classList.add('hidden');
  state.currentJobId = null;
}

/* ── Boot ─────────────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', init);
