import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Radio,
  Volume2,
  CheckCircle2,
  Award,
  RotateCcw,
  Users,
  AlertTriangle,
  Wifi,
  ArrowLeft,
  UserCog,
} from 'lucide-react';
import {
  buildScore,
  INSTRUMENT_MAP,
  INSTRUMENTS,
  InstrumentId,
  SECTION_OPTIONS,
  SectionMode,
} from '../data/schoolRoadScore';
import { ensembleSynth } from '../audio/ensembleSynth';
import {
  getSectionBeatZeroSec,
  getSectionLeadInStartSec,
  getTextbookAudioUrl,
  TEXTBOOK_ORIG_BPM,
  TEXTBOOK_ORIG_SEC_PER_BEAT,
  textbookAudio,
  TextbookTrackMode,
  TRACK_MODE_OPTIONS,
} from '../audio/textbookAudio';
import {
  clockSync,
  GasConnectionStatus,
  joinRoom,
  RoomState,
  RosterStudent,
  submitPerformanceResult,
} from '../services/gasClient';
import { GameFinishedStats, RhythmGame } from './RhythmGame';

interface StudentViewProps {
  room: string;
  onRoomChange: (room: string) => void;
  gasStatus: GasConnectionStatus;
}

type StudentScreen = 'entry' | 'lobby' | 'solo_setup' | 'playing' | 'result';

interface ActiveSessionConfig {
  sessionId: string;
  bpm: number;
  section: SectionMode;
  trackMode: TextbookTrackMode;
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  songZeroLocalMs: number;
  isLiveEnsemble: boolean;
  forcedNotice?: string;
}

const GRADE_OPTIONS = [1, 2, 3, 4, 5, 6];
const CLASS_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);
const NUMBER_OPTIONS = Array.from({ length: 35 }, (_, i) => i + 1);

function parseGradeClass(roomCode: string): { grade: number; classNum: number } {
  const m = String(roomCode || '').match(/(\d+)\s*[-학년]\s*(\d+)/);
  if (m) {
    const g = Math.min(6, Math.max(1, Number(m[1]) || 5));
    const c = Math.min(12, Math.max(1, Number(m[2]) || 1));
    return { grade: g, classNum: c };
  }
  return { grade: 5, classNum: 1 };
}

function pickRandomInstrument(exclude?: InstrumentId): InstrumentId {
  const candidates = exclude
    ? INSTRUMENTS.filter((item) => item.id !== exclude)
    : INSTRUMENTS;
  return candidates[Math.floor(Math.random() * candidates.length)].id;
}

