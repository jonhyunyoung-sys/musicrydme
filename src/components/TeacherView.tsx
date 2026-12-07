import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  RefreshCw,
  Users,
  BarChart3,
  Download,
  Copy,
  Check,
  Code2,
  ExternalLink,
  Volume2,
  VolumeX,
  Share2,
  AlertTriangle,
  QrCode,
} from 'lucide-react';
import qrcode from 'qrcode-generator';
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
} from '../audio/textbookAudio';
import {
  AnalyticsResponse,
  clockSync,
  fetchAnalytics,
  fetchRoomState,
  GasConnectionStatus,
  getDeploymentId,
  RosterStudent,
  setDeploymentId,
  startEnsemble,
  stopEnsemble,
} from '../services/gasClient';
import { GAS_CODE_SOURCE as gasCodeRaw } from '../data/gasCodeSource';

interface TeacherViewProps {
  room: string;
  onRoomChange: (room: string) => void;
  gasStatus: GasConnectionStatus;
  onRecheckGas: () => void;
}

interface ConductorRun {
  songZeroLocalMs: number;
  bpm: number;
  section: SectionMode;
  isLiveBroadcast: boolean;
}

const TEACHER_GRADE_OPTIONS = [1, 2, 3, 4, 5, 6];
const TEACHER_CLASS_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);

function parseTeacherGradeClass(roomCode: string): { grade: number; classNum: number } {
  const m = String(roomCode || '').match(/(\d+)\s*[-학년]\s*(\d+)/);
  if (m) {
    return {
      grade: Math.min(6, Math.max(1, Number(m[1]) || 5)),
      classNum: Math.min(12, Math.max(1, Number(m[2]) || 1)),
    };
  }
  return { grade: 5, classNum: 1 };
}

function buildQrDataUri(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(8, 16);
}

