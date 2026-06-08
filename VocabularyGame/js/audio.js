/* ============================================================
   audio.js  ·  [AUDIO LAYER]
   Pronunciation (SpeechSynthesis) + WebAudio sound effects +
   random spoken encouragement. No external libraries.
   ============================================================ */
const Audio2 = (() => {
  let ctx = null;
  const ensure = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){} }
    return ctx;
  };
  // Short synthesised tone used to build chords/cues.
  function tone(freq, start, dur, type = "sine", vol = 0.2) {
    const c = ensure(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, c.currentTime + start);
    g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + start); o.stop(c.currentTime + start + dur);
  }
  return {
    // Pronunciation replay — call any time to repeat the word.
    speak(w) {
      if (!('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(w);
      u.lang = 'en-US'; u.rate = 0.8; u.pitch = 1.15;
      speechSynthesis.speak(u);
    },
    good() { tone(523,0,.15,"triangle"); tone(659,.12,.15,"triangle"); tone(784,.24,.25,"triangle"); }, // C-E-G
    bad()  { tone(300,0,.2,"sine",.15); tone(220,.15,.25,"sine",.15); },
    win()  { [523,659,784,1046].forEach((f,i)=>tone(f,i*.13,.3,"triangle")); }
  };
})();

// Random spoken/typed praise on correct answers.
const PRAISE = ["Great job!","Awesome!","Well done!","Super!","You got it!","Fantastic!","Brilliant!","Yay!"];
const praise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];
