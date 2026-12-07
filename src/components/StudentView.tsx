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

type StudentScreen = 'setup' | 'lobby' | 'playing' | 'result';

interface ActiveSessionConfig {
  sessionId: string;
  bpm: number;
  section: SectionMode;
  trackMode: TextbookTrackMode;
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  songZeroLocalMs: number;
  isLiveEnsemble: boolean;
}

export const StudentView: React.FC<StudentViewProps> = ({
  room,
  onRoomChange,
  gasStatus,
}) => {
  const [screen, setScreen] = useState<StudentScreen>('setup');
  const [studentName, setStudentName] = useState(() => {
    try {
      return localStorage.getItem('musicrydme_student_name') || '';
    } catch {
      return '';
    }
  });
  const [instrument, setInstrument] = useState<InstrumentId>(() => {
    try {
      const saved = localStorage.getItem('musicrydme_instrument') as InstrumentId | null;
      return saved && INSTRUMENT_MAP[saved] ? saved : 'recorder_high';
    } catch {
      return 'recorder_high';
    }
  });

  // 혼자 연습 설정 (교과서 원곡 기본 110 BPM)
  const [soloBpm, setSoloBpm] = useState(TEXTBOOK_ORIG_BPM);
  const [soloSection, setSoloSection] = useState<SectionMode>('full');
  const [soloTrackMode, setSoloTrackMode] = useState<TextbookTrackMode>('ensemble');

  // 실시간 대기실 상태
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [syncError, setSyncError] = useState('');
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);
  const lastStartedSessionIdRef = useRef<string>('');

  // 결과 화면 상태
  const [lastResult, setLastResult] = useState<GameFinishedStats | null>(null);
  const [uploadState, setUploadState] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');

  const meta = INSTRUMENT_MAP[instrument];
  const scorePreview = useMemo(() => buildScore('full'), []);

  useEffect(() => {
    try {
      localStorage.setItem('musicrydme_student_name', studentName);
      localStorage.setItem('musicrydme_instrument', instrument);
    } catch {
      // ignore
    }
  }, [studentName, instrument]);

  // 대기실(lobby)에 있을 때 교사 일제 시작 신호 폴링 & 출석 하트비트
  useEffect(() => {
    if (screen !== 'lobby') return;
    let alive = true;

    const poll = async () => {
      try {
        const res = await joinRoom(
          room,
          studentName.trim() || '익명 학생',
          instrument,
          'ready'
        );
        if (!alive) return;
        setSyncError('');
        setRoster(res.roster || []);
        setRoomState(res.state);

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
            ensembleSynth.ensureContext();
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
            });
            setScreen('playing');
          }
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
    const timer = window.setInterval(poll, 1400);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [screen, room, studentName, instrument]);

  const previewInstrumentSound = (id: InstrumentId) => {
    ensembleSynth.ensureContext();
    if (id === 'recorder_high') {
      ensembleSynth.playNote(id, ['G4'], 0.28, 0.6);
      setTimeout(() => ensembleSynth.playNote(id, ['B4'], 0.25, 0.6), 220);
      setTimeout(() => ensembleSynth.playNote(id, ['C5'], 0.4, 0.6), 420);
    } else if (id === 'recorder_low') {
      ensembleSynth.playNote(id, ['E4'], 0.3, 0.6);
      setTimeout(() => ensembleSynth.playNote(id, ['G4'], 0.4, 0.6), 240);
    } else if (id === 'accordion') {
      ensembleSynth.playNote(id, ['C4'], 0.3, 0.6);
      setTimeout(() => ensembleSynth.playNote(id, ['E4', 'G4'], 0.45, 0.6), 260);
    } else if (id === 'xylophone') {
      ensembleSynth.playNote(id, ['E4'], 0.2, 0.65);
      setTimeout(() => ensembleSynth.playNote(id, ['G4'], 0.2, 0.65), 150);
      setTimeout(() => ensembleSynth.playNote(id, ['C5'], 0.35, 0.65), 300);
    } else if (id === 'snare_drum') {
      ensembleSynth.playNote(id, ['SNARE'], 0.15, 0.7);
      setTimeout(() => ensembleSynth.playNote(id, ['SNARE'], 0.15, 0.7), 160);
    } else {
      ensembleSynth.playNote(id, ['BASS'], 0.3, 0.85);
    }
  };

  const enterLobby = () => {
    ensembleSynth.ensureContext();
    if (!studentName.trim()) {
      alert('이름이나 번호를 입력해 주세요! (예: 5번 민수)');
      return;
    }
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
          studentName: studentName.trim() || '익명 학생',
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
        instrument={instrument}
        bpm={activeSession.bpm}
        section={activeSession.section}
        trackMode={activeSession.trackMode}
        guideMode={activeSession.guideMode}
        songZeroLocalMs={activeSession.songZeroLocalMs}
        isLiveEnsemble={activeSession.isLiveEnsemble}
        studentName={studentName.trim() || '학생'}
        onFinish={handleFinish}
        onExit={() => setScreen(activeSession.isLiveEnsemble ? 'lobby' : 'setup')}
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
            <button className="btn btn-ghost" onClick={() => setScreen('setup')}>
              악기 바꾸기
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
      <div className="container" style={{ maxWidth: 820 }}>
        <div className="card" style={{ padding: 26 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 18,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pulse-dot" style={{ background: '#10b981' }} />
                <span style={{ fontWeight: 800, color: '#059669', fontSize: 14 }}>
                  교사 일제 시작 신호 대기 중 (방 코드: {room})
                </span>
              </div>
              <h2 className="font-display" style={{ margin: '6px 0 0', fontSize: 28 }}>
                {meta.emoji} {studentName} · {meta.name} 준비 완료!
              </h2>
            </div>
            <button className="btn btn-ghost" onClick={() => setScreen('setup')}>
              악기/이름 변경
            </button>
          </div>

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
              📢 선생님이 [일제 합주 시작!]을 누르면 4박 카운트인 후 자동으로 시작됩니다!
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
              <button className="btn btn-accent" onClick={startSoloPractice}>
                <Play size={17} /> 기다리는 동안 혼자 연습
              </button>
            </div>
          </div>

          {/* 우리 반 악기별 접속 현황 */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 800,
                marginBottom: 10,
              }}
            >
              <Users size={18} color="#2563eb" />
              <span>함께 기다리는 우리 반 친구들 ({roster.length}명)</span>
            </div>
            <div className="grid-instruments">
              {INSTRUMENTS.map((item) => (
                <div
                  key={item.id}
                  style={{
                    background: item.id === instrument ? '#eff6ff' : '#f8fafc',
                    border:
                      item.id === instrument ? `2px solid ${item.color}` : '1px solid #e2e8f0',
                    borderRadius: 14,
                    padding: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                    <span>
                      {item.emoji} {item.shortName}
                    </span>
                    <span style={{ color: item.color }}>{countsByInst[item.id] || 0}명</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 기본 화면: 이름 입력 + 6개 악기 선택
  return (
    <div className="container">
      <div className="card" style={{ padding: 24, marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 18,
          }}
        >
          <div>
            <span className="badge badge-blue" style={{ marginBottom: 8 }}>
              지학사 5학년 음악 76~77쪽
            </span>
            <h1 className="font-display" style={{ margin: 0, fontSize: 32 }}>
              학교 가는 길 · 기악합주 리듬게임
            </h1>
            <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 14 }}>
              내가 연주할 악기를 고르고 합주 대기실에 입장하세요. 선생님이 시작을 누르면 반 전체가
              일제히 합주합니다!
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wifi size={16} color={gasStatus === 'connected' ? '#10b981' : '#f59e0b'} />
            <span
              className={`badge ${
                gasStatus === 'connected' ? 'badge-green' : 'badge-amber'
              }`}
            >
              {gasStatus === 'connected'
                ? '실시간 합주 서버 연결됨'
                : '혼자 연습 가능 (서버 배포 대기)'}
            </span>
          </div>
        </div>

        {/* 학생 정보 & 방 코드 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr 1fr',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <label
              style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 6 }}
            >
              내 이름 (또는 번호 + 이름)
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="예: 3번 김민수"
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontSize: 15,
                fontWeight: 600,
              }}
            />
          </div>
          <div>
            <label
              style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 6 }}
            >
              학급 방 코드
            </label>
            <input
              type="text"
              value={room}
              onChange={(e) => onRoomChange(e.target.value.toUpperCase())}
              placeholder="5-1"
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontSize: 15,
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            />
          </div>
        </div>

        {/* 6개 악기 선택 카드 */}
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>
          1. 연주할 악기 선택 (카드를 누르면 소리를 미리 들을 수 있어요!)
        </div>
        <div className="grid-instruments" style={{ marginBottom: 22 }}>
          {INSTRUMENTS.map((item) => {
            const selected = item.id === instrument;
            const noteCount = scorePreview.notesByInstrument[item.id].length;
            return (
              <button
                key={item.id}
                type="button"
                className={`inst-card ${selected ? 'selected' : ''}`}
                style={{ ['--inst-color' as string]: item.color }}
                onClick={() => {
                  setInstrument(item.id);
                  previewInstrumentSound(item.id);
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 28 }}>{item.emoji}</span>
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

        {/* 입장 버튼 + 혼자 연습 */}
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
          <button
            className="btn btn-primary"
            style={{ fontSize: 17, padding: '14px 28px' }}
            onClick={enterLobby}
          >
            <Radio size={19} /> 합주 대기실 입장 (교사 신호 대기)
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              value={soloTrackMode}
              onChange={(e) => setSoloTrackMode(e.target.value as TextbookTrackMode)}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              {TRACK_MODE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  🎵 {opt.label}
                </option>
              ))}
            </select>
            <select
              value={soloSection}
              onChange={(e) => setSoloSection(e.target.value as SectionMode)}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              {SECTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={soloBpm}
              onChange={(e) => setSoloBpm(Number(e.target.value))}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <option value={82}>느리게 연습 (82 BPM)</option>
              <option value={94}>보통 연습 (94 BPM)</option>
              <option value={110}>교과서 원곡 빠르기 (110 BPM)</option>
            </select>
            <button className="btn btn-accent" onClick={startSoloPractice}>
              <Play size={17} /> 혼자 연습하기 (교과서 음원)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
