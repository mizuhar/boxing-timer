import { useState, useEffect, useRef, useCallback } from 'react';
import { soundEngine } from './sound';
import './App.css';

const PRESETS = [
  { id: 'sparring', label: 'Спаринг (3:00 / 1:00 × 6)', rounds: 6, work: 180, rest: 60, prep: 10 },
  { id: 'pro', label: 'Профи (3:00 / 1:00 × 12)', rounds: 12, work: 180, rest: 60, prep: 10 },
  { id: 'amateur', label: 'Аматьорски (2:00 / 1:00)', rounds: 3, work: 120, rest: 60, prep: 10 },
  { id: 'bag', label: 'Чувал 20/10 (3:00 / 1:00)', rounds: 6, work: 180, rest: 60, prep: 10, tempo: true, combos: true },
];

// 1-6: Глава | 7-12: Тяло
const PUNCH_MAP = {
  1: 'Ляв',
  2: 'Десен',
  3: 'Ляво кроше',
  4: 'Дясно кроше',
  5: 'Ляв ъперкът',
  6: 'Десен ъперкът',
  7: 'Ляв в тялото',
  8: 'Десен в тялото',
  9: 'Ляво кроше в тялото',
  10: 'Дясно кроше в тялото',
  11: 'Ляв ъперкът в тялото',
  12: 'Десен ъперкът в тялото',
};

const DEFAULT_COMBOS = [
  { code: '1 - 2', desc: 'Ляв – Десен' },
  { code: '1 - 1 - 2', desc: 'Ляв – Ляв – Десен' },
  { code: '1 - 2 - 3', desc: 'Ляв – Десен – Ляво кроше' },
  { code: '1 - 2 - 3 - 2', desc: 'Ляв – Десен – Ляво кроше – Десен' },
  { code: '1 - 2 - 9', desc: 'Ляв – Десен – Ляво кроше в тялото' },
  { code: '1 - 8 - 3 - 2', desc: 'Ляв – Десен в тялото – Ляво кроше – Десен' },
  { code: '1 - 2 - 5 - 2', desc: 'Ляв – Десен – Ляв ъперкът – Десен' },
  { code: '7 - 2 - 3', desc: 'Ляв в тялото – Десен – Ляво кроше' },
  { code: '1 - 2 - 9 - 3', desc: 'Ляв – Десен – Ляво кроше в тялото – Ляво кроше' },
  { code: '1 - 6 - 3 - 2', desc: 'Ляв – Десен ъперкът – Ляво кроше – Десен' },
];

