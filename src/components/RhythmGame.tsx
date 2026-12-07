import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Music2, Sparkles, LogOut } from 'lucide-react';
import {
  buildScore,
  INSTRUMENT_MAP,
  InstrumentId,
  ScheduledNote,
  SectionMode,
} from '../data/schoolRoadScore';
import { ensembleSynth } from '../audio/ensembleSynth';
import { WeakMeasureStat } from '../services/gasClient';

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
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  /** 곡 0박(1마디 1박)이 시작되는 로컬 timestamp(ms). 앞선 4박은 카운트인 */
  songZeroLocalMs: number;
  studentName: string;
  onFinish: (stats: GameFinishedStats) => void;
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

const PERFECT_MS = 95;
const GOOD_MS = 185;
const MISS_AFTER_MS = 205;
const VISIBLE_BEATS_AHEAD = 4.2;

const LANE_PAD_COLORS: Record<number, string[]> = {
  1: ['linear-gradient(180deg, #ec4899, #be185d)'],
  2: [
    'linear-gradient(180deg, #8b5cf6, #6d28d9)',
    'linear-gradient(180deg, #6366f1, #4338ca)',
  ],
  4: [
    'linear-gradient(180deg, #ef4444, #b91c1c)',
    'linear-gradient(180deg, #f59e0b, #b45309)',
    'linear-gradient(180deg, #10b981, #047857)',
    'linear-gradient(180deg, #3b82f6, #1d4ed8)',
  ],
};

