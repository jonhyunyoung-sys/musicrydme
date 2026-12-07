import React, { useEffect, useState } from 'react';
import { GraduationCap, Music, RefreshCw } from 'lucide-react';
import { GasConnectionStatus, pingGas } from './services/gasClient';
import { StudentView } from './components/StudentView';
import { TeacherView } from './components/TeacherView';

type AppRole = 'student' | 'teacher';

function readInitialParam(key: string, fallback: string): string {
  try {
    const sp = new URLSearchParams(window.location.search);
    return sp.get(key) || fallback;
  } catch {
    return fallback;
  }
}

function readInitialRoom(): string {
  try {
    const sp = new URLSearchParams(window.location.search);
    const urlRoom = sp.get('room');
    if (urlRoom && urlRoom.trim()) return urlRoom.trim().toUpperCase();
    const g = sp.get('grade');
    const c = sp.get('class');
    if (g && c && /^\d+$/.test(g) && /^\d+$/.test(c)) {
      return `${g}-${c}`;
    }
    const saved = localStorage.getItem('musicrydme_room');
    if (saved && saved.trim()) return saved.trim().toUpperCase();
  } catch {
    // ignore
  }
  return '5-1';
}

export default function App() {
  const [role, setRole] = useState<AppRole>(() =>
    readInitialParam('mode', 'student') === 'teacher' ? 'teacher' : 'student'
  );
  const [room, setRoom] = useState<string>(() => readInitialRoom());

  const handleRoomChange = (nextRoom: string) => {
    const normalized = nextRoom.toUpperCase();
    setRoom(normalized);
    try {
      localStorage.setItem('musicrydme_room', normalized);
    } catch {
      // ignore
    }
  };
  const [gasStatus, setGasStatus] = useState<GasConnectionStatus>('checking');
  const [gasMessage, setGasMessage] = useState('서버 연결 확인 중...');

  const checkGas = async () => {
    setGasStatus('checking');
    const res = await pingGas();
    setGasStatus(res.status);
    setGasMessage(res.message);
  };

  useEffect(() => {
    checkGas();
  }, []);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* 상단 내비게이션 */}
      <header
        style={{
          background: 'rgba(255, 255, 255, 0.88)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #2563eb, #8b5cf6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <Music size={20} />
            </div>
            <div>
              <div className="font-display" style={{ fontSize: 19, lineHeight: 1.1 }}>
                학교 가는 길 기악합주
              </div>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                지학사 5학년 음악 76~77쪽 · 6악기 리듬게임
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                background: '#f1f5f9',
                padding: 4,
                borderRadius: 14,
                gap: 4,
              }}
            >
              <button
                type="button"
                className={`btn ${role === 'student' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={() => setRole('student')}
              >
                <Music size={15} /> 학생 연주
              </button>
              <button
                type="button"
                className={`btn ${role === 'teacher' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={() => setRole('teacher')}
              >
                <GraduationCap size={15} /> 교사 제어실
              </button>
            </div>

            <button
              type="button"
              onClick={checkGas}
              title={gasMessage}
              className={`badge ${
                gasStatus === 'connected'
                  ? 'badge-green'
                  : gasStatus === 'checking'
                  ? 'badge-blue'
                  : 'badge-amber'
              }`}
              style={{ border: 'none', cursor: 'pointer', padding: '6px 11px' }}
            >
              <RefreshCw size={12} />
              {gasStatus === 'connected'
                ? 'GAS 연결됨'
                : gasStatus === 'checking'
                ? '확인 중'
                : 'GAS 배포 필요'}
            </button>
          </div>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {role === 'student' ? (
          <StudentView room={room} onRoomChange={handleRoomChange} gasStatus={gasStatus} />
        ) : (
          <TeacherView
            room={room}
            onRoomChange={handleRoomChange}
            gasStatus={gasStatus}
            onRecheckGas={checkGas}
          />
        )}
      </main>

      <footer
        style={{
          textAlign: 'center',
          padding: '16px',
          fontSize: 12,
          color: '#64748b',
        }}
      >
        〈학교 가는 길〉 (허정미 작사 · 김광민 작곡 · 이엘림 편곡) 교실 기악합주 연습용 웹앱
      </footer>
    </div>
  );
}
