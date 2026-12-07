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
import { InstrumentPadDeck, RecorderFingeringPanel } from './InstrumentDecks';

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
  text: 'PERFECT' | 'GOOD' | 'MISS';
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

  // 리코더 운지표 관련 상태
  const [recorderSystem, setRecorderSystem] = useState<'german' | 'baroque'>('german');
  const [showFingeringChart, setShowFingeringChart] = useState(false);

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
    const cy = canvas.height * 0.85;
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

      st.laneFlash[laneIdx] = 1;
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
        const isPerfect = bestAbsDiff <= PERFECT_MS;
        const verdict = isPerfect ? 'perfect' : 'good';
        st.noteStatus.set(bestNote.id, verdict);
        st.offsetsMs.push(bestSignedDiff);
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
          createdAt: performance.now(),
        });
        spawnParticles(bestNote.hitLanes, isPerfect ? '#fde047' : '#38bdf8');
      } else if (st.hitSoundOn) {
        // 빈 타격 시에도 악기 터치 반응음
        if (instrument === 'snare_drum') {
          ensembleSynth.playNote('snare_drum', ['SNARE'], 0.1, 0.35);
        } else if (instrument === 'bass_drum') {
          ensembleSynth.playNote('bass_drum', ['BASS'], 0.22, 0.45);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [instrument, meta.laneCount, msPerBeat, myNotes, needsAudioTap, secPerBeat]
  );

  // 키보드 매핑 (악기별 실제 건반/음판/드럼 키)
  useEffect(() => {
    const keyMap: Record<string, number> =
      instrument === 'bass_drum'
        ? { Space: 0, KeyF: 0, KeyJ: 0, Enter: 0 }
        : instrument === 'snare_drum'
        ? { KeyF: 0, KeyD: 0, ArrowLeft: 0, KeyJ: 1, KeyK: 1, ArrowRight: 1, Space: 0 }
        : instrument === 'accordion'
        ? { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyT: 3, KeyJ: 4, KeyK: 5, KeyG: 4, KeyH: 5, Space: 0 }
        : instrument === 'xylophone'
        ? { KeyA: 0, KeyS: 1, KeyW: 1, KeyD: 2, KeyF: 3, KeyJ: 4, KeyK: 5, KeyL: 6, Space: 0 }
        : { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, Space: 0 };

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
  }, [handleLaneHit, instrument]);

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

      // 2. 놓친 노트 MISS 처리
      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        const lateMs = (nowBeat - note.absBeat) * msPerBeat;
        if (lateMs > MISS_AFTER_MS) {
          st.noteStatus.set(note.id, 'miss');
          st.miss += 1;
          st.combo = 0;
          recordMeasureStat(note.scoreMeasure, false);
          st.judgeFx.push({
            text: 'MISS',
            color: '#f87171',
            lane: note.lane,
            createdAt: perfNow,
          });
        }
      }

      // 3. Canvas 렌더링
      const canvas = canvasRef.current;
      if (canvas) {
        const parent = canvas.parentElement;
        if (parent) {
          const targetW = parent.clientWidth;
          const targetH = parent.clientHeight;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          const hitY = H * 0.85;
          const laneCount = meta.laneCount;
          const laneW = W / laneCount;
          const pxPerBeat = (hitY - 12) / VISIBLE_BEATS_AHEAD;

          ctx.clearRect(0, 0, W, H);

          // 레인 배경 & 플래시
          for (let i = 0; i < laneCount; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(15, 23, 42, 0.72)' : 'rgba(30, 41, 59, 0.56)';
            ctx.fillRect(i * laneW, 0, laneW, H);

            if (st.laneFlash[i] > 0.01) {
              const grad = ctx.createLinearGradient(0, hitY - 180, 0, H);
              grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
              grad.addColorStop(1, `rgba(250, 204, 21, ${0.38 * st.laneFlash[i]})`);
              ctx.fillStyle = grad;
              ctx.fillRect(i * laneW, hitY - 180, laneW, H - (hitY - 180));
              st.laneFlash[i] *= 0.84;
            }

            if (i > 0) {
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(i * laneW, 0);
              ctx.lineTo(i * laneW, H);
              ctx.stroke();
            }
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

          // 판정선
          ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
          ctx.fillRect(0, hitY - 14, W, 28);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, hitY);
          ctx.lineTo(W, hitY);
          ctx.stroke();

          // 노트 렌더링 (화음 노트는 해당하는 모든 건반/음판 레인에 동시 표시 + 연결바!)
          for (const note of myNotes) {
            const status = st.noteStatus.get(note.id);
            if (status === 'perfect' || status === 'good') continue;
            const beatsUntil = note.absBeat - nowBeat;
            if (beatsUntil > VISIBLE_BEATS_AHEAD + 0.5) continue;
            if (beatsUntil + note.dur < -0.6) continue;

            const yHead = hitY - beatsUntil * pxPerBeat;
            const padX = laneCount >= 6 ? 4 : 10;
            const noteW = Math.max(24, laneW - padX * 2);
            const pillH = laneCount >= 6 ? 34 : 38;

            ctx.save();
            if (status === 'miss') ctx.globalAlpha = 0.35;

            // 화음(2개 이상 레인) 연결 빔
            if (note.hitLanes.length >= 2) {
              const x1 = note.hitLanes[0] * laneW + laneW / 2;
              const x2 = note.hitLanes[note.hitLanes.length - 1] * laneW + laneW / 2;
              ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.moveTo(x1, yHead);
              ctx.lineTo(x2, yHead);
              ctx.stroke();
            }

            note.hitLanes.forEach((lIdx, pIdx) => {
              const xLeft = lIdx * laneW + padX;
              // 긴 음 꼬리
              if (note.dur >= 1.25 && meta.kind === 'melodic') {
                const tailH = Math.max(16, (note.dur - 0.15) * pxPerBeat);
                const yTop = yHead - tailH;
                ctx.fillStyle = `${note.color}55`;
                ctx.strokeStyle = `${note.color}cc`;
                ctx.lineWidth = 2;
                const tailX = xLeft + noteW * 0.22;
                const tailW = noteW * 0.56;
                ctx.beginPath();
                ctx.roundRect(tailX, yTop, tailW, tailH, 8);
                ctx.fill();
                ctx.stroke();
              }

              // 노트 헤드
              ctx.fillStyle = note.color;
              ctx.shadowColor = note.color;
              ctx.shadowBlur = 10;
              ctx.beginPath();
              ctx.roundRect(xLeft, yHead - pillH / 2, noteW, pillH, 10);
              ctx.fill();
              ctx.shadowBlur = 0;

              ctx.strokeStyle = 'rgba(255,255,255,0.88)';
              ctx.lineWidth = 2;
              ctx.stroke();

              // 계이름 또는 드럼 라벨
              const parts = note.solfege.split('·');
              const label =
                instrument === 'snare_drum'
                  ? lIdx === 0
                    ? '왼'
                    : '오'
                  : instrument === 'bass_drum'
                  ? '둥!'
                  : parts[pIdx] || note.solfege;

              ctx.fillStyle = '#ffffff';
              ctx.font = `800 ${laneCount >= 6 ? 13 : 16}px "Noto Sans KR", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, xLeft + noteW / 2, yHead + 1);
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
        const upcoming =
          myNotes.find(
            (n) => st.noteStatus.get(n.id) === 'pending' && n.absBeat >= nowBeat - 0.15
          ) || null;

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
    instrument,
    isLiveEnsemble,
    meta.kind,
    meta.laneCount,
    msPerBeat,
    myNotes,
    onFinish,
    songZeroLocalMs,
  ]);

  const isRecorder = instrument === 'recorder_high' || instrument === 'recorder_low';
  const activeRecorderPitch = hud.upcomingNote?.pitches[0] || 'G4';

  return (
    <div className="game-shell">
      {/* 상단 HUD */}
      <div className="game-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22 }}>{meta.emoji}</span>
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

      {/* 중앙 무대: 리코더일 때는 좌측에 실제 소프라노 리코더 지공 패널 배치 */}
      <div
        style={{
          flex: 1,
          minHeight: 200,
          width: '100%',
          maxWidth: isRecorder ? 840 : 720,
          margin: '0 auto',
          padding: '0 8px',
          display: 'flex',
          gap: 8,
          overflow: 'hidden',
        }}
      >
        {isRecorder && (
          <RecorderFingeringPanel
            activePitch={activeRecorderPitch}
            system={recorderSystem}
            onToggleSystem={() =>
              setRecorderSystem((s) => (s === 'german' ? 'baroque' : 'german'))
            }
            onOpenChart={() => setShowFingeringChart(true)}
          />
        )}
        <div
          className="game-canvas-wrap"
          style={{ maxWidth: 'none', margin: 0, borderRadius: 14, border: '1px solid rgba(148,163,184,0.16)' }}
        >
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
      </div>

      {/* 하단 실제 악기 패드 (피아노 건반 / 무지개 실로폰 / 작은북 이미지 / 큰북 이미지 / 리코더 지공 패드) */}
      <InstrumentPadDeck
        instrument={instrument}
        pressedLanes={pressedLanes}
        upcomingNote={hud.upcomingNote}
        onHitLane={handleLaneHit}
      />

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
