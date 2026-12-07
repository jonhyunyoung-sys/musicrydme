import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Sparkles, LogOut, Music2, SlidersHorizontal } from 'lucide-react';
import {
  buildScore,
  INSTRUMENT_MAP,
  InstrumentId,
  ScheduledNote,
  SectionMode,
} from '../data/schoolRoadScore';
import { ensembleSynth } from '../audio/ensembleSynth';
import {
  getSectionBeatZeroSec,
  getSectionLeadInStartSec,
  getTextbookAudioUrl,
  TEXTBOOK_FINGERING_CHART_URL,
  TEXTBOOK_ORIG_SEC_PER_BEAT,
  textbookAudio,
  TextbookTrackMode,
  TRACK_MODE_OPTIONS,
} from '../audio/textbookAudio';
import { WeakMeasureStat } from '../services/gasClient';
import {
  ACCORDION_WHITE,
  RECORDER_FINGERING,
  SyncedInstrumentStage,
  XYLO_BARS,
} from './InstrumentDecks';
import {
  DEFAULT_THUMB_CONFIG,
  drawRecorderCenterOutCanvas,
  getRequiredRecorderSlots,
  isExactRecorderFingeringMatch,
  RECORDER_KEY_TO_SLOT,
  RECORDER_LEFT_PADS,
  RECORDER_RIGHT_PADS,
  RecorderErgonomicStage,
  RecorderJudgeFx,
  RecorderParticle,
  spawnRecorderSlotParticles,
  ThumbPositionConfig,
} from './RecorderFingeringStage';

export interface GameFinishedStats {
  score: number;
  accuracy: number;
  perfect: number;
  good: number;
  miss: number;
  maxCombo: number;
  avgOffsetMs: number;
  weakMeasures: Record<number, WeakMeasureStat>;
  totalNotes: number;
}

interface RhythmGameProps {
  instrument: InstrumentId;
  bpm: number;
  section: SectionMode;
  trackMode: TextbookTrackMode;
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  /** 곡 0박(첫 마디 1박)이 시작되는 로컬 timestamp(ms). 일제 합주 시 서버 동기 시각 */
  songZeroLocalMs: number;
  isLiveEnsemble: boolean;
  studentName: string;
  forcedNotice?: string;
  onFinish: (stats: GameFinishedStats) => void;
  onOpenSoloSettings?: () => void;
  onExit: () => void;
}

interface JudgeFx {
  text: string;
  sub?: string;
  color: string;
  lane: number;
  createdAt: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  radius: number;
}

const PERFECT_MS = 105;
const GOOD_MS = 195;
const MISS_AFTER_MS = 215;
const VISIBLE_BEATS_AHEAD = 4.2;