export const RhythmGame: React.FC<RhythmGameProps> = ({
  instrument,
  bpm,
  section,
  guideMode,
  songZeroLocalMs,
  studentName,
  onFinish,
  onExit,
}) => {
  const meta = INSTRUMENT_MAP[instrument];
  const built = useMemo(() => buildScore(section), [section]);
  const myNotes = built.notesByInstrument[instrument];
  const secPerBeat = 60 / bpm;
  const msPerBeat = secPerBeat * 1000;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [backingOn, setBackingOn] = useState(guideMode !== 'silent_self');
  const [selfGuideOn, setSelfGuideOn] = useState(guideMode === 'full_guide');
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [easyMode, setEasyMode] = useState(false);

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
  });

  const [pressedLanes, setPressedLanes] = useState<boolean[]>(() =>
    Array(meta.laneCount).fill(false)
  );

  // 가변 게임 상태 (60fps 루프에서 지연 없이 접근)
  const stateRef = useRef({
    noteStatus: new Map<string, 'pending' | 'perfect' | 'good' | 'miss'>(),
    scheduledAudioIds: new Set<string>(),
    scheduledClickBeats: new Set<number>(),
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
    backingOn,
    selfGuideOn,
    metronomeOn,
    easyMode,
  });

  useEffect(() => {
    stateRef.current.backingOn = backingOn;
    stateRef.current.selfGuideOn = selfGuideOn;
    stateRef.current.metronomeOn = metronomeOn;
    stateRef.current.easyMode = easyMode;
  }, [backingOn, selfGuideOn, metronomeOn, easyMode]);

  // 초기화
  useEffect(() => {
    const st = stateRef.current;
    st.noteStatus.clear();
    myNotes.forEach((n) => st.noteStatus.set(n.id, 'pending'));
    st.scheduledAudioIds.clear();
    st.scheduledClickBeats.clear();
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
    ensembleSynth.ensureContext();
  }, [myNotes]);

  const recordMeasureStat = (scoreMeasure: number, isHit: boolean) => {
    const wm = stateRef.current.weakMeasures;
    if (!wm[scoreMeasure]) wm[scoreMeasure] = { hits: 0, misses: 0 };
    if (isHit) wm[scoreMeasure].hits++;
    else wm[scoreMeasure].misses++;
  };

  const spawnParticles = (lane: number, color: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const laneW = canvas.width / meta.laneCount;
    const cx = lane * laneW + laneW / 2;
    const cy = canvas.height * 0.84;
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 4.5;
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
  };

  const handleLaneHit = useCallback(
    (laneIdx: number) => {
      const st = stateRef.current;
      if (st.finished) return;
      ensembleSynth.ensureContext();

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
      }, 110);

      const nowMs = Date.now();
      const nowBeat = (nowMs - songZeroLocalMs) / msPerBeat;

      // 가장 가까운 판정 대상 노트 찾기
      let bestNote: ScheduledNote | null = null;
      let bestAbsDiff = Infinity;
      let bestSignedDiff = 0;

      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        if (!st.easyMode && meta.laneCount > 1 && note.lane !== laneIdx) continue;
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

        // 실제 악기 음색으로 즉시 연주!
        ensembleSynth.playNote(
          instrument,
          bestNote.pitches,
          bestNote.dur * secPerBeat,
          0.72
        );

        const timingHint =
          Math.abs(bestSignedDiff) < 35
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
        spawnParticles(bestNote.lane, isPerfect ? '#fde047' : '#38bdf8');
      } else {
        // 빈 타격 시에도 악기가 반응하도록 아주 약한 터치음 재생
        if (instrument === 'snare_drum') {
          ensembleSynth.playNote('snare_drum', ['SNARE'], 0.1, 0.25);
        } else if (instrument === 'bass_drum') {
          ensembleSynth.playNote('bass_drum', ['BASS'], 0.2, 0.35);
        }
      }
    },
    [instrument, meta.laneCount, msPerBeat, myNotes, secPerBeat, songZeroLocalMs]
  );

  // 키보드 입력
  useEffect(() => {
    const keyMap: Record<string, number> =
      meta.laneCount === 1
        ? { Space: 0, KeyF: 0, KeyJ: 0, Enter: 0 }
        : meta.laneCount === 2
        ? { KeyF: 0, KeyD: 0, ArrowLeft: 0, KeyJ: 1, KeyK: 1, ArrowRight: 1, Space: 0 }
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
  }, [handleLaneHit, meta.laneCount]);

  // 메인 60fps 게임 + 오디오 스케줄링 루프
  useEffect(() => {
    let rafId = 0;
    let lastHudUpdate = 0;

    const finishGame = () => {
      const st = stateRef.current;
      if (st.finished) return;
      st.finished = true;

      // 남은 미처리 노트 Miss 처리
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
      const nowMs = Date.now();
      const nowBeat = (nowMs - songZeroLocalMs) / msPerBeat;

      // 1. 카운트인 & 메트로놈 오디오 스케줄링 (lookahead 0.25박)
      const audioNow = ensembleSynth.getCurrentTime();
      const lookaheadBeat = nowBeat + 0.28;

      for (let b = -4; b < built.totalBeats; b++) {
        if (b >= nowBeat - 0.05 && b <= lookaheadBeat && !st.scheduledClickBeats.has(b)) {
          st.scheduledClickBeats.add(b);
          const isCountIn = b < 0;
          if (isCountIn || st.metronomeOn) {
            const deltaSec = Math.max(0, (b - nowBeat) * secPerBeat);
            const isAccent = ((b % 4) + 4) % 4 === 0;
            ensembleSynth.playClick(isAccent, audioNow + deltaSec, isCountIn ? 0.42 : 0.16);
          }
        }
      }

      // 2. 합주 반주 (다른 5개 악기 + 옵션 시 내 악기 가이드) 오디오 스케줄링
      for (const note of built.allNotes) {
        if (note.absBeat < nowBeat - 0.05) continue;
        if (note.absBeat > lookaheadBeat) break;
        if (st.scheduledAudioIds.has(note.id)) continue;
        st.scheduledAudioIds.add(note.id);

        const isMine = note.instrument === instrument;
        const deltaSec = Math.max(0, (note.absBeat - nowBeat) * secPerBeat);

        if (!isMine && st.backingOn) {
          const vol =
            note.instrument === 'recorder_high'
              ? 0.36
              : note.instrument === 'bass_drum' || note.instrument === 'snare_drum'
              ? 0.3
              : 0.28;
          ensembleSynth.playNote(
            note.instrument,
            note.pitches,
            note.dur * secPerBeat,
            vol,
            audioNow + deltaSec
          );
        } else if (isMine && st.selfGuideOn) {
          ensembleSynth.playNote(
            note.instrument,
            note.pitches,
            note.dur * secPerBeat,
            0.22,
            audioNow + deltaSec
          );
        }
      }

      // 3. 놓친 노트 MISS 판정
      for (const note of myNotes) {
        if (st.noteStatus.get(note.id) !== 'pending') continue;
        const lateMs = (nowBeat - note.absBeat) * msPerBeat;
        if (lateMs > MISS_AFTER_MS) {
          st.noteStatus.set(note.id, 'miss');
          st.miss += 1;
          st.combo = 0;
          recordMeasureStat(note.scoreMeasure, false);
          ensembleSynth.playFeedbackChime('miss');
          st.judgeFx.push({
            text: 'MISS',
            color: '#f87171',
            lane: note.lane,
            createdAt: perfNow,
          });
        }
      }

      // 4. Canvas 렌더링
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
          const hitY = H * 0.84;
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
              grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
              grad.addColorStop(1, `rgba(56, 189, 248, ${0.35 * st.laneFlash[i]})`);
              ctx.fillStyle = grad;
              ctx.fillRect(i * laneW, hitY - 180, laneW, H - (hitY - 180));
              st.laneFlash[i] *= 0.84;
            }

            // 레인 구분선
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
                ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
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

          // 노트 렌더링
          for (const note of myNotes) {
            const status = st.noteStatus.get(note.id);
            if (status === 'perfect' || status === 'good') continue;
            const beatsUntil = note.absBeat - nowBeat;
            if (beatsUntil > VISIBLE_BEATS_AHEAD + 0.5) continue;
            if (beatsUntil + note.dur < -0.6) continue;

            const yHead = hitY - beatsUntil * pxPerBeat;
            const xLeft = note.lane * laneW + 10;
            const noteW = laneW - 20;

            // 긴 음(1.5박 이상) 꼬리(서스테인 바)
            if (note.dur >= 1.25 && meta.kind === 'melodic') {
              const tailH = Math.max(16, (note.dur - 0.15) * pxPerBeat);
              const yTop = yHead - tailH;
              ctx.fillStyle = `${note.color}55`;
              ctx.strokeStyle = `${note.color}cc`;
              ctx.lineWidth = 2;
              const tailX = xLeft + noteW * 0.2;
              const tailW = noteW * 0.6;
              ctx.beginPath();
              ctx.roundRect(tailX, yTop, tailW, tailH, 10);
              ctx.fill();
              ctx.stroke();
            }

            // 노트 헤드 알약
            const pillH = 38;
            ctx.save();
            if (status === 'miss') ctx.globalAlpha = 0.35;
            ctx.fillStyle = note.color;
            ctx.shadowColor = note.color;
            ctx.shadowBlur = 12;
            ctx.beginPath();
            ctx.roundRect(xLeft, yHead - pillH / 2, noteW, pillH, 12);
            ctx.fill();
            ctx.shadowBlur = 0;

            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 2;
            ctx.stroke();

            // 계이름 / 타악기 텍스트
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 16px "Noto Sans KR", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const label =
              instrument === 'snare_drum'
                ? note.lane === 0
                  ? '따 (왼)'
                  : '따 (오)'
                : instrument === 'bass_drum'
                ? '둥!'
                : note.solfege;
            ctx.fillText(label, xLeft + noteW / 2, yHead + 1);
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

          // 판정 텍스트 이펙트
          st.judgeFx = st.judgeFx.filter((fx) => perfNow - fx.createdAt < 520);
          for (const fx of st.judgeFx) {
            const age = (perfNow - fx.createdAt) / 520;
            const cx = fx.lane * laneW + laneW / 2;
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

          // 카운트다운 오버레이 (시작 전 4박)
          if (nowBeat < 0) {
            const countNum = Math.min(4, Math.max(1, Math.ceil(-nowBeat)));
            ctx.save();
            ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#fde047';
            ctx.font = '900 92px "Jua", "Noto Sans KR", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(countNum), W / 2, H * 0.42);
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 20px "Noto Sans KR", sans-serif';
            ctx.fillText('박자에 맞춰 준비하세요!', W / 2, H * 0.56);
            ctx.restore();
          }
        }
      }

      // 5. HUD 상태 업데이트 (약 12Hz)
      if (perfNow - lastHudUpdate > 80) {
        lastHudUpdate = perfNow;
        const mIdx = Math.min(
          built.measures.length - 1,
          Math.max(0, Math.floor(nowBeat / 4))
        );
        const mMeta = built.measures[mIdx];
        const countdown = nowBeat < 0 ? Math.min(4, Math.max(1, Math.ceil(-nowBeat))) : null;
        const progressPct = Math.min(100, Math.max(0, (nowBeat / built.totalBeats) * 100));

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
          countdown,
          progressPct,
        });
      }

      // 6. 종료 체크 (마지막 박자 + 1.5박 여유)
      if (nowBeat >= built.totalBeats + 1.5) {
        finishGame();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [built, instrument, meta.kind, meta.laneCount, msPerBeat, myNotes, onFinish, secPerBeat, songZeroLocalMs]);

  const padColors = LANE_PAD_COLORS[meta.laneCount] || LANE_PAD_COLORS[4];

  return (
    <div className="game-shell">
      {/* 상단 HUD */}
      <div className="game-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22 }}>{meta.emoji}</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              학교 가는 길 · <span style={{ color: '#fde047' }}>{meta.name}</span>
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              {studentName} · BPM {bpm} · {hud.partLabel} ({hud.playMeasure}/{built.totalMeasures}마디)
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>점수</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: '#38bdf8' }}>
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>콤보</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: '#fde047' }}>
              {hud.combo}
            </div>
          </div>
          <button
            className="btn btn-ghost"
            style={{
              padding: '7px 11px',
              fontSize: 12,
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
            }}
            onClick={onExit}
          >
            <LogOut size={15} /> 나가기
          </button>
        </div>
      </div>

      {/* 진행률 바 + 현재 가사/옵션 바 */}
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

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          maxWidth: 720,
          width: '100%',
          margin: '0 auto',
          padding: '8px 14px 4px',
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
            ♪ {hud.lyricLine || '합주 중...'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            onClick={() => setBackingOn((v) => !v)}
            style={{
              background: backingOn ? 'rgba(16,185,129,0.22)' : 'rgba(148,163,184,0.15)',
              color: backingOn ? '#6ee7b7' : '#94a3b8',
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
            {backingOn ? <Volume2 size={13} /> : <VolumeX size={13} />} 합주반주
          </button>
          <button
            onClick={() => setSelfGuideOn((v) => !v)}
            style={{
              background: selfGuideOn ? 'rgba(56,189,248,0.22)' : 'rgba(148,163,184,0.15)',
              color: selfGuideOn ? '#7dd3fc' : '#94a3b8',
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
            <Music2 size={13} /> 내악기가이드
          </button>
          <button
            onClick={() => setMetronomeOn((v) => !v)}
            style={{
              background: metronomeOn ? 'rgba(250,204,21,0.2)' : 'rgba(148,163,184,0.15)',
              color: metronomeOn ? '#fde047' : '#94a3b8',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            박자클릭 {metronomeOn ? 'ON' : 'OFF'}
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
              title="켜면 아무 버튼이나 눌러도 박자만 맞으면 연주됩니다"
            >
              <Sparkles size={13} /> 간편박자 {easyMode ? 'ON' : 'OFF'}
            </button>
          )}
        </div>
      </div>

      {/* 리듬 하이웨이 캔버스 */}
      <div className="game-canvas-wrap">
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      </div>

      {/* 하단 터치/키보드 패드 */}
      <div
        className="pad-bar"
        style={{ gridTemplateColumns: `repeat(${meta.laneCount}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: meta.laneCount }).map((_, idx) => (
          <button
            key={idx}
            type="button"
            className={`rhythm-pad ${pressedLanes[idx] ? 'pressed' : ''}`}
            style={{ background: padColors[idx] }}
            onPointerDown={(e) => {
              e.preventDefault();
              handleLaneHit(idx);
            }}
          >
            <span style={{ fontSize: 18 }}>{meta.laneLabels[idx]}</span>
            <span
              style={{
                fontSize: 11,
                opacity: 0.85,
                marginTop: 4,
                background: 'rgba(0,0,0,0.28)',
                padding: '2px 8px',
                borderRadius: 6,
              }}
            >
              키보드 {meta.laneKeys[idx]}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