export const StudentView: React.FC<StudentViewProps> = ({
  room,
  onRoomChange,
  gasStatus,
}) => {
  // 입장 전 학반번호 입력 화면부터 시작 (입장 시 랜덤 악기 자동 배정 상태로 대기실 입장)
  const [screen, setScreen] = useState<StudentScreen>('entry');
  const [entryError, setEntryError] = useState('');
  const { grade, classNum } = useMemo(() => parseGradeClass(room), [room]);
  const [attendanceNum, setAttendanceNum] = useState<string>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const fromUrl = sp.get('num') || sp.get('number');
      if (fromUrl && /^\d+$/.test(fromUrl)) {
        const n = Number(fromUrl);
        if (n >= 1 && n <= 35) return String(n);
      }
      const saved = localStorage.getItem('musicrydme_attendance_num') || '';
      if (/^\d+$/.test(saved)) {
        const n = Number(saved);
        if (n >= 1 && n <= 35) return String(n);
      }
      return '';
    } catch {
      return '';
    }
  });
  const [fallbackCode] = useState(
    () => String(10 + Math.floor(Math.random() * 90))
  );
  const [instrument, setInstrument] = useState<InstrumentId>(() => pickRandomInstrument());
  const [isRandomAssigned, setIsRandomAssigned] = useState(true);

  // 혼자 연습 설정 (교과서 원곡 기본 110 BPM)
  const [soloBpm, setSoloBpm] = useState(TEXTBOOK_ORIG_BPM);
  const [soloSection, setSoloSection] = useState<SectionMode>('full');
  const [soloTrackMode, setSoloTrackMode] = useState<TextbookTrackMode>('ensemble');

  // 실시간 대기실 상태
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [syncError, setSyncError] = useState('');
  const [lobbyNotice, setLobbyNotice] = useState('');
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);
  const lastStartedSessionIdRef = useRef<string>('');
  const previewTimersRef = useRef<number[]>([]);

  // 학생 표시 이름 및 서버 전송용 학번 표기
  const displayName = attendanceNum
    ? `${grade}학년 ${classNum}반 ${attendanceNum}번`
    : `${grade}학년 ${classNum}반 (번호 미선택)`;
  const serverStudentName = attendanceNum
    ? `${grade}-${classNum} ${attendanceNum}번`
    : `${grade}-${classNum} 학생${fallbackCode}`;

  // 폴링 루프에서 최신 상태를 안정적으로 참조하기 위한 refs
  const screenRef = useRef<StudentScreen>(screen);
  const activeSessionRef = useRef<ActiveSessionConfig | null>(activeSession);
  const serverStudentNameRef = useRef<string>(serverStudentName);
  const instrumentRef = useRef<InstrumentId>(instrument);

  // 결과 화면 상태
  const [lastResult, setLastResult] = useState<GameFinishedStats | null>(null);
  const [uploadState, setUploadState] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');

  const meta = INSTRUMENT_MAP[instrument];
  const scorePreview = useMemo(() => buildScore('full'), []);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  useEffect(() => {
    serverStudentNameRef.current = serverStudentName;
  }, [serverStudentName]);

  useEffect(() => {
    instrumentRef.current = instrument;
  }, [instrument]);

  useEffect(() => {
    try {
      localStorage.setItem('musicrydme_attendance_num', attendanceNum);
    } catch {
      // ignore
    }
  }, [attendanceNum]);

  const handleGradeChange = (nextGrade: number) => {
    onRoomChange(`${nextGrade}-${classNum}`);
  };

  const handleClassChange = (nextClass: number) => {
    onRoomChange(`${grade}-${nextClass}`);
  };

  const clearPreviewTimers = () => {
    previewTimersRef.current.forEach((id) => window.clearTimeout(id));
    previewTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearPreviewTimers();
  }, []);

  // 대기실 입장 이후에는 어느 화면(대기실 / 혼자 연습 설정 / 혼자 연습 중 / 결과 화면)에 있든 교사 전체 합주 신호를 상시 수신
  const hasEnteredRoom = screen !== 'entry';

  useEffect(() => {
    if (!hasEnteredRoom) return;
    let alive = true;

    const poll = async () => {
      try {
        const curScreen = screenRef.current;
        const curSession = activeSessionRef.current;
        const curName = serverStudentNameRef.current;
        const curInstrument = instrumentRef.current;
        const readyState =
          curScreen === 'playing'
            ? curSession?.isLiveEnsemble
              ? 'playing'
              : 'practicing'
            : 'ready';

        const res = await joinRoom(room, curName, curInstrument, readyState);
        if (!alive) return;
        setSyncError('');
        setRoster(res.roster || []);
        setRoomState(res.state);

        // 비동기 응답 후 최신 화면/세션 상태 재확인
        const latestScreen = screenRef.current;
        const latestSession = activeSessionRef.current;

        // 1. 교사가 전체 합주 시작 신호를 보냈을 때 -> 하던 작업 즉시 중지 후 리듬게임 시작 화면으로 강제 전환
        if (
          res.state &&
          res.state.status === 'playing' &&
          res.state.sessionId &&
          res.state.sessionId !== lastStartedSessionIdRef.current
        ) {
          const localStart = clockSync.toLocalTime(res.state.startAtServerMs);
          // 이미 40초 이상 지난 오래된 세션은 무시
          if (Date.now() - localStart < 40000) {
            lastStartedSessionIdRef.current = res.state.sessionId;

            // 진행 중이던 혼자 연습 음원 / 미리듣기 즉시 강제 종료
            clearPreviewTimers();
            textbookAudio.stop();
            ensembleSynth.ensureContext();

            const wasInterrupted = latestScreen !== 'lobby';
            const forcedNotice = wasInterrupted
              ? '📢 선생님이 전체 합주를 시작했어요! 진행 중이던 화면을 멈추고 합주 리듬게임으로 전환했습니다.'
              : '📢 선생님이 전체 합주를 시작했어요! 카운트다운에 맞춰 함께 연주해요!';

            setLobbyNotice('');
            setActiveSession({
              sessionId: res.state.sessionId,
              bpm: res.state.bpm || TEXTBOOK_ORIG_BPM,
              section: (res.state.section as SectionMode) || 'full',
              trackMode:
                res.state.guideMode === 'full_guide'
                  ? 'part_focus'
                  : res.state.guideMode === 'silent_self'
                  ? 'mr'
                  : 'ensemble',
              guideMode: res.state.guideMode || 'backing',
              songZeroLocalMs: localStart,
              isLiveEnsemble: true,
              forcedNotice,
            });
            setScreen('playing');
            return;
          }
        }

        // 2. 전체 합주 연주 중 교사가 [합주 중지]를 누르면 즉시 멈추고 대기실로 복귀
        if (
          latestScreen === 'playing' &&
          latestSession?.isLiveEnsemble &&
          res.state &&
          res.state.status === 'lobby'
        ) {
          textbookAudio.stop();
          setActiveSession(null);
          setLobbyNotice('선생님이 합주를 중지하여 대기실로 돌아왔습니다.');
          setScreen('lobby');
        }
      } catch (err) {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : String(err);
        setSyncError(
          msg === 'GAS_NOT_DEPLOYED'
            ? '구글 앱스크립트(Code.gs)가 아직 배포되지 않았습니다. 아래 "혼자 연습하기"는 바로 사용할 수 있어요!'
            : '서버와 통신 중입니다. 잠시 후 다시 시도합니다...'
        );
      }
    };

    poll();
    const timer = window.setInterval(poll, 1200);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [hasEnteredRoom, room, instrument, attendanceNum, fallbackCode]);

  const previewInstrumentSound = (id: InstrumentId) => {
    clearPreviewTimers();
    ensembleSynth.ensureContext();
    const schedule = (fn: () => void, ms: number) => {
      const tid = window.setTimeout(fn, ms);
      previewTimersRef.current.push(tid);
    };
    if (id === 'recorder_high') {
      ensembleSynth.playNote(id, ['G4'], 0.28, 0.6);
      schedule(() => ensembleSynth.playNote(id, ['B4'], 0.25, 0.6), 220);
      schedule(() => ensembleSynth.playNote(id, ['C5'], 0.4, 0.6), 420);
    } else if (id === 'recorder_low') {
      ensembleSynth.playNote(id, ['E4'], 0.3, 0.6);
      schedule(() => ensembleSynth.playNote(id, ['G4'], 0.4, 0.6), 240);
    } else if (id === 'accordion') {
      ensembleSynth.playNote(id, ['C4'], 0.3, 0.6);
      schedule(() => ensembleSynth.playNote(id, ['E4', 'G4'], 0.45, 0.6), 260);
    } else if (id === 'xylophone') {
      ensembleSynth.playNote(id, ['E4'], 0.2, 0.65);
      schedule(() => ensembleSynth.playNote(id, ['G4'], 0.2, 0.65), 150);
      schedule(() => ensembleSynth.playNote(id, ['C5'], 0.35, 0.65), 300);
    } else if (id === 'snare_drum') {
      ensembleSynth.playNote(id, ['SNARE'], 0.15, 0.7);
      schedule(() => ensembleSynth.playNote(id, ['SNARE'], 0.15, 0.7), 160);
    } else {
      ensembleSynth.playNote(id, ['BASS'], 0.3, 0.85);
    }
  };

  const selectInstrument = (id: InstrumentId, isRandom = false) => {
    setInstrument(id);
    setIsRandomAssigned(isRandom);
    previewInstrumentSound(id);
  };

  const enterLobby = () => {
    if (!attendanceNum) {
      setEntryError('출석번호를 선택해 주세요!');
      return;
    }
    setEntryError('');
    ensembleSynth.ensureContext();
    setScreen('lobby');
  };

  const startSoloPractice = () => {
    ensembleSynth.ensureContext();
    const url = getTextbookAudioUrl(soloTrackMode, instrument);
    const leadStartSec = getSectionLeadInStartSec(soloSection);
    const beatZeroSec = getSectionBeatZeroSec(soloSection);
    const rate = Math.max(0.6, Math.min(1.3, soloBpm / (60 / TEXTBOOK_ORIG_SEC_PER_BEAT)));
    const introRealMs = ((beatZeroSec - leadStartSec) / rate) * 1000;

    // 버튼 클릭 제스처 안에서 교과서 MP3를 즉시 재생 시작(자동재생 차단 방지!)
    textbookAudio.startFrom(url, leadStartSec, soloBpm, 0.9);

    setActiveSession({
      sessionId: `SOLO_${Date.now()}`,
      bpm: soloBpm,
      section: soloSection,
      trackMode: soloTrackMode,
      guideMode: 'backing',
      songZeroLocalMs: Date.now() + introRealMs,
      isLiveEnsemble: false,
    });
    setScreen('playing');
  };

  const handleFinish = async (stats: GameFinishedStats) => {
    setLastResult(stats);
    setScreen('result');

    if (activeSession) {
      setUploadState('sending');
      try {
        await submitPerformanceResult({
          sessionId: activeSession.sessionId,
          room,
          studentName: serverStudentName,
          instrument,
          bpm: activeSession.bpm,
          section: activeSession.section,
          score: stats.score,
          accuracy: stats.accuracy,
          perfect: stats.perfect,
          good: stats.good,
          miss: stats.miss,
          maxCombo: stats.maxCombo,
          avgOffsetMs: stats.avgOffsetMs,
          weakMeasures: stats.weakMeasures,
        });
        setUploadState('saved');
      } catch {
        setUploadState('failed');
      }
    }
  };

  if (screen === 'playing' && activeSession) {
    return (
      <RhythmGame
        key={activeSession.sessionId}
        instrument={instrument}
        bpm={activeSession.bpm}
        section={activeSession.section}
        trackMode={activeSession.trackMode}
        guideMode={activeSession.guideMode}
        songZeroLocalMs={activeSession.songZeroLocalMs}
        isLiveEnsemble={activeSession.isLiveEnsemble}
        studentName={displayName}
        forcedNotice={activeSession.forcedNotice}
        onFinish={handleFinish}
        onOpenSoloSettings={
          !activeSession.isLiveEnsemble
            ? () => {
                textbookAudio.stop();
                setActiveSession(null);
                setScreen('solo_setup');
              }
            : undefined
        }
        onExit={() => {
          textbookAudio.stop();
          setActiveSession(null);
          setScreen('lobby');
        }}
      />
    );
  }

  if (screen === 'result' && lastResult) {
    const grade =
      lastResult.accuracy >= 92
        ? { label: 'S', color: '#f59e0b', msg: '완벽한 합주 실력이에요! 최고!' }
        : lastResult.accuracy >= 80
        ? { label: 'A', color: '#10b981', msg: '아주 잘했어요! 리듬감이 훌륭해요.' }
        : lastResult.accuracy >= 65
        ? { label: 'B', color: '#3b82f6', msg: '좋아요! 조금만 더 연습하면 S등급!' }
        : { label: 'C', color: '#8b5cf6', msg: '끝까지 완주했어요! 천천히 다시 연습해 봐요.' };

    const weakList = Object.entries(lastResult.weakMeasures)
      .filter(([, s]) => s.misses > 0)
      .sort((a, b) => b[1].misses - a[1].misses)
      .slice(0, 4);

    const timingLabel =
      Math.abs(lastResult.avgOffsetMs) <= 25
        ? '박자가 아주 정확해요!'
        : lastResult.avgOffsetMs < 0
        ? `평균 ${Math.abs(lastResult.avgOffsetMs)}ms 조금 빠른 편이에요`
        : `평균 ${lastResult.avgOffsetMs}ms 조금 느린 편이에요`;

    return (
      <div className="container" style={{ maxWidth: 720 }}>
        <div className="card" style={{ padding: 28, textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Award size={22} color={grade.color} />
            <span style={{ fontWeight: 800, color: '#475569' }}>
              〈학교 가는 길〉 · {meta.name} 연주 리포트
            </span>
          </div>

          <div
            className="font-display"
            style={{
              fontSize: 78,
              lineHeight: 1.05,
              color: grade.color,
              margin: '6px 0',
            }}
          >
            {grade.label}
          </div>
          <p style={{ margin: '0 0 20px', fontWeight: 700, fontSize: 17 }}>{grade.msg}</p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 10,
              marginBottom: 18,
            }}
          >
            {[
              { label: '총점', value: lastResult.score.toLocaleString(), color: '#2563eb' },
              { label: '정확도', value: `${lastResult.accuracy}%`, color: '#059669' },
              { label: '최대 콤보', value: `${lastResult.maxCombo}`, color: '#d97706' },
              {
                label: 'P / G / M',
                value: `${lastResult.perfect}/${lastResult.good}/${lastResult.miss}`,
                color: '#475569',
              },
            ].map((box) => (
              <div
                key={box.label}
                style={{
                  background: '#f8fafc',
                  borderRadius: 14,
                  padding: '12px 8px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>{box.label}</div>
                <div style={{ fontSize: 19, fontWeight: 900, color: box.color, marginTop: 4 }}>
                  {box.value}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              background: '#eff6ff',
              borderRadius: 14,
              padding: 14,
              textAlign: 'left',
              marginBottom: 18,
              fontSize: 14,
            }}
          >
            <div style={{ fontWeight: 800, marginBottom: 4 }}>⏱️ 내 박자 분석: {timingLabel}</div>
            {weakList.length > 0 ? (
              <div style={{ color: '#334155' }}>
                🎯 다시 연습하면 좋은 마디:{' '}
                {weakList.map(([m, s]) => (
                  <span
                    key={m}
                    className="badge badge-amber"
                    style={{ marginRight: 6, marginTop: 4 }}
                  >
                    {m}마디 (미스 {s.misses}회)
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ color: '#047857', fontWeight: 700 }}>
                🌟 모든 마디를 실수 없이 완벽하게 연주했어요!
              </div>
            )}
          </div>

          <div style={{ marginBottom: 20, fontSize: 13 }}>
            {uploadState === 'sending' && (
              <span className="badge badge-blue">선생님 분석 시트로 결과 전송 중...</span>
            )}
            {uploadState === 'saved' && (
              <span className="badge badge-green">
                <CheckCircle2 size={14} /> 선생님 구글 시트에 연주 기록이 저장되었어요!
              </span>
            )}
            {uploadState === 'failed' && (
              <span className="badge badge-amber">
                오프라인 연습 결과입니다 (Apps Script 배포 후 자동 저장됩니다)
              </span>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setScreen('lobby')}>
              <Radio size={17} /> 합주 대기실로 돌아가기
            </button>
            <button className="btn btn-accent" onClick={startSoloPractice}>
              <RotateCcw size={17} /> 혼자 다시 연습하기
            </button>
            <button className="btn btn-ghost" onClick={() => setScreen('solo_setup')}>
              혼자 연습 설정
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'lobby') {
    const countsByInst: Record<string, number> = {};
    roster.forEach((r) => {
      countsByInst[r.instrument] = (countsByInst[r.instrument] || 0) + 1;
    });

    return (
      <div className="container" style={{ maxWidth: 860 }}>
        <div className="card" style={{ padding: 26 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 16,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="pulse-dot" style={{ background: '#10b981' }} />
                <span style={{ fontWeight: 800, color: '#059669', fontSize: 14 }}>
                  합주 대기실 입장 완료 · 교사 시작 신호 대기 중 ({grade}학년 {classNum}반)
                </span>
                <span className={`badge ${isRandomAssigned ? 'badge-blue' : 'badge-green'}`}>
                  {isRandomAssigned ? '🎲 랜덤 악기 배정됨' : '직접 선택한 악기'}
                </span>
              </div>
              <h2
                className="font-display"
                style={{
                  margin: '8px 0 0',
                  fontSize: 27,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <img
                  src={meta.image}
                  alt={meta.name}
                  style={{
                    width: 44,
                    height: 44,
                    objectFit: 'contain',
                    background: '#f8fafc',
                    borderRadius: 12,
                    border: `2px solid ${meta.color}`,
                    padding: 4,
                  }}
                />
                <span>
                  {displayName} · <span style={{ color: meta.color }}>{meta.name}</span> 준비 완료!
                </span>
              </h2>
            </div>
            <button className="btn btn-ghost" onClick={() => setScreen('entry')}>
              <UserCog size={16} /> 학반번호 변경
            </button>
          </div>

          {lobbyNotice && (
            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #93c5fd',
                borderRadius: 14,
                padding: '10px 14px',
                marginBottom: 14,
                color: '#1d4ed8',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              ℹ️ {lobbyNotice}
            </div>
          )}

          {syncError && (
            <div
              style={{
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderRadius: 14,
                padding: 12,
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: '#92400e',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={18} />
              <span>{syncError}</span>
            </div>
          )}

          {/* 대기 안내 박스 */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a, #1e293b)',
              color: '#f8fafc',
              borderRadius: 18,
              padding: 20,
              marginBottom: 20,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>
              📢 선생님이 [일제 합주 시작!]을 누르면 혼자 연습 중이어도 자동으로 멈추고 합주가 시작됩니다!
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.6 }}>
              • 소리가 잘 들리는지 아래 <strong>[내 악기 소리 테스트]</strong>를 눌러 확인하세요.
              <br />• 조작 방법: 화면 하단 버튼 터치 또는 키보드{' '}
              <strong>{meta.laneKeys.join(' / ')}</strong> 키
              {roomState?.bpm ? ` · 현재 합주 설정: BPM ${roomState.bpm}` : ''}
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                className="btn btn-success"
                onClick={() => previewInstrumentSound(instrument)}
              >
                <Volume2 size={17} /> 내 악기 소리 테스트
              </button>
              <button className="btn btn-accent" onClick={() => setScreen('solo_setup')}>
                <Play size={17} /> 기다리는 동안 혼자 연습
              </button>
            </div>
          </div>

          {/* 우리 반 악기별 접속 현황 + 원클릭 악기 변경 */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                <Users size={18} color="#2563eb" />
                <span>우리 반 악기별 접속 현황 ({roster.length}명)</span>
              </div>
              <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                다른 악기 카드를 누르면 대기실에서 바로 변경할 수 있어요
              </span>
            </div>
            <div className="grid-instruments">
              {INSTRUMENTS.map((item) => {
                const selected = item.id === instrument;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectInstrument(item.id, false)}
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      background: selected ? `${item.color}14` : '#f8fafc',
                      border: selected ? `2.5px solid ${item.color}` : '1px solid #e2e8f0',
                      borderRadius: 14,
                      padding: 12,
                      transition: 'all 0.12s ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontWeight: 800,
                      }}
                    >
                      <span style={{ color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <img
                          src={item.image}
                          alt={item.shortName}
                          style={{
                            width: 34,
                            height: 34,
                            objectFit: 'contain',
                            background: '#fff',
                            borderRadius: 9,
                            border: '1px solid #e2e8f0',
                            padding: 3,
                            flexShrink: 0,
                          }}
                        />
                        <span>
                          {item.shortName}
                          {selected ? ' ✓' : ''}
                        </span>
                      </span>
                      <span style={{ color: item.color }}>{countsByInst[item.id] || 0}명</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                      {item.roleDesc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 기다리는 동안 혼자 연습 설정 화면 (기존 연습 상세 설정을 이곳으로 통합)
  if (screen === 'solo_setup') {
    return (
      <div className="container">
        <div className="card" style={{ padding: 24, marginBottom: 18 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 18,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className="pulse-dot" style={{ background: '#10b981' }} />
                <span style={{ fontWeight: 800, color: '#059669', fontSize: 13 }}>
                  교사 시작 신호 계속 대기 중 · 합주 시작 시 자동 전환 ({displayName})
                </span>
              </div>
              <h2 className="font-display" style={{ margin: 0, fontSize: 28 }}>
                🎧 기다리는 동안 혼자 연습
              </h2>
              <p style={{ margin: '4px 0 0', color: '#475569', fontSize: 14 }}>
                연습할 악기, 교과서 음원, 연주 구간, 빠르기를 골라 혼자 연습해 보세요!
              </p>
            </div>
            <button className="btn btn-ghost" onClick={() => setScreen('lobby')}>
              <ArrowLeft size={16} /> 대기실로 돌아가기
            </button>
          </div>

          {/* 1. 6개 악기 선택 카드 */}
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>
            1. 연습할 악기 선택 (카드를 누르면 소리를 미리 들을 수 있어요!)
          </div>
          <div className="grid-instruments" style={{ marginBottom: 20 }}>
            {INSTRUMENTS.map((item) => {
              const selected = item.id === instrument;
              const noteCount = scorePreview.notesByInstrument[item.id].length;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`inst-card ${selected ? 'selected' : ''}`}
                  style={{ ['--inst-color' as string]: item.color }}
                  onClick={() => selectInstrument(item.id, false)}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{
                        width: 48,
                        height: 48,
                        objectFit: 'contain',
                        background: '#f8fafc',
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        padding: 4,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: item.color,
                        background: `${item.color}18`,
                        padding: '3px 8px',
                        borderRadius: 999,
                      }}
                    >
                      전곡 {noteCount}노트
                    </span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 17, color: '#0f172a' }}>
                    {item.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                    {item.roleDesc}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>
                    키보드: {item.laneKeys.join(' · ')}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2. 음원 / 구간 / 빠르기 상세 설정 */}
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>
            2. 교과서 음원 · 연주 구간 · 빠르기 설정
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
              marginBottom: 22,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6, color: '#475569' }}>
                교과서 음원 선택
              </label>
              <select
                value={soloTrackMode}
                onChange={(e) => setSoloTrackMode(e.target.value as TextbookTrackMode)}
                style={{
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 12,
                  border: '2px solid #cbd5e1',
                  fontWeight: 700,
                  fontSize: 14,
                  background: '#fff',
                }}
              >
                {TRACK_MODE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    🎵 {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6, color: '#475569' }}>
                연주 구간 선택
              </label>
              <select
                value={soloSection}
                onChange={(e) => setSoloSection(e.target.value as SectionMode)}
                style={{
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 12,
                  border: '2px solid #cbd5e1',
                  fontWeight: 700,
                  fontSize: 14,
                  background: '#fff',
                }}
              >
                {SECTION_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6, color: '#475569' }}>
                빠르기 (BPM)
              </label>
              <select
                value={soloBpm}
                onChange={(e) => setSoloBpm(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 12,
                  border: '2px solid #cbd5e1',
                  fontWeight: 700,
                  fontSize: 14,
                  background: '#fff',
                }}
              >
                <option value={82}>느리게 연습 (82 BPM)</option>
                <option value={94}>보통 연습 (94 BPM)</option>
                <option value={110}>교과서 원곡 빠르기 (110 BPM)</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              paddingTop: 14,
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <button className="btn btn-ghost" onClick={() => setScreen('lobby')}>
              <ArrowLeft size={17} /> 대기실로 돌아가기
            </button>
            <button
              className="btn btn-accent"
              style={{ fontSize: 17, padding: '14px 28px' }}
              onClick={startSoloPractice}
            >
              <Play size={19} /> 혼자 연습 시작하기 (교과서 음원)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 기본 첫 화면 (entry): 대기실 입장 전 학년 · 반 · 출석번호 입력
  return (
    <div className="container" style={{ maxWidth: 600 }}>
      <div className="card" style={{ padding: 28, marginTop: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 18,
          }}
        >
          <div>
            <span className="badge badge-blue" style={{ marginBottom: 8 }}>
              지학사 5학년 음악 76~77쪽
            </span>
            <h1 className="font-display" style={{ margin: 0, fontSize: 30 }}>
              학교 가는 길 · 기악합주 입장
            </h1>
            <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 14 }}>
              학년 · 반 · 출석번호를 선택하고 합주 대기실에 입장하세요!
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Wifi size={15} color={gasStatus === 'connected' ? '#10b981' : '#f59e0b'} />
            <span
              className={`badge ${
                gasStatus === 'connected' ? 'badge-green' : 'badge-amber'
              }`}
            >
              {gasStatus === 'connected' ? '합주 서버 연결됨' : '연결 확인 중'}
            </span>
          </div>
        </div>

        {/* 학년 / 반 / 출석번호 드롭다운 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <label
              style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 6 }}
            >
              학년
            </label>
            <select
              value={grade}
              onChange={(e) => handleGradeChange(Number(e.target.value))}
              style={{
                width: '100%',
                padding: '13px 12px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontSize: 16,
                fontWeight: 800,
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 6 }}
            >
              반
            </label>
            <select
              value={classNum}
              onChange={(e) => handleClassChange(Number(e.target.value))}
              style={{
                width: '100%',
                padding: '13px 12px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontSize: 16,
                fontWeight: 800,
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              {CLASS_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}반
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 13,
                fontWeight: 800,
                marginBottom: 6,
                color: attendanceNum ? '#0f172a' : '#2563eb',
              }}
            >
              출석번호
            </label>
            <select
              value={attendanceNum}
              onChange={(e) => {
                setAttendanceNum(e.target.value);
                if (e.target.value) setEntryError('');
              }}
              style={{
                width: '100%',
                padding: '13px 12px',
                borderRadius: 12,
                border: entryError
                  ? '2px solid #ef4444'
                  : attendanceNum
                  ? '2px solid #cbd5e1'
                  : '2px solid #2563eb',
                fontSize: 16,
                fontWeight: 800,
                background: '#fff',
                color: attendanceNum ? '#0f172a' : '#2563eb',
                cursor: 'pointer',
              }}
            >
              <option value="">번호 선택</option>
              {NUMBER_OPTIONS.map((n) => (
                <option key={n} value={String(n)}>
                  {n}번
                </option>
              ))}
            </select>
          </div>
        </div>

        {entryError && (
          <div
            style={{
              color: '#dc2626',
              fontSize: 13,
              fontWeight: 800,
              marginBottom: 14,
            }}
          >
            ⚠️ {entryError}
          </div>
        )}

        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 14,
            padding: '12px 14px',
            marginBottom: 20,
            fontSize: 13,
            color: '#1e40af',
            fontWeight: 700,
            lineHeight: 1.5,
          }}
        >
          🎲 입장하면 6개 악기 중 하나가 <strong>랜덤으로 자동 배정</strong>된 상태로 합주 대기실에 들어갑니다!
        </div>

        <button
          className="btn btn-primary"
          style={{ width: '100%', fontSize: 18, padding: '15px 24px', justifyContent: 'center' }}
          onClick={enterLobby}
        >
          <Radio size={20} /> 합주 대기실 입장하기
        </button>
      </div>
    </div>
  );
};