export const RhythmGame: React.FC<RhythmGameProps> = ({
  instrument,
  bpm,
  section,
  trackMode: initialTrackMode,
  guideMode,
  songZeroLocalMs,
  isLiveEnsemble,
  studentName,
  forcedNotice,
  onFinish,
  onOpenSoloSettings,
  onExit,
}) => {
  const meta = INSTRUMENT_MAP[instrument];
  const built = useMemo(() => buildScore(section), [section]);
  const myNotes = built.notesByInstrument[instrument];
  const secPerBeat = 60 / bpm;
  const msPerBeat = secPerBeat * 1000;
  const beatZeroSecInMp3 = useMemo(() => getSectionBeatZeroSec(section), [section]);
  const leadInStartSecInMp3 = useMemo(() => getSectionLeadInStartSec(section), [section]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [trackMode, setTrackMode] = useState<TextbookTrackMode>(initialTrackMode);
  const [audioMuted, setAudioMuted] = useState(guideMode === 'silent_self');
  const [hitSoundOn, setHitSoundOn] = useState(true);
  const [easyMode, setEasyMode] = useState(false);
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [showForcedNotice, setShowForcedNotice] = useState(Boolean(forcedNotice));

  useEffect(() => {
    if (!forcedNotice) {
      setShowForcedNotice(false);
      return;
    }
    setShowForcedNotice(true);
    const t = window.setTimeout(() => setShowForcedNotice(false), 5000);
    return () => window.clearTimeout(t);
  }, [forcedNotice]);

  // 리코더 실제 운지 관련 상태
  const isRecorder = instrument === 'recorder_high' || instrument === 'recorder_low';
  const [recorderSystem, setRecorderSystem] = useState<'german' | 'baroque'>('german');
  const [showFingeringChart, setShowFingeringChart] = useState(false);
  const [recorderLockMode, setRecorderLockMode] = useState(false);
  const [recorderHeldSlots, setRecorderHeldSlots] = useState<Set<number>>(() => new Set());
  const [thumbConfig, setThumbConfig] = useState<ThumbPositionConfig>(() => {
    try {
      const raw = localStorage.getItem('musicrydme_recorder_thumb');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ThumbPositionConfig>;
        return {
          offsetY: typeof parsed.offsetY === 'number' ? parsed.offsetY : DEFAULT_THUMB_CONFIG.offsetY,
          shiftX: typeof parsed.shiftX === 'number' ? parsed.shiftX : DEFAULT_THUMB_CONFIG.shiftX,
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_THUMB_CONFIG;
  });
  const recorderSystemRef = useRef<'german' | 'baroque'>(recorderSystem);
  const recorderLockModeRef = useRef<boolean>(recorderLockMode);
  const thumbConfigRef = useRef<ThumbPositionConfig>(thumbConfig);
  const recorderHeldRef = useRef<Set<number>>(new Set());
  const activePointersRef = useRef<Map<number, number>>(new Map());
  const activeKeysRef = useRef<Set<number>>(new Set());
  const lockedSlotsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    recorderSystemRef.current = recorderSystem;
  }, [recorderSystem]);

  useEffect(() => {
    thumbConfigRef.current = thumbConfig;
    try {
      localStorage.setItem('musicrydme_recorder_thumb', JSON.stringify(thumbConfig));
    } catch {
      // ignore
    }
  }, [thumbConfig]);

  useEffect(() => {
    recorderLockModeRef.current = recorderLockMode;
    if (!recorderLockMode) {
      lockedSlotsRef.current.clear();
      const next = new Set<number>([
        ...activePointersRef.current.values(),
        ...activeKeysRef.current.values(),
      ]);
      recorderHeldRef.current = next;
      setRecorderHeldSlots(next);
    }
  }, [recorderLockMode]);

  const [hud, setHud] = useState({
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    playMeasure: 1,
    scoreMeasure: built.measures[0]?.scoreMeasure ?? 1,
    lyricLine: built.measures[0]?.lyricLine ?? '',
    partLabel: built.measures[0]?.partLabel ?? '',
    countdown: 4 as number | null,
    progressPct: 0,
    upcomingNote: (myNotes[0] || null) as ScheduledNote | null,
    nextNote: (myNotes[1] || null) as ScheduledNote | null,
  });

  const [pressedLanes, setPressedLanes] = useState<boolean[]>(() =>
    Array(meta.laneCount).fill(false)
  );

  const stateRef = useRef({
    noteStatus: new Map<string, 'pending' | 'perfect' | 'good' | 'miss'>(),
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    offsetsMs: [] as number[],
    weakMeasures: {} as Record<number, WeakMeasureStat>,
    judgeFx: [] as JudgeFx[],
    particles: [] as Particle[],
    laneFlash: Array(meta.laneCount).fill(0) as number[],
    laneErrorFlash: Array(meta.laneCount).fill(0) as number[],
    lastEmptyHitAtMs: 0,
    lastChordHit: null as {
      hitLanes: number[];
      usedLanes: Set<number>;
      hitAtMs: number;
    } | null,
    recorderSlotFlash: Array(9).fill(0) as number[],
    recorderParticles: [] as RecorderParticle[],
    recorderJudgeFx: [] as RecorderJudgeFx[],
    finished: false,
    easyMode,
    hitSoundOn,
    audioMuted,
    currentBeat: -4,
  });

  useEffect(() => {
    stateRef.current.easyMode = easyMode;
    stateRef.current.hitSoundOn = hitSoundOn;
    stateRef.current.audioMuted = audioMuted;
    textbookAudio.setVolume(audioMuted ? 0 : 0.9);
  }, [easyMode, hitSoundOn, audioMuted]);

  // 초기화 + 교과서 MP3 재생 시작
  useEffect(() => {
    const st = stateRef.current;
    st.noteStatus.clear();
    myNotes.forEach((n) => st.noteStatus.set(n.id, 'pending'));
    st.score = 0;
    st.combo = 0;
    st.maxCombo = 0;
    st.perfect = 0;
    st.good = 0;
    st.miss = 0;
    st.offsetsMs = [];
    st.weakMeasures = {};
    st.judgeFx = [];
    st.particles = [];
    st.laneFlash = Array(meta.laneCount).fill(0);
    st.laneErrorFlash = Array(meta.laneCount).fill(0);
    st.lastEmptyHitAtMs = 0;
    st.lastChordHit = null;
    st.recorderSlotFlash = Array(9).fill(0);
    st.recorderParticles = [];
    st.recorderJudgeFx = [];
    st.finished = false;

    const url = getTextbookAudioUrl(trackMode, instrument);
    const vol = guideMode === 'silent_self' ? 0 : 0.9;

    // 현재 시점에 맞는 MP3 위치 계산
    let startSec = leadInStartSecInMp3;
    if (isLiveEnsemble) {
      const nowBeatEst = (Date.now() - songZeroLocalMs) / msPerBeat;
      startSec = Math.max(0, beatZeroSecInMp3 + nowBeatEst * TEXTBOOK_ORIG_SEC_PER_BEAT);
    }

    // 이미 클릭 이벤트에서 재생이 시작된 상태가 아니라면 시작 시도
    const el = textbookAudio.getElement();
    const alreadyPlayingSame = !el.paused && el.src === url;
    if (!alreadyPlayingSame) {
      textbookAudio.startFrom(url, startSec, bpm, vol).then((ok) => {
        setNeedsAudioTap(!ok);
      });
    } else {
      textbookAudio.setBpm(bpm);
      textbookAudio.setVolume(vol);
      setNeedsAudioTap(false);
    }

    return () => {
      textbookAudio.stop();
    };
  }, [
    beatZeroSecInMp3,
    bpm,
    guideMode,
    instrument,
    isLiveEnsemble,
    leadInStartSecInMp3,
    msPerBeat,
    myNotes,
    songZeroLocalMs,
    trackMode,
  ]);

  const handleTrackSwitch = async (nextMode: TextbookTrackMode) => {
    setTrackMode(nextMode);
    const curBeat = stateRef.current.currentBeat;
    const targetSec = Math.max(0, beatZeroSecInMp3 + curBeat * TEXTBOOK_ORIG_SEC_PER_BEAT);
    const url = getTextbookAudioUrl(nextMode, instrument);
    const ok = await textbookAudio.startFrom(url, targetSec, bpm, audioMuted ? 0 : 0.9);
    setNeedsAudioTap(!ok);
  };

  const handleManualUnlockAudio = async () => {
    ensembleSynth.ensureContext();
    const curBeat = stateRef.current.currentBeat;
    const targetSec = Math.max(0, beatZeroSecInMp3 + curBeat * TEXTBOOK_ORIG_SEC_PER_BEAT);
    const url = getTextbookAudioUrl(trackMode, instrument);
    const ok = await textbookAudio.startFrom(url, targetSec, bpm, audioMuted ? 0 : 0.9);
    if (ok) setNeedsAudioTap(false);
  };

  const recordMeasureStat = (scoreMeasure: number, isHit: boolean) => {
    const wm = stateRef.current.weakMeasures;
    if (!wm[scoreMeasure]) wm[scoreMeasure] = { hits: 0, misses: 0 };
    if (isHit) wm[scoreMeasure].hits++;
    else wm[scoreMeasure].misses++;
  };

  const spawnParticles = (lanes: number[], color: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const laneW = canvas.width / meta.laneCount;
    const cy = canvas.height * 0.88;
    for (const lane of lanes) {
      const cx = lane * laneW + laneW / 2;
      for (let i = 0; i < 12; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 4.2;
        stateRef.current.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.5,
          color,
          alpha: 1,
          radius: 2.5 + Math.random() * 3.5,
        });
      }
    }
  };

  const handleLaneHit = useCallback(
    (laneIdx: number) => {
      const st = stateRef.current;
      if (st.finished) return;
      ensembleSynth.ensureContext();
      if (needsAudioTap) {
        handleManualUnlockAudio();
      }

      setPressedLanes((prev) => {
        const next = [...prev];
        next[laneIdx] = true;
        return next;
      });
      window.setTimeout(() => {
        setPressedLanes((prev) => {
          const next = [...prev];
          next[laneIdx] = false;
          return next;
        });
      }, 115);

      const nowBeat = st.currentBeat;
      const nowPerf = performance.now();

      let bestNote: ScheduledNote | null = null;
      let bestAbsDiff = Infinity;
      let bestSignedDiff = 0;

      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        if (!st.easyMode && meta.laneCount > 1 && !note.hitLanes.includes(laneIdx)) continue;
        const diffMs = (nowBeat - note.absBeat) * msPerBeat;
        const absDiff = Math.abs(diffMs);
        if (absDiff <= GOOD_MS && absDiff < bestAbsDiff) {
          bestAbsDiff = absDiff;
          bestSignedDiff = diffMs;
          bestNote = note;
        }
      }

      if (bestNote) {
        st.laneFlash[laneIdx] = 1;
        const isPerfect = bestAbsDiff <= PERFECT_MS;
        const verdict = isPerfect ? 'perfect' : 'good';
        st.noteStatus.set(bestNote.id, verdict);
        st.offsetsMs.push(bestSignedDiff);
        st.combo += 1;
        if (st.combo > st.maxCombo) st.maxCombo = st.combo;

        // 2음 화음(아코디언·실로폰) 동시 입력 시 두 번째 손가락을 감점하지 않도록 보호
        st.lastChordHit =
          bestNote.hitLanes.length >= 2
            ? {
                hitLanes: bestNote.hitLanes,
                usedLanes: new Set([laneIdx]),
                hitAtMs: nowPerf,
              }
            : null;

        const comboBonus = Math.min(40, Math.floor(st.combo / 5) * 10);
        if (isPerfect) {
          st.perfect += 1;
          st.score += 100 + comboBonus;
        } else {
          st.good += 1;
          st.score += 60 + Math.floor(comboBonus * 0.5);
        }
        recordMeasureStat(bestNote.scoreMeasure, true);

        if (st.hitSoundOn) {
          ensembleSynth.playNote(
            instrument,
            bestNote.pitches,
            Math.min(0.65, bestNote.dur * secPerBeat),
            0.55
          );
        }

        const timingHint =
          Math.abs(bestSignedDiff) < 38
            ? '정확!'
            : bestSignedDiff < 0
            ? '조금 빠름'
            : '조금 느림';

        st.judgeFx.push({
          text: isPerfect ? 'PERFECT' : 'GOOD',
          sub: timingHint,
          color: isPerfect ? '#fde047' : '#38bdf8',
          lane: bestNote.lane,
          createdAt: nowPerf,
        });
        spawnParticles(bestNote.hitLanes, isPerfect ? '#fde047' : '#38bdf8');
      } else {
        // 방금 친 2음 화음의 두 번째 건반/음판 동시 입력은 정상 처리(감점 없음)
        const isSecondChordFinger =
          st.lastChordHit !== null &&
          nowPerf - st.lastChordHit.hitAtMs <= 165 &&
          st.lastChordHit.hitLanes.includes(laneIdx) &&
          !st.lastChordHit.usedLanes.has(laneIdx);

        if (isSecondChordFinger && st.lastChordHit) {
          st.lastChordHit.usedLanes.add(laneIdx);
          st.laneFlash[laneIdx] = 0.85;
          return;
        }

        // 곡 연주 중(전주 종료 이후) 노트가 없는데 난타/오입력하면 점수 감점 & 콤보 초기화
        if (nowBeat >= -0.35) {
          const isRapidSpam = nowPerf - st.lastEmptyHitAtMs <= 650;
          const penalty = isRapidSpam ? 50 : 30;
          st.lastEmptyHitAtMs = nowPerf;
          st.score = Math.max(0, st.score - penalty);
          st.combo = 0;
          st.laneErrorFlash[laneIdx] = 1;
          st.judgeFx.push({
            text: isRapidSpam ? '난타 -50' : '빈 타격 -30',
            sub: '노트에 맞춰 쳐요!',
            color: '#fb7185',
            lane: laneIdx,
            createdAt: nowPerf,
          });
        } else {
          st.laneFlash[laneIdx] = 0.6;
        }

        if (st.hitSoundOn) {
          if (instrument === 'snare_drum') {
            ensembleSynth.playNote('snare_drum', ['SNARE'], 0.08, 0.25);
          } else if (instrument === 'bass_drum') {
            ensembleSynth.playNote('bass_drum', ['BASS'], 0.18, 0.35);
          }
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [instrument, meta.laneCount, msPerBeat, myNotes, needsAudioTap, secPerBeat]
  );

  // 리코더 실제 운지(좌측 5개 + 우측 4개) 판정 엔진
  const evaluateRecorderFingering = useCallback(
    (fromFingerChange: boolean, pressedNewHole: boolean) => {
      if (!isRecorder) return;
      const st = stateRef.current;
      if (st.finished) return;
      const nowBeat = st.currentBeat;
      const held = recorderHeldRef.current;
      const PERFECT_REC = 125;
      const GOOD_REC = 230;

      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        const diffMs = (nowBeat - note.absBeat) * msPerBeat;
        const absDiff = Math.abs(diffMs);

        if (diffMs < -GOOD_REC) break; // 이후 노트들은 아직 멀음
        if (absDiff > GOOD_REC) continue;

        const requiredSlots = getRequiredRecorderSlots(
          note.pitches[0] || 'G4',
          recorderSystemRef.current
        );

        let matched = false;
        let isPerfect = absDiff <= PERFECT_REC;

        if (st.easyMode) {
          if (fromFingerChange && pressedNewHole) {
            matched = true;
          }
        } else {
          const exact = isExactRecorderFingeringMatch(held, requiredSlots);
          if (exact) {
            if (fromFingerChange) {
              matched = true;
            } else if (nowBeat >= note.absBeat - 0.045 && nowBeat <= note.absBeat + 0.16) {
              // 미리 손가락을 정확히 막고 기다리거나 같은 음 연타 시 정박 PERFECT 판정!
              matched = true;
              isPerfect = true;
            }
          }
        }

        if (matched) {
          const verdict = isPerfect ? 'perfect' : 'good';
          st.noteStatus.set(note.id, verdict);
          st.offsetsMs.push(fromFingerChange ? diffMs : 0);
          st.combo += 1;
          if (st.combo > st.maxCombo) st.maxCombo = st.combo;

          const comboBonus = Math.min(40, Math.floor(st.combo / 5) * 10);
          if (isPerfect) {
            st.perfect += 1;
            st.score += 100 + comboBonus;
          } else {
            st.good += 1;
            st.score += 60 + Math.floor(comboBonus * 0.5);
          }
          recordMeasureStat(note.scoreMeasure, true);

          for (const s of requiredSlots) {
            st.recorderSlotFlash[s] = 1;
          }
          if (st.hitSoundOn) {
            ensembleSynth.playNote(
              instrument,
              note.pitches,
              Math.min(0.65, note.dur * secPerBeat),
              0.58
            );
          }

          const timingHint =
            !fromFingerChange || Math.abs(diffMs) < 42
              ? `${note.solfege} 운지 정확!`
              : diffMs < 0
              ? `${note.solfege} · 조금 빠름`
              : `${note.solfege} · 조금 느림`;

          st.recorderJudgeFx.push({
            text: isPerfect ? 'PERFECT' : 'GOOD',
            sub: timingHint,
            color: isPerfect ? '#fde047' : '#38bdf8',
            createdAt: performance.now(),
          });
          spawnRecorderSlotParticles(
            canvasRef.current,
            requiredSlots,
            thumbConfigRef.current,
            isPerfect ? '#fde047' : '#38bdf8',
            st.recorderParticles
          );
          break;
        }
      }
    },
    [instrument, isRecorder, msPerBeat, myNotes, secPerBeat]
  );

  const syncRecorderHeld = useCallback(
    (pressedNewHole: boolean) => {
      const next = new Set<number>([
        ...activePointersRef.current.values(),
        ...activeKeysRef.current.values(),
        ...lockedSlotsRef.current.values(),
      ]);
      recorderHeldRef.current = next;
      setRecorderHeldSlots(next);
      evaluateRecorderFingering(true, pressedNewHole);
    },
    [evaluateRecorderFingering]
  );

  const handleRecorderPointerDown = useCallback(
    (slot: number, pointerId: number) => {
      ensembleSynth.ensureContext();
      if (needsAudioTap) {
        handleManualUnlockAudio();
      }
      if (recorderLockModeRef.current) {
        if (lockedSlotsRef.current.has(slot)) {
          lockedSlotsRef.current.delete(slot);
          syncRecorderHeld(false);
        } else {
          lockedSlotsRef.current.add(slot);
          stateRef.current.recorderSlotFlash[slot] = 0.85;
          syncRecorderHeld(true);
        }
        return;
      }
      activePointersRef.current.set(pointerId, slot);
      stateRef.current.recorderSlotFlash[slot] = 0.85;
      syncRecorderHeld(true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [needsAudioTap, syncRecorderHeld]
  );

  const handleRecorderPointerUp = useCallback(
    (_slot: number, pointerId: number) => {
      if (recorderLockModeRef.current) return;
      if (activePointersRef.current.delete(pointerId)) {
        syncRecorderHeld(false);
      }
    },
    [syncRecorderHeld]
  );

  // 키보드 매핑 (리코더 실제 9지공 홀드 / 기타 악기 실제 건반·음판·드럼 키)
  useEffect(() => {
    if (isRecorder) {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.repeat) return;
        const slot = RECORDER_KEY_TO_SLOT[e.code];
        if (slot === undefined) return;
        e.preventDefault();
        ensembleSynth.ensureContext();
        if (needsAudioTap) handleManualUnlockAudio();
        if (recorderLockModeRef.current) {
          if (lockedSlotsRef.current.has(slot)) {
            lockedSlotsRef.current.delete(slot);
            syncRecorderHeld(false);
          } else {
            lockedSlotsRef.current.add(slot);
            stateRef.current.recorderSlotFlash[slot] = 0.85;
            syncRecorderHeld(true);
          }
          return;
        }
        activeKeysRef.current.add(slot);
        stateRef.current.recorderSlotFlash[slot] = 0.85;
        syncRecorderHeld(true);
      };

      const onKeyUp = (e: KeyboardEvent) => {
        if (recorderLockModeRef.current) return;
        const slot = RECORDER_KEY_TO_SLOT[e.code];
        if (slot === undefined) return;
        if (activeKeysRef.current.delete(slot)) {
          syncRecorderHeld(false);
        }
      };

      const onBlur = () => {
        activeKeysRef.current.clear();
        activePointersRef.current.clear();
        syncRecorderHeld(false);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      };
    }

    const keyMap: Record<string, number> =
      instrument === 'bass_drum'
        ? { Space: 0, KeyF: 0, KeyJ: 0, Enter: 0 }
        : instrument === 'snare_drum'
        ? { KeyF: 0, KeyD: 0, ArrowLeft: 0, KeyJ: 1, KeyK: 1, ArrowRight: 1, Space: 0 }
        : instrument === 'accordion'
        ? { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyT: 3, KeyJ: 4, KeyK: 5, KeyG: 4, KeyH: 5, Space: 0 }
        : { KeyA: 0, KeyS: 1, KeyW: 1, KeyD: 2, KeyF: 3, KeyJ: 4, KeyK: 5, KeyL: 6, Space: 0 };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const lane = keyMap[e.code];
      if (lane !== undefined) {
        e.preventDefault();
        handleLaneHit(lane);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleLaneHit, instrument, isRecorder, needsAudioTap, syncRecorderHeld]);

  // 60fps 메인 게임 루프 (교과서 MP3 currentTime에 완벽 동기화!)
  useEffect(() => {
    let rafId = 0;
    let lastHudUpdate = 0;

    const finishGame = () => {
      const st = stateRef.current;
      if (st.finished) return;
      st.finished = true;
      textbookAudio.stop();

      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) === 'pending') {
          st.noteStatus.set(note.id, 'miss');
          st.miss += 1;
          recordMeasureStat(note.scoreMeasure, false);
        }
      }

      const total = Math.max(1, myNotes.length);
      const weighted = st.perfect * 1 + st.good * 0.7;
      const accuracy = Math.round((weighted / total) * 1000) / 10;
      const avgOffsetMs = st.offsetsMs.length
        ? Math.round(st.offsetsMs.reduce((a, b) => a + b, 0) / st.offsetsMs.length)
        : 0;

      onFinish({
        score: st.score,
        accuracy,
        perfect: st.perfect,
        good: st.good,
        miss: st.miss,
        maxCombo: st.maxCombo,
        avgOffsetMs,
        weakMeasures: st.weakMeasures,
        totalNotes: myNotes.length,
      });
    };

    const tick = (perfNow: number) => {
      const st = stateRef.current;
      const audioEl = textbookAudio.getElement();

      // 1. 현재 박자 계산 (교과서 MP3가 재생 중이면 MP3 시계에 100% 밀착 동기화!)
      let nowBeat: number;
      if (!isLiveEnsemble && !audioEl.paused && audioEl.readyState >= 2) {
        nowBeat = (audioEl.currentTime - beatZeroSecInMp3) / TEXTBOOK_ORIG_SEC_PER_BEAT;
      } else {
        nowBeat = (Date.now() - songZeroLocalMs) / msPerBeat;
        // 일제 합주 시에도 MP3 재생 위치가 0.16초 이상 어긋나면 자동 미세 보정
        if (isLiveEnsemble && !audioEl.paused && audioEl.readyState >= 2) {
          const expectedSec = beatZeroSecInMp3 + nowBeat * TEXTBOOK_ORIG_SEC_PER_BEAT;
          if (expectedSec >= 0 && Math.abs(audioEl.currentTime - expectedSec) > 0.18) {
            try {
              audioEl.currentTime = expectedSec;
            } catch {
              // ignore
            }
          }
        }
      }
      st.currentBeat = nowBeat;

      // 1-B. 리코더 실제 운지 홀드 상태 프레임 판정
      if (isRecorder) {
        evaluateRecorderFingering(false, false);
      }

      // 2. 놓친 노트 MISS 처리
      const missLimit = isRecorder ? 250 : MISS_AFTER_MS;
      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        const lateMs = (nowBeat - note.absBeat) * msPerBeat;
        if (lateMs > missLimit) {
          st.noteStatus.set(note.id, 'miss');
          st.miss += 1;
          st.combo = 0;
          recordMeasureStat(note.scoreMeasure, false);
          if (isRecorder) {
            st.recorderJudgeFx.push({
              text: 'MISS',
              sub: `${note.solfege} 운지 놓침`,
              color: '#f87171',
              createdAt: perfNow,
            });
          } else {
            st.judgeFx.push({
              text: 'MISS',
              color: '#f87171',
              lane: note.lane,
              createdAt: perfNow,
            });
          }
        }
      }

      // 3. Canvas 렌더링
      const canvas = canvasRef.current;
      if (canvas) {
        const targetW = canvas.clientWidth || canvas.parentElement?.clientWidth || 0;
        const targetH = canvas.clientHeight || canvas.parentElement?.clientHeight || 0;
        if (targetW > 0 && targetH > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx && isRecorder) {
          drawRecorderCenterOutCanvas({
            ctx,
            W: canvas.width,
            H: canvas.height,
            nowBeat,
            totalBeats: built.totalBeats,
            visibleBeatsAhead: VISIBLE_BEATS_AHEAD,
            myNotes,
            noteStatus: st.noteStatus,
            system: recorderSystemRef.current,
            thumbConfig: thumbConfigRef.current,
            slotFlash: st.recorderSlotFlash,
            heldSlots: recorderHeldRef.current,
            particles: st.recorderParticles,
            judgeFx: st.recorderJudgeFx,
            perfNow,
          });
        } else if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          const hitY = H * 0.88;
          const laneCount = meta.laneCount;
          const laneW = W / laneCount;
          const pxPerBeat = (hitY - 12) / VISIBLE_BEATS_AHEAD;

          const getSyncedLaneColor = (lIdx: number, isFSharp = false) => {
            if (instrument === 'xylophone') return XYLO_BARS[lIdx]?.color || '#38bdf8';
            if (instrument === 'accordion') {
              return isFSharp ? '#10b981' : ACCORDION_WHITE[lIdx]?.color || '#38bdf8';
            }
            if (instrument === 'snare_drum') return lIdx === 0 ? '#a855f7' : '#38bdf8';
            return '#ec4899';
          };

          const getSyncedNoteX = (note: ScheduledNote, lIdx: number, pIdx: number) => {
            const pitch = note.pitches[pIdx];
            const isFSharp =
              instrument === 'accordion' &&
              lIdx === 3 &&
              (pitch === 'F#4' || note.pitches.includes('F#4'));
            return isFSharp ? 4 * laneW : lIdx * laneW + laneW / 2;
          };

          ctx.clearRect(0, 0, W, H);

          // 레인 배경 & 하단 건반/음판/북면 수직 동기화 가이드
          for (let i = 0; i < laneCount; i++) {
            const laneAccent = getSyncedLaneColor(i, false);
            ctx.fillStyle = i % 2 === 0 ? 'rgba(15, 23, 42, 0.78)' : 'rgba(30, 41, 59, 0.62)';
            ctx.fillRect(i * laneW, 0, laneW, H);

            // 실로폰/아코디언/드럼 각 레인 하단에 악기 건반 색 은은하게 반영
            const tintGrad = ctx.createLinearGradient(0, hitY - 90, 0, H);
            tintGrad.addColorStop(0, 'rgba(0,0,0,0)');
            tintGrad.addColorStop(1, `${laneAccent}22`);
            ctx.fillStyle = tintGrad;
            ctx.fillRect(i * laneW, hitY - 90, laneW, H - (hitY - 90));

            if (st.laneFlash[i] > 0.01) {
              const grad = ctx.createLinearGradient(0, hitY - 180, 0, H);
              grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
              grad.addColorStop(1, `rgba(250, 204, 21, ${0.42 * st.laneFlash[i]})`);
              ctx.fillStyle = grad;
              ctx.fillRect(i * laneW, hitY - 180, laneW, H - (hitY - 180));
              st.laneFlash[i] *= 0.84;
            }

            if (st.laneErrorFlash[i] > 0.01) {
              const errGrad = ctx.createLinearGradient(0, hitY - 180, 0, H);
              errGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
              errGrad.addColorStop(1, `rgba(244, 63, 94, ${0.48 * st.laneErrorFlash[i]})`);
              ctx.fillStyle = errGrad;
              ctx.fillRect(i * laneW, hitY - 180, laneW, H - (hitY - 180));
              st.laneErrorFlash[i] *= 0.84;
            }

            if (i > 0) {
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(i * laneW, 0);
              ctx.lineTo(i * laneW, H);
              ctx.stroke();
            }
          }

          // 아코디언 파#(F#4) 검은건반 수직 동기화 가이드 띠 (정확히 x = 4 * laneW = 66.66%!)
          if (instrument === 'accordion') {
            const fSharpX = 4 * laneW;
            const bkW = Math.min(40, Math.max(26, laneW * 0.48));
            ctx.fillStyle = 'rgba(16, 185, 129, 0.1)';
            ctx.fillRect(fSharpX - bkW / 2, 0, bkW, H);
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.4)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(fSharpX, 0);
            ctx.lineTo(fSharpX, H);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // 마디선 & 박자선
          const minBeat = Math.max(0, Math.floor(nowBeat - 1));
          const maxBeat = Math.min(built.totalBeats, Math.ceil(nowBeat + VISIBLE_BEATS_AHEAD + 1));
          for (let b = minBeat; b <= maxBeat; b++) {
            const y = hitY - (b - nowBeat) * pxPerBeat;
            if (y < -20 || y > H + 20) continue;
            const isBar = b % 4 === 0;
            ctx.strokeStyle = isBar ? 'rgba(226, 232, 240, 0.42)' : 'rgba(148, 163, 184, 0.14)';
            ctx.lineWidth = isBar ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();

            if (isBar && b < built.totalBeats) {
              const mIdx = Math.floor(b / 4);
              const mMeta = built.measures[mIdx];
              if (mMeta) {
                ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
                ctx.font = '700 12px "Noto Sans KR", sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(`${mMeta.scoreMeasure}마디`, 8, y - 6);
              }
            }
          }

          // 판정선 + 각 건반/음판/북면 중앙 타겟 표식
          ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
          ctx.fillRect(0, hitY - 13, W, 26);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, hitY);
          ctx.lineTo(W, hitY);
          ctx.stroke();

          for (let i = 0; i < laneCount; i++) {
            const cx = i * laneW + laneW / 2;
            ctx.fillStyle = getSyncedLaneColor(i, false);
            ctx.beginPath();
            ctx.arc(cx, hitY, instrument === 'bass_drum' ? 9 : 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          // 노트 렌더링 (하단 건반/음판/북면 중앙 X좌표와 0px 오차 동기화!)
          for (const note of myNotes) {
            const status = st.noteStatus.get(note.id);
            if (status === 'perfect' || status === 'good') continue;
            const beatsUntil = note.absBeat - nowBeat;
            if (beatsUntil > VISIBLE_BEATS_AHEAD + 0.5) continue;
            if (beatsUntil + note.dur < -0.6) continue;

            const yHead = hitY - beatsUntil * pxPerBeat;
            const padX = laneCount >= 6 ? 4 : 12;
            const noteW = Math.max(24, laneW - padX * 2);
            const pillH = laneCount >= 6 ? 34 : 38;

            ctx.save();
            if (status === 'miss') ctx.globalAlpha = 0.35;

            // 화음(2개 이상 레인) 연결 빔
            if (note.hitLanes.length >= 2) {
              const x1 = getSyncedNoteX(note, note.hitLanes[0], 0);
              const x2 = getSyncedNoteX(
                note,
                note.hitLanes[note.hitLanes.length - 1],
                note.hitLanes.length - 1
              );
              ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.moveTo(x1, yHead);
              ctx.lineTo(x2, yHead);
              ctx.stroke();
            }

            note.hitLanes.forEach((lIdx, pIdx) => {
              const pitch = note.pitches[pIdx];
              const isFSharp =
                instrument === 'accordion' &&
                lIdx === 3 &&
                (pitch === 'F#4' || note.pitches.includes('F#4'));
              const centerX = getSyncedNoteX(note, lIdx, pIdx);
              const drawW = isFSharp ? Math.max(30, Math.min(44, laneW * 0.65)) : noteW;
              const xLeft = centerX - drawW / 2;
              const syncedColor = getSyncedLaneColor(lIdx, isFSharp);

              // 긴 음 꼬리
              if (note.dur >= 1.25 && meta.kind === 'melodic') {
                const tailH = Math.max(16, (note.dur - 0.15) * pxPerBeat);
                const yTop = yHead - tailH;
                ctx.fillStyle = `${syncedColor}55`;
                ctx.strokeStyle = `${syncedColor}cc`;
                ctx.lineWidth = 2;
                const tailW = drawW * 0.54;
                ctx.beginPath();
                ctx.roundRect(centerX - tailW / 2, yTop, tailW, tailH, 8);
                ctx.fill();
                ctx.stroke();
              }

              // 드럼(작은북/큰북)은 원형 북 타격 노트로, 아코디언/실로폰은 건반 폭에 딱 맞는 막대형 노트로 렌더링
              if (instrument === 'snare_drum' || instrument === 'bass_drum') {
                const r = instrument === 'bass_drum' ? 28 : 24;
                ctx.fillStyle = syncedColor;
                ctx.shadowColor = syncedColor;
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(centerX, yHead, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.strokeStyle = '#fde047';
                ctx.lineWidth = 3;
                ctx.stroke();
              } else {
                ctx.fillStyle = syncedColor;
                ctx.shadowColor = syncedColor;
                ctx.shadowBlur = 10;
                ctx.beginPath();
                ctx.roundRect(xLeft, yHead - pillH / 2, drawW, pillH, 10);
                ctx.fill();
                ctx.shadowBlur = 0;

                ctx.strokeStyle = isFSharp ? '#fde047' : 'rgba(255,255,255,0.9)';
                ctx.lineWidth = isFSharp ? 2.5 : 2;
                ctx.stroke();
              }

              // 계이름 또는 드럼 라벨
              const parts = note.solfege.split('·');
              const label =
                instrument === 'snare_drum'
                  ? lIdx === 0
                    ? '왼'
                    : '오'
                  : instrument === 'bass_drum'
                  ? '둥!'
                  : isFSharp
                  ? '파#'
                  : parts[pIdx] || note.solfege;

              ctx.fillStyle = '#ffffff';
              ctx.font = `900 ${laneCount >= 6 ? 13 : 16}px "Noto Sans KR", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, centerX, yHead + 1);
            });

            ctx.restore();
          }

          // 파티클
          st.particles = st.particles.filter((p) => p.alpha > 0.04);
          for (const p of st.particles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.18;
            p.alpha *= 0.92;
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;

          // 판정 텍스트
          st.judgeFx = st.judgeFx.filter((fx) => perfNow - fx.createdAt < 520);
          for (const fx of st.judgeFx) {
            const age = (perfNow - fx.createdAt) / 520;
            const cx = Math.min(W - 60, Math.max(60, fx.lane * laneW + laneW / 2));
            const cy = hitY - 48 - age * 36;
            ctx.save();
            ctx.globalAlpha = 1 - age;
            ctx.fillStyle = fx.color;
            ctx.font = '900 22px "Noto Sans KR", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fx.text, cx, cy);
            if (fx.sub) {
              ctx.fillStyle = '#e2e8f0';
              ctx.font = '700 12px "Noto Sans KR", sans-serif';
              ctx.fillText(fx.sub, cx, cy + 18);
            }
            ctx.restore();
          }

          // 전주 / 카운트다운 오버레이
          if (nowBeat < 0) {
            const isCount4 = nowBeat >= -4.2;
            const countNum = Math.min(4, Math.max(1, Math.ceil(-nowBeat)));
            ctx.save();
            ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
            ctx.fillRect(0, 0, W, H * 0.72);
            ctx.fillStyle = '#fde047';
            ctx.font = `900 ${isCount4 ? 86 : 36}px "Jua", "Noto Sans KR", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(isCount4 ? String(countNum) : '♪ 교과서 전주 듣는 중...', W / 2, H * 0.36);
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 18px "Noto Sans KR", sans-serif';
            ctx.fillText(
              isCount4 ? '곧 1마디가 시작됩니다!' : '박자에 맞춰 악기를 준비하세요!',
              W / 2,
              H * 0.49
            );
            ctx.restore();
          }
        }
      }

      // 4. HUD & 다가오는 노트(리코더 운지/건반 힌트) 업데이트
      if (perfNow - lastHudUpdate > 75) {
        lastHudUpdate = perfNow;
        const mIdx = Math.min(built.measures.length - 1, Math.max(0, Math.floor(nowBeat / 4)));
        const mMeta = built.measures[mIdx];
        const upcomingIdx = myNotes.findIndex(
          (n) => st.noteStatus.get(n.id) === 'pending' && n.absBeat >= nowBeat - 0.15
        );
        const upcoming = upcomingIdx >= 0 ? myNotes[upcomingIdx] : null;
        const nextNote =
          upcomingIdx >= 0 && upcomingIdx + 1 < myNotes.length
            ? myNotes[upcomingIdx + 1]
            : null;

        setHud({
          score: st.score,
          combo: st.combo,
          maxCombo: st.maxCombo,
          perfect: st.perfect,
          good: st.good,
          miss: st.miss,
          playMeasure: mMeta?.playMeasure ?? 1,
          scoreMeasure: mMeta?.scoreMeasure ?? 1,
          lyricLine: mMeta?.lyricLine ?? '',
          partLabel: mMeta?.partLabel ?? '',
          countdown: nowBeat < 0 ? Math.min(4, Math.max(1, Math.ceil(-nowBeat))) : null,
          progressPct: Math.min(100, Math.max(0, (nowBeat / built.totalBeats) * 100)),
          upcomingNote: upcoming,
          nextNote,
        });
      }

      // 5. 종료 체크
      if (nowBeat >= built.totalBeats + 1.5) {
        finishGame();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    beatZeroSecInMp3,
    built,
    evaluateRecorderFingering,
    instrument,
    isLiveEnsemble,
    isRecorder,
    meta.kind,
    meta.laneCount,
    msPerBeat,
    myNotes,
    onFinish,
    songZeroLocalMs,
  ]);

  const activeRecorderPitch = hud.upcomingNote?.pitches[0] || 'G4';
  const nextRecorderPitch = hud.nextNote?.pitches[0] || null;
  const activeRecorderRequiredSlots = useMemo(
    () =>
      isRecorder ? getRequiredRecorderSlots(activeRecorderPitch, recorderSystem) : [],
    [activeRecorderPitch, isRecorder, recorderSystem]
  );
  const activeRecorderLabel =
    RECORDER_FINGERING[activeRecorderPitch]?.label || hud.upcomingNote?.solfege || '솔';
  const nextRecorderLabel = nextRecorderPitch
    ? RECORDER_FINGERING[nextRecorderPitch]?.label || hud.nextNote?.solfege || nextRecorderPitch
    : null;

  return (
    <div className="game-shell">
      {/* 상단 HUD */}
      <div className="game-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src={meta.image}
            alt={meta.name}
            style={{
              width: 34,
              height: 34,
              objectFit: 'contain',
              background: 'rgba(255,255,255,0.1)',
              borderRadius: 10,
              padding: 3,
            }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>
                학교 가는 길 · <span style={{ color: '#fde047' }}>{meta.name}</span>
              </span>
              {isLiveEnsemble && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}
                >
                  🔴 전체 합주
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              {studentName} · BPM {bpm} · {hud.partLabel} ({hud.playMeasure}/{built.totalMeasures}마디)
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>점수</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: '#38bdf8' }}>
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>콤보</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: '#fde047' }}>{hud.combo}</div>
          </div>
          {!isLiveEnsemble && onOpenSoloSettings && (
            <button
              className="btn btn-ghost"
              style={{
                padding: '7px 11px',
                fontSize: 12,
                background: 'rgba(250, 204, 21, 0.16)',
                color: '#fde047',
              }}
              onClick={() => {
                textbookAudio.stop();
                onOpenSoloSettings();
              }}
            >
              <SlidersHorizontal size={14} /> 연습 설정
            </button>
          )}
          <button
            className="btn btn-ghost"
            style={{
              padding: '7px 11px',
              fontSize: 12,
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
            }}
            onClick={() => {
              textbookAudio.stop();
              onExit();
            }}
          >
            <LogOut size={15} /> 나가기
          </button>
        </div>
      </div>

      {/* 진행률 바 */}
      <div style={{ width: '100%', height: 4, background: 'rgba(255,255,255,0.1)' }}>
        <div
          style={{
            width: `${hud.progressPct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #38bdf8, #a855f7, #fde047)',
            transition: 'width 0.1s linear',
          }}
        />
      </div>

      {/* 교사 전체 합주 강제 전환 알림 배너 */}
      {showForcedNotice && forcedNotice && (
        <div
          style={{
            background: 'linear-gradient(90deg, #2563eb, #7c3aed)',
            color: '#fff',
            padding: '8px 14px',
            textAlign: 'center',
            fontWeight: 800,
            fontSize: 13,
          }}
        >
          {forcedNotice}
        </div>
      )}

      {/* 브라우저 자동재생 차단 시 즉시 해제 버튼 */}
      {needsAudioTap && (
        <div
          style={{
            background: '#dc2626',
            color: '#fff',
            padding: '8px 14px',
            textAlign: 'center',
            fontWeight: 800,
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          <span>🔇 브라우저가 자동 소리를 막았습니다.</span>
          <button
            type="button"
            onClick={handleManualUnlockAudio}
            style={{
              background: '#fde047',
              color: '#0f172a',
              border: 'none',
              borderRadius: 999,
              padding: '5px 14px',
              fontWeight: 900,
              fontSize: 13,
            }}
          >
            🔊 여기를 눌러 교과서 음원 켜기
          </button>
        </div>
      )}

      {/* 현재 가사 & 교과서 음원 선택 / 옵션 바 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          maxWidth: isRecorder ? 840 : 720,
          width: '100%',
          margin: '0 auto',
          padding: '6px 12px 4px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              background: 'rgba(250, 204, 21, 0.18)',
              color: '#fde047',
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            {hud.scoreMeasure}마디
          </span>
          <span className="font-display" style={{ fontSize: 19, color: '#fff', letterSpacing: 1 }}>
            ♪ {hud.lyricLine || '교과서 음원 재생 중...'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={trackMode}
            onChange={(e) => handleTrackSwitch(e.target.value as TextbookTrackMode)}
            style={{
              background: 'rgba(30, 41, 59, 0.95)',
              color: '#fde047',
              border: '1px solid rgba(250,204,21,0.35)',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            {TRACK_MODE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                🎵 {opt.label}
              </option>
            ))}
          </select>

          <button
            onClick={() => setAudioMuted((v) => !v)}
            style={{
              background: !audioMuted ? 'rgba(16,185,129,0.22)' : 'rgba(148,163,184,0.15)',
              color: !audioMuted ? '#6ee7b7' : '#94a3b8',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: 11,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {!audioMuted ? <Volume2 size={13} /> : <VolumeX size={13} />} 원곡
          </button>

          <button
            onClick={() => setHitSoundOn((v) => !v)}
            style={{
              background: hitSoundOn ? 'rgba(56,189,248,0.22)' : 'rgba(148,163,184,0.15)',
              color: hitSoundOn ? '#7dd3fc' : '#94a3b8',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: 11,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Music2 size={13} /> 터치음
          </button>

          {isRecorder && (
            <button
              onClick={() => setRecorderLockMode((v) => !v)}
              style={{
                background: recorderLockMode
                  ? 'rgba(250,204,21,0.25)'
                  : 'rgba(148,163,184,0.15)',
                color: recorderLockMode ? '#fde047' : '#cbd5e1',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 999,
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
              }}
              title="PC 마우스나 키보드에서 여러 구멍을 차례로 클릭해 고정할 때 켜세요"
            >
              {recorderLockMode ? '📌 클릭고정(PC) ON' : '✋ 터치홀드'}
            </button>
          )}

          {meta.laneCount > 1 && (
            <button
              onClick={() => setEasyMode((v) => !v)}
              style={{
                background: easyMode ? 'rgba(244,114,182,0.25)' : 'rgba(148,163,184,0.15)',
                color: easyMode ? '#f9a8d4' : '#94a3b8',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 999,
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Sparkles size={13} /> 간편박자 {easyMode ? 'ON' : 'OFF'}
            </button>
          )}
        </div>
      </div>

      {/* 중앙 무대: 리코더는 좌하단(왼손 5개) - 중앙(아래=취구 동기화 리코더) - 우상단(오른손 4개) */}
      {isRecorder ? (
        <>
          <RecorderErgonomicStage
            canvasRef={canvasRef}
            activePitch={activeRecorderPitch}
            nextPitch={nextRecorderPitch}
            activeSolfege={activeRecorderLabel}
            nextSolfege={nextRecorderLabel}
            system={recorderSystem}
            lockMode={recorderLockMode}
            thumbConfig={thumbConfig}
            heldSlots={recorderHeldSlots}
            onChangeThumbConfig={setThumbConfig}
            onToggleSystem={() =>
              setRecorderSystem((s) => (s === 'german' ? 'baroque' : 'german'))
            }
            onOpenChart={() => setShowFingeringChart(true)}
            onPointerDownPad={handleRecorderPointerDown}
            onPointerUpPad={handleRecorderPointerUp}
          />

          {/* 리코더 하단 운지 요약 안내 바 */}
          <div
            style={{
              maxWidth: 1140,
              width: '100%',
              margin: '0 auto',
              padding: '4px 12px 8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              fontSize: 12,
              color: '#cbd5e1',
            }}
          >
            <div>
              🎯 지금 음 <strong style={{ color: '#fde047' }}>{activeRecorderLabel}</strong> 막을 구멍:{' '}
              <strong style={{ color: '#34d399' }}>
                {activeRecorderRequiredSlots
                  .map((s) =>
                    s < 5 ? RECORDER_LEFT_PADS[s].shortLabel : RECORDER_RIGHT_PADS[s - 5].shortLabel
                  )
                  .join(' · ')}{' '}
                ({activeRecorderRequiredSlots.length}개)
              </strong>
              {nextRecorderLabel && (
                <span style={{ marginLeft: 10, color: '#7dd3fc' }}>
                  ▶ 다음 음: <strong>{nextRecorderLabel}</strong>
                </span>
              )}
            </div>
            <div style={{ color: '#94a3b8', fontSize: 11 }}>
              키보드 좌하단(왼손) <strong>F·D·S·A·Q</strong> · 우상단(오른손) <strong>;·L·K·J</strong>
            </div>
          </div>
        </>
      ) : (
        <SyncedInstrumentStage
          instrument={instrument}
          canvasRef={canvasRef}
          pressedLanes={pressedLanes}
          upcomingNote={hud.upcomingNote}
          nextNote={hud.nextNote}
          onHitLane={handleLaneHit}
        />
      )}

      {/* 교과서 소프라노 리코더 운지표 팝업 */}
      {showFingeringChart && (
        <div className="modal-backdrop" onClick={() => setShowFingeringChart(false)}>
          <div className="modal-card" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <h3 style={{ margin: 0, color: '#0f172a' }}>지학사 5학년 교과서 · 소프라노 리코더 운지표</h3>
              <button
                className="btn btn-ghost"
                style={{ padding: '6px 12px' }}
                onClick={() => setShowFingeringChart(false)}
              >
                닫기
              </button>
            </div>
            <img
              src={TEXTBOOK_FINGERING_CHART_URL}
              alt="소프라노 리코더 운지표"
              style={{ width: '100%', borderRadius: 12, display: 'block' }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
