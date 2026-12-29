// The timer beep and callouts. Everything goes to two places: the speaker, and the recording.
(function () {
  const SH = window.SH, clips = {}; let ctx, live, rec;
  SH.sound = {
    async init() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        live = ctx.createGain(); live.connect(ctx.destination); rec = ctx.createMediaStreamDestination();
        // Keeps the recording's audio track running through silence.
        const hush = ctx.createConstantSource(), g = ctx.createGain(); g.gain.value = 0; hush.connect(g).connect(rec); hush.start();
        this.ready = Promise.all(['alpha', 'mike', 'noshoot', 'ready', 'standby', 'complete'].map(async (n) => { try { clips[n] = await ctx.decodeAudioData(await (await fetch('audio/' + n + '.mp3')).arrayBuffer()); } catch (e) {} }));
      }
      if (ctx.state !== 'running') await ctx.resume();
      await this.ready;
    },
    stream: () => rec.stream,
    say(n, o) {
      const b = clips[n]; if (!b) return 0;
      const s = ctx.createBufferSource(); s.buffer = b;
      if (!o || o.live !== false) s.connect(live);
      if (!o || o.rec !== false) s.connect(rec);
      s.start(); return b.duration;
    },
    // Returns the moment the beep is actually heard, on the performance.now() clock.
    beep(hz, len) {
      const t = ctx.currentTime + 0.03, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = hz || 2300; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.004); g.gain.setValueAtTime(0.35, t + (len || 0.35)); g.gain.linearRampToValueAtTime(0, t + (len || 0.35) + 0.02);
      o.connect(g); g.connect(live); g.connect(rec); o.start(t); o.stop(t + (len || 0.35) + 0.05);
      return performance.now() + (0.03 + (ctx.outputLatency || ctx.baseLatency || 0)) * 1000;
    },
  };
})();