export const TeacherView: React.FC<TeacherViewProps> = ({
  room,
  onRoomChange,
  gasStatus,
  onRecheckGas,
}) => {
  const { grade: teacherGrade, classNum: teacherClass } = useMemo(
    () => parseTeacherGradeClass(room),
    [room]
  );
  const [showQrModal, setShowQrModal] = useState(false);
  const [bpm, setBpm] = useState(TEXTBOOK_ORIG_BPM);
  const [section, setSection] = useState<SectionMode>('full');
  const [guideMode, setGuideMode] = useState<'backing' | 'full_guide' | 'silent_self'>('backing');
  const [speakerAudioOn, setSpeakerAudioOn] = useState(true);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [roomStatusText, setRoomStatusText] = useState<'lobby' | 'playing'>('lobby');
  const [busyAction, setBusyAction] = useState(false);
  const [toast, setToast] = useState('');

  // 지휘자 라이브 모니터 상태
  const [conductorRun, setConductorRun] = useState<ConductorRun | null>(null);
  const [conductorHud, setConductorHud] = useState({
    playMeasure: 1,
    scoreMeasure: 1,
    beatInMeasure: 1,
    lyricLine: '',
    countdown: null as number | null,
    progressPct: 0,
    activeNotes: {} as Record<InstrumentId, string>,
  });

  // 데이터 분석 상태
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsFilterRoom, setAnalyticsFilterRoom] = useState<'current' | 'ALL'>('current');

  // GAS 코드 / 설정 모달
  const [showGasModal, setShowGasModal] = useState(false);
  const [deployInput, setDeployInput] = useState(() => getDeploymentId());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const builtConductorScore = useMemo(
    () => buildScore(conductorRun?.section ?? section),
    [conductorRun?.section, section]
  );

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  // 대기실 학생 목록 주기적 조회
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetchRoomState(room);
        if (!alive) return;
        setRoster(res.roster || []);
        setRoomStatusText(res.state?.status === 'playing' ? 'playing' : 'lobby');
      } catch {
        // GAS 미배포 시 조용히 무시
      }
    };
    poll();
    const t = window.setInterval(poll, 2200);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [room]);

  const loadAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const targetRoom = analyticsFilterRoom === 'ALL' ? 'ALL' : room;
      const data = await fetchAnalytics(targetRoom);
      setAnalytics(data);
    } catch {
      // ignore
    } finally {
      setLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    if (gasStatus === 'connected') {
      loadAnalytics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gasStatus, room, analyticsFilterRoom]);

  // 교사 지휘자 모니터(교실 스피커 공식 교과서 MP3 재생 + 실시간 6악기 인디케이터)
  const speakerAudioRef = useRef(speakerAudioOn);
  useEffect(() => {
    speakerAudioRef.current = speakerAudioOn;
    textbookAudio.setVolume(speakerAudioOn ? 0.92 : 0);
  }, [speakerAudioOn]);

  useEffect(() => {
    if (!conductorRun) return;
    const built = buildScore(conductorRun.section);
    const msPerBeat = (60 / conductorRun.bpm) * 1000;
    const beatZeroSec = getSectionBeatZeroSec(conductorRun.section);
    let rafId = 0;
    let lastUi = 0;

    const loop = (perfNow: number) => {
      const audioEl = textbookAudio.getElement();
      let nowBeat: number;
      if (!conductorRun.isLiveBroadcast && !audioEl.paused && audioEl.readyState >= 2) {
        nowBeat = (audioEl.currentTime - beatZeroSec) / TEXTBOOK_ORIG_SEC_PER_BEAT;
      } else {
        nowBeat = (Date.now() - conductorRun.songZeroLocalMs) / msPerBeat;
        if (conductorRun.isLiveBroadcast && !audioEl.paused && audioEl.readyState >= 2) {
          const expectedSec = beatZeroSec + nowBeat * TEXTBOOK_ORIG_SEC_PER_BEAT;
          if (expectedSec >= 0 && Math.abs(audioEl.currentTime - expectedSec) > 0.18) {
            try {
              audioEl.currentTime = expectedSec;
            } catch {
              // ignore
            }
          }
        }
      }

      if (perfNow - lastUi > 70) {
        lastUi = perfNow;
        const mIdx = Math.min(built.measures.length - 1, Math.max(0, Math.floor(nowBeat / 4)));
        const mMeta = built.measures[mIdx];
        const beatInMeasure = nowBeat >= 0 ? (Math.floor(nowBeat) % 4) + 1 : 0;
        const activeNotes: Record<InstrumentId, string> = {
          recorder_high: '',
          recorder_low: '',
          accordion: '',
          xylophone: '',
          snare_drum: '',
          bass_drum: '',
        };
        if (nowBeat >= 0) {
          for (const inst of INSTRUMENTS) {
            const list = built.notesByInstrument[inst.id];
            const found = list.find(
              (n) => nowBeat >= n.absBeat - 0.05 && nowBeat < n.absBeat + Math.min(n.dur, 0.9)
            );
            if (found) activeNotes[inst.id] = found.solfege;
          }
        }

        setConductorHud({
          playMeasure: mMeta?.playMeasure ?? 1,
          scoreMeasure: mMeta?.scoreMeasure ?? 1,
          beatInMeasure,
          lyricLine: mMeta?.lyricLine ?? '',
          countdown: nowBeat < 0 ? Math.min(4, Math.max(1, Math.ceil(-nowBeat))) : null,
          progressPct: Math.min(100, Math.max(0, (nowBeat / built.totalBeats) * 100)),
          activeNotes,
        });
      }

      if (nowBeat >= built.totalBeats + 1.5) {
        textbookAudio.stop();
        setConductorRun(null);
        showToast('합주 연주가 완료되었습니다! 잠시 후 학생 결과가 집계됩니다.');
        window.setTimeout(() => loadAnalytics(), 2600);
        return;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      textbookAudio.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conductorRun]);

  const handleBroadcastStart = async () => {
    ensembleSynth.ensureContext();
    setBusyAction(true);
    try {
      const leadStartSec = getSectionLeadInStartSec(section);
      const beatZeroSec = getSectionBeatZeroSec(section);
      const rate = Math.max(0.6, Math.min(1.3, bpm / (60 / TEXTBOOK_ORIG_SEC_PER_BEAT)));
      const introRealMs = Math.round(((beatZeroSec - leadStartSec) / rate) * 1000);
      const leadTimeMs = Math.max(4800, introRealMs);

      const url = getTextbookAudioUrl('ensemble', 'recorder_high');
      if (speakerAudioOn) {
        textbookAudio.startFrom(url, leadStartSec, bpm, 0.92);
      }

      const res = await startEnsemble({
        room,
        bpm,
        section,
        guideMode,
        leadTimeMs,
      });
      const localStart = clockSync.toLocalTime(res.state.startAtServerMs);
      setRoomStatusText('playing');
      setConductorRun({
        songZeroLocalMs: localStart,
        bpm,
        section,
        isLiveBroadcast: true,
      });
      showToast('모든 학생 기기로 일제 합주 시작 신호를 전송했습니다!');
    } catch (err) {
      textbookAudio.stop();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GAS_NOT_DEPLOYED') {
        setShowGasModal(true);
      } else {
        showToast(`신호 전송 실패: ${msg}`);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleLocalPreview = () => {
    ensembleSynth.ensureContext();
    const url = getTextbookAudioUrl('ensemble', 'recorder_high');
    const leadStartSec = getSectionLeadInStartSec(section);
    const beatZeroSec = getSectionBeatZeroSec(section);
    const rate = Math.max(0.6, Math.min(1.3, bpm / (60 / TEXTBOOK_ORIG_SEC_PER_BEAT)));
    const introRealMs = ((beatZeroSec - leadStartSec) / rate) * 1000;

    textbookAudio.startFrom(url, leadStartSec, bpm, speakerAudioOn ? 0.92 : 0);
    setConductorRun({
      songZeroLocalMs: Date.now() + introRealMs,
      bpm,
      section,
      isLiveBroadcast: false,
    });
    showToast('교사 PC에서 교과서 공식 기악합주 음원을 재생합니다.');
  };

  const handleStop = async () => {
    textbookAudio.stop();
    setConductorRun(null);
    setBusyAction(true);
    try {
      await stopEnsemble(room);
      setRoomStatusText('lobby');
      showToast('합주를 중지하고 대기실 상태로 전환했습니다.');
    } catch {
      // ignore if offline
    } finally {
      setBusyAction(false);
    }
  };

  const studentJoinUrl = useMemo(() => {
    try {
      return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room)}`;
    } catch {
      return `https://jonhyunyoung-sys.github.io/musicrydme/?room=${encodeURIComponent(room)}`;
    }
  }, [room]);

  const studentQrDataUri = useMemo(() => {
    try {
      return buildQrDataUri(studentJoinUrl);
    } catch {
      return '';
    }
  }, [studentJoinUrl]);

  const copyStudentLink = () => {
    navigator.clipboard.writeText(studentJoinUrl).then(() => {
      setCopiedLink(true);
      showToast('학생 입장 링크가 복사되었습니다!');
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const exportCsv = () => {
    if (!analytics?.recentResults?.length) return;
    const header = [
      '시각',
      '세션ID',
      '방코드',
      '학생이름',
      '악기',
      'BPM',
      '구간',
      '점수',
      '정확도(%)',
      'PERFECT',
      'GOOD',
      'MISS',
      '최대콤보',
      '평균타이밍편차(ms)',
    ];
    const lines = analytics.recentResults.map((r) => [
      r.timestamp,
      r.sessionId,
      r.room,
      r.studentName,
      INSTRUMENT_MAP[r.instrument]?.name || r.instrument,
      r.bpm,
      r.section,
      r.score,
      r.accuracy,
      r.perfect,
      r.good,
      r.miss,
      r.maxCombo,
      r.avgOffsetMs,
    ]);
    const csv =
      '\uFEFF' +
      [header, ...lines]
        .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `학교가는길_합주분석_${room}.csv`;
    a.click();
  };

  const rosterByInstrument = useMemo(() => {
    const map: Record<InstrumentId, RosterStudent[]> = {
      recorder_high: [],
      recorder_low: [],
      accordion: [],
      xylophone: [],
      snare_drum: [],
      bass_drum: [],
    };
    roster.forEach((stu) => {
      if (map[stu.instrument]) map[stu.instrument].push(stu);
    });
    (Object.keys(map) as InstrumentId[]).forEach((key) => {
      map[key].sort((a, b) =>
        String(a.studentName || '').localeCompare(String(b.studentName || ''), 'ko', {
          numeric: true,
        })
      );
    });
    return map;
  }, [roster]);

  return (
    <div className="container">
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            background: '#0f172a',
            color: '#fff',
            padding: '12px 18px',
            borderRadius: 14,
            fontWeight: 700,
            fontSize: 14,
            boxShadow: '0 12px 30px rgba(0,0,0,0.3)',
            zIndex: 70,
          }}
        >
          {toast}
        </div>
      )}

      {/* GAS 미배포 경고 배너 */}
      {gasStatus !== 'connected' && (
        <div
          style={{
            background: '#fffbeb',
            border: '2px solid #f59e0b',
            borderRadius: 18,
            padding: '14px 18px',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={22} color="#d97706" />
            <div>
              <div style={{ fontWeight: 800, color: '#92400e', fontSize: 14 }}>
                Google Apps Script 백엔드 코드(Code.gs) 배포가 필요합니다
              </div>
              <div style={{ fontSize: 12, color: '#b45309' }}>
                지정하신 배포 ID({getDeploymentId().slice(0, 14)}...)에 <code>doGet/doPost</code>{' '}
                코드를 붙여넣고 새 버전으로 배포하면 일제 시작 신호와 시트 분석이 즉시 활성화됩니다.
              </div>
            </div>
          </div>
          <button className="btn btn-accent" onClick={() => setShowGasModal(true)}>
            <Code2 size={16} /> Apps Script 코드 복사 & 설정
          </button>
        </div>
      )}

      {/* 실시간 지휘자 모니터 (연주 중일 때 대형 표시) */}
      {conductorRun && (
        <div
          className="card"
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
            color: '#f8fafc',
            padding: 24,
            marginBottom: 18,
            border: '2px solid #6366f1',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <div>
              <span className="badge badge-green" style={{ marginRight: 8 }}>
                {conductorRun.isLiveBroadcast ? '🔴 반 전체 일제 합주 진행 중' : '🎧 교사 시범 재생'}
              </span>
              <span style={{ color: '#cbd5e1', fontSize: 13, fontWeight: 700 }}>
                BPM {conductorRun.bpm} · {conductorHud.playMeasure}/
                {builtConductorScore.totalMeasures}마디 (교과서 {conductorHud.scoreMeasure}마디)
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn btn-ghost"
                style={{
                  padding: '8px 12px',
                  fontSize: 13,
                  background: 'rgba(255,255,255,0.12)',
                  color: '#fff',
                }}
                onClick={() => setSpeakerAudioOn((v) => !v)}
              >
                {speakerAudioOn ? <Volume2 size={16} /> : <VolumeX size={16} />} 교실 스피커{' '}
                {speakerAudioOn ? 'ON' : 'OFF'}
              </button>
              <button className="btn btn-danger" style={{ padding: '8px 14px' }} onClick={handleStop}>
                <Square size={15} /> 연주 중지
              </button>
            </div>
          </div>

          {/* 진행률 & 가사 / 카운트다운 */}
          <div style={{ textAlign: 'center', padding: '12px 0 18px' }}>
            {conductorHud.countdown ? (
              <div className="font-display" style={{ fontSize: 64, color: '#fde047' }}>
                준비! {conductorHud.countdown}
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
                  {[1, 2, 3, 4].map((b) => (
                    <span
                      key={b}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: 14,
                        background:
                          conductorHud.beatInMeasure === b
                            ? b === 1
                              ? '#fde047'
                              : '#38bdf8'
                            : 'rgba(255,255,255,0.12)',
                        color: conductorHud.beatInMeasure === b ? '#0f172a' : '#94a3b8',
                      }}
                    >
                      {b}
                    </span>
                  ))}
                </div>
                <div className="font-display" style={{ fontSize: 34, color: '#ffffff' }}>
                  ♪ {conductorHud.lyricLine || '합주 중...'}
                </div>
              </>
            )}
          </div>

          {/* 6개 악기 실시간 연주 인디케이터 */}
          <div className="grid-instruments" style={{ marginBottom: 12 }}>
            {INSTRUMENTS.map((inst) => {
              const activeText = conductorHud.activeNotes[inst.id];
              return (
                <div
                  key={inst.id}
                  style={{
                    background: activeText ? `${inst.color}38` : 'rgba(255,255,255,0.06)',
                    border: activeText
                      ? `2px solid ${inst.color}`
                      : '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 14,
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    transition: 'all 0.08s ease',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 14 }}>
                    {inst.emoji} {inst.shortName}
                  </span>
                  <span
                    style={{
                      fontWeight: 900,
                      fontSize: 15,
                      color: activeText ? '#fde047' : '#64748b',
                    }}
                  >
                    {activeText || '·'}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              height: 6,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.14)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${conductorHud.progressPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #38bdf8, #fde047)',
              }}
            />
          </div>
        </div>
      )}

      {/* 1. 교사 일제 합주 제어실 */}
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
            <span className="badge badge-blue" style={{ marginBottom: 6 }}>
              교사 제어실 · 지휘자 콘솔
            </span>
            <h1 className="font-display" style={{ margin: 0, fontSize: 28 }}>
              〈학교 가는 길〉 일제 합주 컨트롤
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setShowQrModal(true)}>
              <QrCode size={16} /> 학생 접속 QR코드
            </button>
            <button className="btn btn-ghost" onClick={copyStudentLink}>
              {copiedLink ? <Check size={16} /> : <Share2 size={16} />} 학생 입장 링크 복사
            </button>
            <button className="btn btn-ghost" onClick={() => setShowGasModal(true)}>
              <Code2 size={16} /> Apps Script 설정
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 14,
            marginBottom: 18,
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
              학급 선택 (방 코드: {room})
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select
                value={teacherGrade}
                onChange={(e) => onRoomChange(`${Number(e.target.value)}-${teacherClass}`)}
                style={{
                  width: '100%',
                  padding: '10px 10px',
                  borderRadius: 12,
                  border: '2px solid #cbd5e1',
                  fontWeight: 800,
                  fontSize: 14,
                  background: '#fff',
                }}
              >
                {TEACHER_GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}학년
                  </option>
                ))}
              </select>
              <select
                value={teacherClass}
                onChange={(e) => onRoomChange(`${teacherGrade}-${Number(e.target.value)}`)}
                style={{
                  width: '100%',
                  padding: '10px 10px',
                  borderRadius: 12,
                  border: '2px solid #cbd5e1',
                  fontWeight: 800,
                  fontSize: 14,
                  background: '#fff',
                }}
              >
                {TEACHER_CLASS_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}반
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
              연주 구간 선택
            </label>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value as SectionMode)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 14,
              }}
            >
              {SECTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.measures}마디)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
              빠르기 (BPM: {bpm})
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                min={76}
                max={124}
                step={2}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={() => setBpm(TEXTBOOK_ORIG_BPM)}
              >
                원곡({TEXTBOOK_ORIG_BPM})
              </button>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
              학생 기기 반주 가이드
            </label>
            <select
              value={guideMode}
              onChange={(e) =>
                setGuideMode(e.target.value as 'backing' | 'full_guide' | 'silent_self')
              }
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 12,
                border: '2px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 14,
              }}
            >
              <option value="backing">다른 5악기 합주 반주 ON (추천)</option>
              <option value="full_guide">내 악기 가이드음까지 ON (초보)</option>
              <option value="silent_self">학생 기기 무반주 (교실 스피커만 사용)</option>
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
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              style={{ fontSize: 17, padding: '14px 26px' }}
              disabled={busyAction}
              onClick={handleBroadcastStart}
            >
              <Play size={19} /> 일제 합주 시작! (전체 학생 동시 출발)
            </button>
            <button
              className="btn btn-danger"
              disabled={busyAction}
              onClick={handleStop}
            >
              <Square size={17} /> 중지 / 대기실 초기화
            </button>
            <button className="btn btn-ghost" onClick={handleLocalPreview}>
              <Volume2 size={17} /> 교사 PC 시범 재생
            </button>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={speakerAudioOn}
              onChange={(e) => setSpeakerAudioOn(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            교실 스피커 전체 6악기 반주 재생
          </label>
        </div>
      </div>

      {/* 2. 실시간 접속 학생 현황 */}
      <div className="card" style={{ padding: 24, marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={20} color="#2563eb" />
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
              실시간 합주 대기 현황 ({roster.length}명 접속 중)
            </h2>
          </div>
          <span className={`badge ${roomStatusText === 'playing' ? 'badge-green' : 'badge-blue'}`}>
            현재 방 상태: {roomStatusText === 'playing' ? '연주 신호 발송됨' : '대기실'}
          </span>
        </div>

        <div className="grid-instruments">
          {INSTRUMENTS.map((inst) => {
            const list = rosterByInstrument[inst.id];
            return (
              <div
                key={inst.id}
                style={{
                  border: `1.5px solid ${list.length > 0 ? inst.color : '#e2e8f0'}`,
                  borderRadius: 16,
                  padding: 14,
                  background: list.length > 0 ? `${inst.color}0a` : '#f8fafc',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 8,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 800,
                      fontSize: 15,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <img
                      src={inst.image}
                      alt={inst.name}
                      style={{
                        width: 30,
                        height: 30,
                        objectFit: 'contain',
                        background: '#fff',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        padding: 2,
                      }}
                    />
                    {inst.name}
                  </span>
                  <span
                    style={{
                      fontWeight: 900,
                      color: inst.color,
                      fontSize: 14,
                    }}
                  >
                    {list.length}명
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, minHeight: 26 }}>
                  {list.length === 0 ? (
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>대기 학생 없음</span>
                  ) : (
                    list.map((s) => (
                      <span
                        key={s.clientId}
                        style={{
                          background: '#fff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 999,
                          padding: '2px 9px',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {s.studentName}
                      </span>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. 연주 데이터 분석 대시보드 */}
      <div className="card" style={{ padding: 24 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={21} color="#4f46e5" />
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
              기악합주 데이터 분석 (Google Sheets 연동)
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              value={analyticsFilterRoom}
              onChange={(e) => setAnalyticsFilterRoom(e.target.value as 'current' | 'ALL')}
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <option value="current">현재 방 ({room})만 보기</option>
              <option value="ALL">전체 학급 기록 보기</option>
            </select>
            <button
              className="btn btn-ghost"
              style={{ padding: '8px 14px', fontSize: 13 }}
              disabled={loadingAnalytics}
              onClick={loadAnalytics}
            >
              <RefreshCw size={15} /> {loadingAnalytics ? '불러오는 중...' : '새로고침'}
            </button>
            {analytics?.spreadsheetUrl && (
              <a
                href={analytics.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-success"
                style={{ padding: '8px 14px', fontSize: 13, textDecoration: 'none' }}
              >
                <ExternalLink size={15} /> 구글 시트 열기
              </a>
            )}
            <button
              className="btn btn-ghost"
              style={{ padding: '8px 14px', fontSize: 13 }}
              disabled={!analytics?.recentResults?.length}
              onClick={exportCsv}
            >
              <Download size={15} /> CSV 다운로드
            </button>
          </div>
        </div>

        {!analytics || analytics.totalSubmissions === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '36px 16px',
              background: '#f8fafc',
              borderRadius: 16,
              color: '#64748b',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>
              아직 수집된 연주 데이터가 없습니다
            </div>
            <div style={{ fontSize: 13 }}>
              학생들이 합주 또는 혼자 연습을 완료하면 자동으로 정확도, 박자 편차, 취약 마디 데이터가
              여기에 집계됩니다.
            </div>
          </div>
        ) : (
          <>
            {/* 핵심 KPI */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: 12,
                marginBottom: 22,
              }}
            >
              <div style={{ background: '#eff6ff', borderRadius: 16, padding: 16 }}>
                <div style={{ fontSize: 12, color: '#1e40af', fontWeight: 700 }}>총 연주 기록</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#1d4ed8', marginTop: 4 }}>
                  {analytics.totalSubmissions}건
                </div>
              </div>
              <div style={{ background: '#ecfdf5', borderRadius: 16, padding: 16 }}>
                <div style={{ fontSize: 12, color: '#065f46', fontWeight: 700 }}>평균 정확도</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#059669', marginTop: 4 }}>
                  {analytics.avgAccuracy}%
                </div>
              </div>
              <div style={{ background: '#fff7ed', borderRadius: 16, padding: 16 }}>
                <div style={{ fontSize: 12, color: '#9a3412', fontWeight: 700 }}>평균 점수</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#ea580c', marginTop: 4 }}>
                  {analytics.avgScore.toLocaleString()}점
                </div>
              </div>
            </div>

            {/* 악기별 정확도 바 차트 */}
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>
                악기 파트별 평균 정확도 & 박자 경향
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {INSTRUMENTS.map((inst) => {
                  const stat = analytics.byInstrument[inst.id];
                  const pct = stat ? stat.avgAccuracy : 0;
                  const offsetTxt = !stat
                    ? '-'
                    : Math.abs(stat.avgOffsetMs) <= 20
                    ? '박자 정확'
                    : stat.avgOffsetMs < 0
                    ? `${Math.abs(stat.avgOffsetMs)}ms 빠름`
                    : `${stat.avgOffsetMs}ms 느림`;
                  return (
                    <div
                      key={inst.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '130px 1fr 145px',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: 14 }}>
                        {inst.emoji} {inst.shortName}
                      </div>
                      <div
                        style={{
                          height: 22,
                          background: '#f1f5f9',
                          borderRadius: 999,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: inst.color,
                            borderRadius: 999,
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, textAlign: 'right' }}>
                        {stat ? `${pct}% (${stat.count}명 · ${offsetTxt})` : '기록 없음'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 교과서 1~18마디 취약 마디 히트맵 */}
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>
                교과서 1~18마디별 오답률(미스율) 히트맵 — 집중 지도 마디 확인
              </h3>
              <div className="measure-grid">
                {Array.from({ length: 18 }, (_, i) => i + 1).map((m) => {
                  const ms = analytics.weakMeasures[String(m)];
                  const missRate = ms ? ms.missRate : 0;
                  const bg = !ms
                    ? '#f1f5f9'
                    : missRate >= 35
                    ? '#fecaca'
                    : missRate >= 18
                    ? '#fde68a'
                    : '#bbf7d0';
                  const fg = !ms
                    ? '#94a3b8'
                    : missRate >= 35
                    ? '#991b1b'
                    : missRate >= 18
                    ? '#92400e'
                    : '#166534';
                  return (
                    <div
                      key={m}
                      style={{
                        background: bg,
                        color: fg,
                        borderRadius: 12,
                        padding: '8px 6px',
                        textAlign: 'center',
                        fontWeight: 800,
                      }}
                      title={
                        ms
                          ? `${m}마디: 성공 ${ms.hits} / 미스 ${ms.misses} (오답률 ${missRate}%)`
                          : `${m}마디: 데이터 없음`
                      }
                    >
                      <div style={{ fontSize: 11 }}>{m}마디</div>
                      <div style={{ fontSize: 14, marginTop: 2 }}>
                        {ms ? `${missRate}%` : '-'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 학생별 최근 기록 테이블 */}
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>
              학생별 연주 결과 목록 (최근 {analytics.recentResults.length}건)
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 13,
                }}
              >
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                    <th style={{ padding: 10, textAlign: 'left' }}>학생</th>
                    <th style={{ padding: 10, textAlign: 'left' }}>악기</th>
                    <th style={{ padding: 10, textAlign: 'center' }}>정확도</th>
                    <th style={{ padding: 10, textAlign: 'right' }}>점수</th>
                    <th style={{ padding: 10, textAlign: 'center' }}>P / G / M</th>
                    <th style={{ padding: 10, textAlign: 'center' }}>최대콤보</th>
                    <th style={{ padding: 10, textAlign: 'center' }}>박자 편차</th>
                    <th style={{ padding: 10, textAlign: 'center' }}>BPM</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.recentResults.slice(0, 40).map((r, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: 10, fontWeight: 700 }}>{r.studentName}</td>
                      <td style={{ padding: 10 }}>
                        {INSTRUMENT_MAP[r.instrument]?.emoji}{' '}
                        {INSTRUMENT_MAP[r.instrument]?.name || r.instrument}
                      </td>
                      <td style={{ padding: 10, textAlign: 'center', fontWeight: 800 }}>
                        <span
                          className={`badge ${
                            r.accuracy >= 85
                              ? 'badge-green'
                              : r.accuracy >= 65
                              ? 'badge-amber'
                              : 'badge-red'
                          }`}
                        >
                          {r.accuracy}%
                        </span>
                      </td>
                      <td style={{ padding: 10, textAlign: 'right', fontWeight: 700 }}>
                        {r.score.toLocaleString()}
                      </td>
                      <td style={{ padding: 10, textAlign: 'center', color: '#475569' }}>
                        {r.perfect} / {r.good} / {r.miss}
                      </td>
                      <td style={{ padding: 10, textAlign: 'center' }}>{r.maxCombo}</td>
                      <td style={{ padding: 10, textAlign: 'center' }}>
                        {r.avgOffsetMs > 0 ? `+${r.avgOffsetMs}ms` : `${r.avgOffsetMs}ms`}
                      </td>
                      <td style={{ padding: 10, textAlign: 'center' }}>{r.bpm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 학생 접속 QR코드 모달 */}
      {showQrModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 65,
          }}
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="card"
            style={{
              maxWidth: 460,
              width: '100%',
              padding: 26,
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <span className="badge badge-blue">
                {teacherGrade}학년 {teacherClass}반 학생 접속용 QR
              </span>
              <button
                className="btn btn-ghost"
                style={{ padding: '6px 12px' }}
                onClick={() => setShowQrModal(false)}
              >
                닫기
              </button>
            </div>

            <h3 className="font-display" style={{ margin: '0 0 8px', fontSize: 26 }}>
              📱 QR코드로 바로 합주 입장!
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#475569', lineHeight: 1.5 }}>
              접속하면 <strong>{teacherGrade}학년 {teacherClass}반</strong>이 자동 선택됩니다.
              <br />
              드롭다운에서 <strong>출석번호</strong>를 고르고 입장하면 랜덤 악기가 배정돼요!
            </p>

            {studentQrDataUri && (
              <div
                style={{
                  display: 'inline-block',
                  padding: 14,
                  background: '#fff',
                  borderRadius: 20,
                  border: '2px solid #e2e8f0',
                  boxShadow: '0 10px 25px rgba(15, 23, 42, 0.08)',
                  marginBottom: 14,
                }}
              >
                <img
                  src={studentQrDataUri}
                  alt="학생 접속 QR코드"
                  style={{ width: 260, height: 260, display: 'block', imageRendering: 'pixelated' }}
                />
              </div>
            )}

            <div
              style={{
                background: '#f8fafc',
                borderRadius: 12,
                padding: '8px 12px',
                fontSize: 12,
                color: '#334155',
                wordBreak: 'break-all',
                fontFamily: 'monospace',
                marginBottom: 14,
              }}
            >
              {studentJoinUrl}
            </div>

            <button className="btn btn-primary" onClick={copyStudentLink} style={{ width: '100%' }}>
              {copiedLink ? <Check size={16} /> : <Copy size={16} />}{' '}
              {copiedLink ? '입장 링크 복사됨!' : '학생 입장 링크 복사'}
            </button>
          </div>
        </div>
      )}

      {/* Apps Script 코드 & 배포 ID 설정 모달 */}
      {showGasModal && (
        <div className="modal-backdrop" onClick={() => setShowGasModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                Google Apps Script 백엔드 설정
              </h2>
              <button
                className="btn btn-ghost"
                style={{ padding: '6px 12px' }}
                onClick={() => setShowGasModal(false)}
              >
                닫기
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 6 }}>
                Apps Script 배포 ID
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={deployInput}
                  onChange={(e) => setDeployInput(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1.5px solid #cbd5e1',
                    fontFamily: 'monospace',
                    fontSize: 13,
                  }}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setDeploymentId(deployInput);
                    onRecheckGas();
                    showToast('배포 ID를 저장하고 연결을 다시 확인합니다.');
                  }}
                >
                  저장 & 확인
                </button>
              </div>
            </div>

            <div
              style={{
                background: '#f8fafc',
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                lineHeight: 1.6,
                marginBottom: 12,
              }}
            >
              <strong>설치 3단계:</strong>
              <br />
              1. 아래 <strong>[Code.gs 전체 복사]</strong>를 눌러 코드를 복사합니다.
              <br />
              2. Google Apps Script 편집기의 <code>Code.gs</code>에 붙여넣고 저장합니다.
              <br />
              3. 우측 상단 <strong>[배포] → [배포 관리] → 연필 아이콘 → 버전: 새 버전 → [배포]</strong>를
              누릅니다. (액세스 권한: 모든 사용자)
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <span style={{ fontWeight: 800, fontSize: 13 }}>gas/Code.gs</span>
              <button
                className="btn btn-accent"
                style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={() => {
                  navigator.clipboard.writeText(gasCodeRaw).then(() => {
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  });
                }}
              >
                {copiedCode ? <Check size={15} /> : <Copy size={15} />}{' '}
                {copiedCode ? '복사 완료!' : 'Code.gs 전체 복사'}
              </button>
            </div>
            <div className="code-box">{gasCodeRaw}</div>
          </div>
        </div>
      )}
    </div>
  );
};
