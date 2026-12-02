const EN_MAP = {
  'Темпо!': 'Tempo!',
  'Работа!': 'Work!',
  'Нормално!': 'Normal!',
  'Приготви се': 'Get ready',
  'Почивка': 'Rest',
  'Край на тренировката': 'Workout complete',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.voiceEnabled = true;
    this.selectedVoice = null;
    this.preferredVoiceURI = localStorage.getItem('boxing_timer_voice') || '';
    this.onVoicesLoaded = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        const filtered = this.getCleanVoices();
        if (!filtered.length) return;

        const savedVoice = this.preferredVoiceURI
          ? filtered.find((v) => v.voiceURI === this.preferredVoiceURI)
          : null;

        this.selectedVoice =
          savedVoice ||
          filtered.find((v) => v.name.toLowerCase().includes('yuri')) ||
          filtered.find((v) => v.lang.toLowerCase().startsWith('ru')) ||
          filtered[0];

        if (this.onVoicesLoaded) {
          this.onVoicesLoaded(filtered, this.selectedVoice);
        }
      };

      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  // Връща само 2 чисти опции: глас за кирилица (Yuri/RU) и 1 английски (Daniel)
  getCleanVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const all = window.speechSynthesis.getVoices();
    if (!all.length) return [];

    const result = [];

    // 1. Глас за кирилица (приоритет за Yuri)
    const cyrillicVoice =
      all.find((v) => v.name.toLowerCase().includes('yuri')) ||
      all.find((v) => v.lang.toLowerCase().startsWith('ru'));

    if (cyrillicVoice) {
      result.push(cyrillicVoice);
    }

    // 2. Един английски мъжки глас (Daniel)
    const englishVoice =
      all.find((v) => v.name.toLowerCase().includes('daniel')) ||
      all.find((v) => v.lang.toLowerCase() === 'en-gb') ||
      all.find((v) => v.lang.toLowerCase() === 'en-us');

    if (englishVoice) {
      result.push(englishVoice);
    }

    return result;
  }

  setVoiceByURI(voiceURI) {
    this.preferredVoiceURI = voiceURI;
    localStorage.setItem('boxing_timer_voice', voiceURI);
    const found = this.getCleanVoices().find((v) => v.voiceURI === voiceURI);
    if (found) {
      this.selectedVoice = found;
    }
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  setVoiceEnabled(enabled) {
    this.voiceEnabled = enabled;
  }

  translateIfEnglish(text) {
    if (!this.selectedVoice || !this.selectedVoice.lang.toLowerCase().startsWith('en')) {
      return text;
    }
    let translated = text;
    for (const [bg, en] of Object.entries(EN_MAP)) {
      translated = translated.replace(bg, en);
    }
    return translated;
  }

  speak(text) {
    if (this.muted || !this.voiceEnabled || !('speechSynthesis' in window)) return;

    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    const finalPhrase = this.translateIfEnglish(text);

    setTimeout(() => {
      const utterance = new SpeechSynthesisUtterance(finalPhrase);
      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
        utterance.lang = this.selectedVoice.lang;
      }
      utterance.rate = 1.05;
      utterance.pitch = 0.95;
      utterance.volume = 1.0;

      synth.speak(utterance);
    }, 40);
  }

  playBell(strikes = 1) {
    if (this.muted) return;
    this.init();

    for (let s = 0; s < strikes; s++) {
      const startTime = this.ctx.currentTime + s * 0.35;
      const freqs = [520, 785, 1180, 1640, 2290];
      const gains = [0.45, 0.3, 0.2, 0.12, 0.08];

      freqs.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.exponentialRampToValueAtTime(gains[idx], startTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 2.2);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 2.25);
      });
    }
  }

  playTempoAlert(word = 'Темпо!') {
    if (this.muted) return;
    this.init();

    [0, 0.12].forEach((offset) => {
      const startTime = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1050, startTime);

      gain.gain.setValueAtTime(0.28, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.11);
    });

    this.speak(word);
  }

  playNormalAlert(extraText = '') {
    if (this.muted) return;
    this.init();

    const startTime = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, startTime);
    osc.frequency.exponentialRampToValueAtTime(390, startTime + 0.16);

    gain.gain.setValueAtTime(0.24, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.18);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + 0.19);

    const phrase = extraText ? `Нормално! ${extraText}` : 'Нормално!';
    this.speak(phrase);
  }

  playWarningClap() {
    if (this.muted) return;
    this.init();

    [0, 0.14, 0.28].forEach((offset) => {
      const startTime = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(950, startTime);
      osc.frequency.exponentialRampToValueAtTime(280, startTime + 0.07);

      gain.gain.setValueAtTime(0.35, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.08);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.09);
    });
  }

  playTick(high = false) {
    if (this.muted) return;
    this.init();

    const startTime = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 880 : 600, startTime);

    gain.gain.setValueAtTime(0.22, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.12);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + 0.13);
  }
}

export const soundEngine = new SoundEngine();