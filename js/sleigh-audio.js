// Pedos sintetizados con WebAudio (sin ficheros): diente de sierra grave + ruido filtrado, con "aleteo"
// (modulación de volumen a 20-40 Hz) y caída de tono. Sirve para la pantalla y para el móvil.
export function createFartAudio({ volume = 0.5 } = {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  let noiseBuf = null;

  const noise = () => {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  };

  // size: 0 (pedete) … 1 (traca). pan: -1 izquierda … 1 derecha.
  function fart({ size = Math.random(), pan = 0 } = {}) {
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.01;
    const dur = 0.18 + size * 0.5 + Math.random() * 0.12;
    const f0 = 150 - size * 75 + Math.random() * 30;

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
    out.gain.setValueAtTime(0.9, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const flutter = ctx.createGain(); // aleteo
    flutter.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(22 + Math.random() * 18, t);
    lfo.frequency.linearRampToValueAtTime(14 + Math.random() * 8, t + dur);
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.45;
    lfo.connect(lfoAmt).connect(flutter.gain);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * (0.55 + Math.random() * 0.2), t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700 + size * 300, t);
    lp.frequency.exponentialRampToValueAtTime(250, t + dur);
    lp.Q.value = 6;

    const src = ctx.createBufferSource();
    src.buffer = noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 180 + Math.random() * 120;
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.6;

    osc.connect(lp).connect(flutter);
    src.connect(bp).connect(nGain).connect(flutter);
    let tail = flutter.connect(out);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      tail = tail.connect(p);
    }
    tail.connect(master);
    [osc, lfo, src].forEach((n) => { n.start(t); n.stop(t + dur + 0.05); });
  }

  // Pedo sostenido: suena mientras se mantiene pulsado. Devuelve { stop() } (cola con caída de tono).
  function fartStart({ size = Math.random(), pan = 0 } = {}) {
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.005;
    const f0 = 130 - size * 60 + Math.random() * 25;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.85, t + 0.03);
    const flutter = ctx.createGain();
    flutter.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 18 + Math.random() * 16;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.45;
    lfo.connect(lfoAmt).connect(flutter.gain);
    const wob = ctx.createOscillator(); // el tono "baila" mientras dura
    wob.frequency.value = 2 + Math.random() * 3;
    const wobAmt = ctx.createGain();
    wobAmt.gain.value = f0 * 0.18;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t);
    wob.connect(wobAmt).connect(osc.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650 + size * 250;
    lp.Q.value = 6;
    const src = ctx.createBufferSource();
    src.buffer = noise();
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 170 + Math.random() * 120;
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.6;
    osc.connect(lp).connect(flutter);
    src.connect(bp).connect(nGain).connect(flutter);
    let tail = flutter.connect(out);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      tail = tail.connect(p);
    }
    tail.connect(master);
    const nodes = [osc, lfo, wob, src];
    nodes.forEach((n) => n.start(t));
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      const e = ctx.currentTime;
      osc.frequency.cancelScheduledValues(e);
      osc.frequency.setValueAtTime(osc.frequency.value, e);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f0 * 0.5), e + 0.18);
      out.gain.cancelScheduledValues(e);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), e);
      out.gain.exponentialRampToValueAtTime(0.0001, e + 0.18);
      nodes.forEach((n) => n.stop(e + 0.22));
    };
    setTimeout(stop, 4000); // nunca se queda sonando
    return { stop };
  }

  // golpe sordo + crujido para los choques
  function crash({ pan = 0 } = {}) {
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.01;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    const src = ctx.createBufferSource();
    src.buffer = noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 1500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    let a = o.connect(g);
    let b = src.connect(bp).connect(ng);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      a.connect(p); b.connect(p);
      a = b = p;
    }
    a.connect(master);
    if (b !== a) b.connect(master);
    o.start(t); o.stop(t + 0.45);
    src.start(t); src.stop(t + 0.5);
  }

  return { fart, fartStart, crash, resume: () => ctx.state === 'suspended' && ctx.resume(), ctx };
}
