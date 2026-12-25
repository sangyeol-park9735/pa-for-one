// Keeps listening in short recordings that overlap, so words at the edges are not lost.
export class Listener {
  constructor({ onClip, onLevel, clipMs = 11000, overlapMs = 1500, quiet = 0.012 }) {
    Object.assign(this, { onClip, onLevel, clipMs, overlapMs, quiet, live: false, paused: false, takes: new Set() });
  }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    this.ctx = new AudioContext();
    const meter = this.ctx.createAnalyser();
    meter.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(meter);
    const buf = new Float32Array(meter.fftSize);
    this.live = true;
    this.meter = setInterval(() => {
      meter.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length);
      this.takes.forEach((t) => { t.peak = Math.max(t.peak, rms); });
      this.onLevel?.(rms, performance.now());
    }, 100);
    this.take();
    this.loop = setInterval(() => this.take(), this.clipMs - this.overlapMs);
  }
  take() {
    if (!this.live || this.paused) return;
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(this.stream, type ? { mimeType: type } : undefined);
    const take = { rec, peak: 0, drop: false };
    const parts = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = () => {
      this.takes.delete(take);
      // A silent clip is thrown away here. It is never uploaded.
      if (!take.drop && take.peak >= this.quiet) this.onClip(new Blob(parts, { type: (rec.mimeType || "audio/webm").split(";")[0] }));
    };
    this.takes.add(take);
    rec.start();
    setTimeout(() => rec.state !== "inactive" && rec.stop(), this.clipMs);
  }
  pause() { this.paused = true; this.takes.forEach((t) => t.rec.state !== "inactive" && t.rec.stop()); }
  resume() { if (this.paused) { this.paused = false; this.take(); } }
  stop() {
    this.live = false;
    clearInterval(this.loop); clearInterval(this.meter);
    this.takes.forEach((t) => { t.drop = true; if (t.rec.state !== "inactive") t.rec.stop(); });
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
  }
}