function comboToWords(code, separator = ', ') {
  const parts = code
    .split(/[\s,-]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((token) => PUNCH_MAP[token] || token).join(separator);
}

function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  // Основни настройки
  const [totalRounds, setTotalRounds] = useState(6);
  const [workDuration, setWorkDuration] = useState(180);
  const [restDuration, setRestDuration] = useState(60);
  const [prepDuration, setPrepDuration] = useState(10);
  const [muted, setMuted] = useState(false);

  // Настройки за 20/10 интервали и гласови команди
  const [tempoMode, setTempoMode] = useState(true);
  const [tempoWord, setTempoWord] = useState('Темпо!'); // 'Темпо!' | 'Работа!'
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(
    () => localStorage.getItem('boxing_timer_voice') || ''
  );

  // Настройки за комбинации
  const [combosEnabled, setCombosEnabled] = useState(true);
  const [combos, setCombos] = useState(() => {
    try {
      const saved = localStorage.getItem('boxing_timer_combos_v2');
      return saved ? JSON.parse(saved) : DEFAULT_COMBOS;
    } catch {
      return DEFAULT_COMBOS;
    }
  });
  const [activeCombo, setActiveCombo] = useState(DEFAULT_COMBOS[0]);
  const [newComboCode, setNewComboCode] = useState('');
  const [newComboDesc, setNewComboDesc] = useState('');

  // Състояние на таймера
  const [phase, setPhase] = useState('idle');
  const [currentRound, setCurrentRound] = useState(1);
  const [timeLeft, setTimeLeft] = useState(10);
  const [isRunning, setIsRunning] = useState(false);

  const wakeLockRef = useRef(null);
  const activeComboRef = useRef(activeCombo);
  activeComboRef.current = activeCombo;

  useEffect(() => {
    localStorage.setItem('boxing_timer_combos_v2', JSON.stringify(combos));
  }, [combos]);

  // Синхронизиране на системните гласове
  useEffect(() => {
    const syncVoices = (list, current) => {
      setVoices(list);
      if (current && !list.some((v) => v.voiceURI === selectedVoiceURI)) {
        setSelectedVoiceURI(current.voiceURI);
      }
    };

    soundEngine.onVoicesLoaded = syncVoices;
    const initial = soundEngine.getCleanVoices();
    if (initial.length) {
      syncVoices(initial, soundEngine.selectedVoice);
    }

    return () => {
      soundEngine.onVoicesLoaded = null;
    };
  }, [selectedVoiceURI]);

  // Wake Lock за екрана
  useEffect(() => {
    const requestWakeLock = async () => {
      if ('wakeLock' in navigator && isRunning) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch {
          // Игнорираме при отказ от браузъра
        }
      } else if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
    requestWakeLock();
    return () => {
      if (wakeLockRef.current) wakeLockRef.current.release().catch(() => {});
    };
  }, [isRunning]);

  useEffect(() => {
    if (phase === 'idle') {
      setTimeLeft(prepDuration > 0 ? prepDuration : workDuration);
    }
  }, [prepDuration, workDuration, phase]);

  const handleVoiceChange = (e) => {
    const uri = e.target.value;
    setSelectedVoiceURI(uri);
    soundEngine.setVoiceByURI(uri);
    soundEngine.speak(tempoWord);
  };

  // Избира следваща комбинация и я преобразува в имена на удари за гласа
  const pickNextCombo = useCallback(
    (announce = false, prefix = '') => {
      if (!combosEnabled || combos.length === 0) {
        if (announce && prefix) soundEngine.speak(prefix);
        return null;
      }
      const currentCode = activeComboRef.current?.code;
      const pool = combos.length > 1 ? combos.filter((c) => c.code !== currentCode) : combos;
      const chosen = pool[Math.floor(Math.random() * pool.length)];

      activeComboRef.current = chosen;
      setActiveCombo(chosen);

      const spokenCombo = comboToWords(chosen.code, ', ');
      if (announce) {
        soundEngine.speak(prefix ? `${prefix} ${spokenCombo}` : spokenCombo);
      }
      return spokenCombo;
    },
    [combosEnabled, combos]
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    soundEngine.setVoiceEnabled(next);
  };

  const applyPreset = (preset) => {
    setIsRunning(false);
    setPhase('idle');
    setCurrentRound(1);
    setTotalRounds(preset.rounds);
    setWorkDuration(preset.work);
    setRestDuration(preset.rest);
    setPrepDuration(preset.prep);
    if (typeof preset.tempo === 'boolean') setTempoMode(preset.tempo);
    if (typeof preset.combos === 'boolean') setCombosEnabled(preset.combos);
  };

  const handleStartPause = () => {
    soundEngine.init();

    if (phase === 'idle' || phase === 'finished') {
      setCurrentRound(1);
      if (prepDuration > 0) {
        setPhase('prep');
        setTimeLeft(prepDuration);
        soundEngine.speak('Приготви се');
      } else {
        setPhase('work');
        setTimeLeft(workDuration);
        soundEngine.playBell(1);
        setTimeout(() => pickNextCombo(true), 450);
      }
      setIsRunning(true);
      return;
    }

    setIsRunning((prev) => !prev);
  };

  const handleReset = () => {
    setIsRunning(false);
    setPhase('idle');
    setCurrentRound(1);
    setTimeLeft(prepDuration > 0 ? prepDuration : workDuration);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };

  const advancePhase = useCallback(() => {
    if (phase === 'prep') {
      setPhase('work');
      setTimeLeft(workDuration);
      soundEngine.playBell(1);
      setTimeout(() => pickNextCombo(true), 450);
    } else if (phase === 'work') {
      if (currentRound >= totalRounds) {
        setPhase('finished');
        setIsRunning(false);
        setTimeLeft(0);
        soundEngine.playBell(3);
        setTimeout(() => soundEngine.speak('Край на тренировката'), 900);
      } else {
        setPhase('rest');
        setTimeLeft(restDuration);
        soundEngine.playBell(2);
        setTimeout(() => soundEngine.speak('Почивка'), 750);
      }
    } else if (phase === 'rest') {
      setCurrentRound((r) => r + 1);
      setPhase('work');
      setTimeLeft(workDuration);
      soundEngine.playBell(1);
      setTimeout(() => pickNextCombo(true), 450);
    }
  }, [phase, currentRound, totalRounds, workDuration, restDuration, pickNextCombo]);

  // 1. Само отброява секундите
  useEffect(() => {
    if (!isRunning) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [isRunning]);

  // 2. Реагира еднократно на всяка промяна на секундата
  useEffect(() => {
    if (!isRunning) return;

    if (timeLeft === 0) {
      advancePhase();
      return;
    }

    if (phase === 'work') {
      const elapsed = workDuration - timeLeft;

      if (tempoMode) {
        if (elapsed > 0 && elapsed % 30 === 0) {
          const nextComboSpoken = pickNextCombo(false);
          soundEngine.playNormalAlert(nextComboSpoken || '');
        }
        if (elapsed % 30 === 20) {
          soundEngine.playTempoAlert(tempoWord);
        }
      } else {
        if (elapsed > 0 && elapsed % 20 === 0) {
          pickNextCombo(true);
        }
      }
    }

    if (timeLeft > 0 && timeLeft <= 3) {
      soundEngine.playTick(false);
    }
  }, [timeLeft, isRunning, phase, workDuration, tempoMode, tempoWord, advancePhase, pickNextCombo]);

  const elapsedInRound = phase === 'work' ? workDuration - timeLeft : 0;
  const secInBlock = elapsedInRound % 30;
  const isTempoBurst = phase === 'work' && tempoMode && secInBlock >= 20 && timeLeft > 0;
  const blockRemaining = 30 - secInBlock;

  const phaseLabel = {
    idle: 'ГОТОВ ЗА СТАРТ',
    prep: 'ПОДГОТОВКА',
    work: isTempoBurst ? `🔥 ${tempoWord.toUpperCase()} (${blockRemaining} СЕК)` : 'РУНД — БОЙ!',
    rest: 'ПОЧИВКА',
    finished: 'ТРЕНИРОВКАТА ПРИКЛЮЧИ',
  }[phase];

  const handleAddCombo = (e) => {
    e.preventDefault();
    const cleanedCode = newComboCode.trim();
    if (!cleanedCode) return;

    const autoDesc = comboToWords(cleanedCode, ' – ');
    setCombos((prev) => [
      ...prev,
      {
        code: cleanedCode,
        desc: newComboDesc.trim() || autoDesc,
      },
    ]);
    setNewComboCode('');
    setNewComboDesc('');
  };

  const handleRemoveCombo = (idx) => {
    setCombos((prev) => prev.filter((_, i) => i !== idx));
  };

  const adjustValue = (setter, delta, min, max) => {
    setter((prev) => Math.min(max, Math.max(min, prev + delta)));
  };

  return (
    <div className={`app-shell phase-${phase} ${isTempoBurst ? 'phase-tempo' : ''}`}>
      <header className="top-bar">
        <span className="brand">🥊 BOXING TIMER</span>
        <div className="top-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              soundEngine.init();
              soundEngine.playTempoAlert(tempoWord);
            }}
            title="Тест на сигнала за темпо"
          >
            🔥 Тест
          </button>
          <button
            type="button"
            className={`icon-btn ${!voiceEnabled ? 'muted' : ''}`}
            onClick={toggleVoice}
          >
            {voiceEnabled ? '🗣️ Глас' : '🤐 Без глас'}
          </button>
          <button
            type="button"
            className={`icon-btn ${muted ? 'muted' : ''}`}
            onClick={toggleMute}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      {/* Основен дисплей */}
      <main className="timer-card">
        <div className="round-indicator">
          {phase === 'finished'
            ? `Завършени ${totalRounds} рунда`
            : `РУНД ${currentRound} / ${totalRounds}`}
        </div>

        <div className="phase-badge">{phaseLabel}</div>

        <div className="clock-display">{formatTime(timeLeft)}</div>

        {/* Визуална лента за 30-секундния цикъл */}
        {tempoMode && phase === 'work' && (
          <div className="tempo-bar-wrap">
            <div className="tempo-bar-labels">
              <span>20 сек ритъм</span>
              <span className={isTempoBurst ? 'tempo-active-text' : ''}>
                10 сек {tempoWord.toUpperCase()}
              </span>
            </div>
            <div className="tempo-track">
              <div
                className={`tempo-fill ${isTempoBurst ? 'burst' : ''}`}
                style={{ width: `${(secInBlock / 30) * 100}%` }}
              />
              <div className="tempo-marker" title="Начало на 10-сек Темпо" />
            </div>
          </div>
        )}

        {/* Активна боксова комбинация */}
        {combosEnabled && activeCombo && (phase === 'work' || phase === 'prep' || phase === 'idle') && (
          <div className="combo-callout">
            <div className="combo-callout-header">
              <span>КОМБИНАЦИЯ</span>
              <button
                type="button"
                className="btn-next-combo"
                onClick={() => pickNextCombo(true)}
              >
                ↻ Следваща
              </button>
            </div>
            <div className="combo-code">{activeCombo.code}</div>
            <div className="combo-desc">{activeCombo.desc}</div>
          </div>
        )}

        <div className="main-controls">
          <button
            type="button"
            className={`btn-main ${isRunning ? 'btn-pause' : 'btn-start'}`}
            onClick={handleStartPause}
          >
            {isRunning ? '⏸ ПАУЗА' : phase === 'idle' || phase === 'finished' ? '▶ СТАРТ' : '▶ ПРОДЪЛЖИ'}
          </button>

          <button
            type="button"
            className="btn-reset"
            onClick={handleReset}
            disabled={phase === 'idle' && !isRunning}
          >
            ↺ НУЛИРАЙ
          </button>
        </div>
      </main>

      {/* Настройки на 20/10 интервал и глас */}
      <section className="panel">
        <h3>Интервали и гласови команди</h3>
        <div className="feature-toggles">
          <label className="switch-row">
            <input
              type="checkbox"
              checked={tempoMode}
              onChange={(e) => setTempoMode(e.target.checked)}
            />
            <span>
              Режим <strong>20 + 10 сек</strong> (20 сек нормално + 10 сек ускорение)
            </span>
          </label>

          {tempoMode && (
            <div className="word-selector">
              <span>Команда при ускорение:</span>
              <button
                type="button"
                className={tempoWord === 'Темпо!' ? 'active' : ''}
                onClick={() => setTempoWord('Темпо!')}
              >
                „Темпо!“
              </button>
              <button
                type="button"
                className={tempoWord === 'Работа!' ? 'active' : ''}
                onClick={() => setTempoWord('Работа!')}
              >
                „Работа!“
              </button>
            </div>
          )}

          <label className="switch-row">
            <input
              type="checkbox"
              checked={combosEnabled}
              onChange={(e) => setCombosEnabled(e.target.checked)}
            />
            <span>
              Обявявай комбинации ({tempoMode ? 'на всеки 30 сек за 20-те сек' : 'на всеки 20 сек'})
            </span>
          </label>

          {voiceEnabled && voices.length > 0 && (
            <div className="voice-selector-row">
              <label htmlFor="voice-select">Глас на треньора:</label>
              <select
                id="voice-select"
                value={selectedVoiceURI}
                onChange={handleVoiceChange}
              >
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {/* Управление на комбинациите */}
      {combosEnabled && (
        <section className="panel">
          <h3>
            Глава: 1=Ляв, 2=Десен, 3=Л.кроше, 4=Д.кроше, 5=Л.ъперкът, 6=Д.ъперкът
            <br />
            Тяло: 7=Ляв, 8=Десен, 9=Л.кроше, 10=Д.кроше, 11=Л.ъперкът, 12=Д.ъперкът
          </h3>

          <div className="combos-tags">
            {combos.map((c, idx) => (
              <div
                key={`${c.code}-${idx}`}
                className={`combo-pill ${activeCombo?.code === c.code ? 'active' : ''}`}
                onClick={() => {
                  setActiveCombo(c);
                  soundEngine.init();
                  soundEngine.speak(comboToWords(c.code, ', '));
                }}
              >
                <div>
                  <strong>{c.code}</strong>
                  <small>{c.desc}</small>
                </div>
                {combos.length > 1 && (
                  <button
                    type="button"
                    className="pill-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveCombo(idx);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCombo} className="add-combo-form">
            <input
              type="text"
              placeholder="Напр. 1 - 2 - 9 - 2"
              value={newComboCode}
              onChange={(e) => setNewComboCode(e.target.value)}
            />
            <input
              type="text"
              placeholder="Описание (по избор)"
              value={newComboDesc}
              onChange={(e) => setNewComboDesc(e.target.value)}
            />
            <button type="submit" className="btn-add">
              + Добави
            </button>
          </form>
        </section>
      )}

      {/* Бързи режими */}
      <section className="panel">
        <h3>Бързи режими</h3>
        <div className="presets-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="preset-btn"
              onClick={() => applyPreset(p)}
              disabled={isRunning}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {/* Ръчни настройки */}
      <section className="panel settings-grid">
        <div className="setting-box">
          <span className="setting-title">Рундове</span>
          <div className="stepper">
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setTotalRounds, -1, 1, 20)}>−</button>
            <strong>{totalRounds}</strong>
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setTotalRounds, 1, 1, 20)}>+</button>
          </div>
        </div>

        <div className="setting-box">
          <span className="setting-title">Време на рунд</span>
          <div className="stepper">
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setWorkDuration, -30, 30, 600)}>−</button>
            <strong>{formatTime(workDuration)}</strong>
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setWorkDuration, 30, 30, 600)}>+</button>
          </div>
        </div>

        <div className="setting-box">
          <span className="setting-title">Почивка</span>
          <div className="stepper">
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setRestDuration, -10, 10, 300)}>−</button>
            <strong>{formatTime(restDuration)}</strong>
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setRestDuration, 10, 10, 300)}>+</button>
          </div>
        </div>

        <div className="setting-box">
          <span className="setting-title">Подготовка</span>
          <div className="stepper">
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setPrepDuration, -5, 0, 60)}>−</button>
            <strong>{prepDuration} сек</strong>
            <button type="button" disabled={isRunning} onClick={() => adjustValue(setPrepDuration, 5, 0, 60)}>+</button>
          </div>
        </div>
      </section>
    </div>
  );
}