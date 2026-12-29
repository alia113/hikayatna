const CANDIDATES = [
  'audio/mp4',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/aac',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

export function pickMime() {
  if (!window.MediaRecorder) return '';
  for (const m of CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {}
  }
  return '';
}

export const canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

export class Recorder {
  constructor() {
    this.rec = null;
    this.stream = null;
    this.chunks = [];
    this.startedAt = 0;
    this.ctx = null;
    this.analyser = null;
    this.timer = null;
  }

  async start({ onTick, onLevel, maxSeconds = 180 } = {}) {
    const mime = pickMime();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    } catch (e) { this.analyser = null; }

    this.chunks = [];
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.rec.start(1000);
    this.startedAt = Date.now();

    this.timer = setInterval(() => {
      const secs = this.seconds();
      if (onTick) onTick(secs);
      if (this.analyser && onLevel) {
        const buf = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2));
      }
      if (secs >= maxSeconds) this.stop();
    }, 100);
  }

  seconds() { return (Date.now() - this.startedAt) / 1000; }

  stop() {
    return new Promise((resolve) => {
      const done = () => {
        const mime = (this.rec && this.rec.mimeType) || pickMime() || 'audio/mp4';
        const blob = new Blob(this.chunks, { type: mime });
        const duration = Math.round(this.seconds());
        this.cleanup();
        resolve({ blob, mime, duration });
      };
      if (this.rec && this.rec.state !== 'inactive') {
        this.rec.onstop = done;
        this.rec.stop();
      } else {
        done();
      }
    });
  }

  cleanup() {
    clearInterval(this.timer); this.timer = null;
    if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; }
    if (this.ctx) { try { this.ctx.close(); } catch (e) {} this.ctx = null; }
  }
}
