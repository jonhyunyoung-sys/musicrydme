import React from 'react';
import { InstrumentId, ScheduledNote } from '../data/schoolRoadScore';

/**
 * 소프라노 리코더 운지법 데이터 (지학사 5학년 음악 교과서 p.27 운지표 기준)
 * 인덱스 0 = 뒷구멍(엄지): 0=열기, 1=닫기, 0.5=서밍(반열기)
 * 인덱스 1~7 = 앞구멍 1~7번: 0=열기, 1=닫기
 */
export const RECORDER_FINGERING: Record<
  string,
  { german: number[]; baroque: number[]; label: string }
> = {
  C4: { german: [1, 1, 1, 1, 1, 1, 1, 1], baroque: [1, 1, 1, 1, 1, 1, 1, 1], label: '도' },
  D4: { german: [1, 1, 1, 1, 1, 1, 1, 0], baroque: [1, 1, 1, 1, 1, 1, 1, 0], label: '레' },
  E4: { german: [1, 1, 1, 1, 1, 1, 0, 0], baroque: [1, 1, 1, 1, 1, 1, 0, 0], label: '미' },
  F4: { german: [1, 1, 1, 1, 1, 0, 0, 0], baroque: [1, 1, 1, 1, 1, 0, 1, 1], label: '파' },
  'F#4': { german: [1, 1, 1, 1, 0, 1, 1, 0], baroque: [1, 1, 1, 1, 0, 1, 1, 1], label: '파#' },
  G4: { german: [1, 1, 1, 1, 0, 0, 0, 0], baroque: [1, 1, 1, 1, 0, 0, 0, 0], label: '솔' },
  A4: { german: [1, 1, 1, 0, 0, 0, 0, 0], baroque: [1, 1, 1, 0, 0, 0, 0, 0], label: '라' },
  B4: { german: [1, 1, 0, 0, 0, 0, 0, 0], baroque: [1, 1, 0, 0, 0, 0, 0, 0], label: '시' },
  C5: { german: [1, 0, 1, 0, 0, 0, 0, 0], baroque: [1, 0, 1, 0, 0, 0, 0, 0], label: '높은 도' },
  D5: { german: [0, 0, 1, 0, 0, 0, 0, 0], baroque: [0, 0, 1, 0, 0, 0, 0, 0], label: '높은 레' },
  E5: { german: [0.5, 1, 1, 1, 1, 1, 0, 0], baroque: [0.5, 1, 1, 1, 1, 1, 0, 0], label: '높은 미' },
};

interface RecorderFingeringPanelProps {
  activePitch: string;
  system: 'german' | 'baroque';
  onToggleSystem: () => void;
  onOpenChart: () => void;
}

/**
 * 실제 소프라노 리코더 실사형 SVG + 실시간 0~7번 지공 가이드
 */
export const RecorderFingeringPanel: React.FC<RecorderFingeringPanelProps> = ({
  activePitch,
  system,
  onToggleSystem,
  onOpenChart,
}) => {
  const entry = RECORDER_FINGERING[activePitch] || RECORDER_FINGERING.G4;
  const holes = system === 'german' ? entry.german : entry.baroque;

  const renderHole = (cx: number, cy: number, val: number, isDouble: boolean, num: number) => {
    const filled = val === 1;
    const half = val === 0.5;
    return (
      <g key={num}>
        {isDouble ? (
          <>
            <circle
              cx={cx - 4.2}
              cy={cy}
              r={3.5}
              fill={filled ? '#0f172a' : '#fef3c7'}
              stroke="#78350f"
              strokeWidth="1.4"
            />
            <circle
              cx={cx + 4.2}
              cy={cy}
              r={3.5}
              fill={filled ? '#0f172a' : '#fef3c7'}
              stroke="#78350f"
              strokeWidth="1.4"
            />
          </>
        ) : (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={5.8}
              fill={filled ? '#0f172a' : '#fef3c7'}
              stroke={filled ? '#fde047' : '#78350f'}
              strokeWidth={filled ? '2' : '1.4'}
            />
            {half && (
              <path
                d={`M ${cx} ${cy - 5.5} A 5.5 5.5 0 0 0 ${cx} ${cy + 5.5} Z`}
                fill="#0f172a"
              />
            )}
          </>
        )}
        <text
          x={cx + 18}
          y={cy + 3.5}
          fontSize="9"
          fontWeight="700"
          fill={filled || half ? '#fde047' : '#94a3b8'}
        >
          {num}
        </text>
      </g>
    );
  };

  return (
    <div
      style={{
        width: 112,
        flexShrink: 0,
        background: 'rgba(15, 23, 42, 0.88)',
        border: '1px solid rgba(148, 163, 184, 0.25)',
        borderRadius: 16,
        padding: '8px 6px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 4,
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700 }}>실시간 운지</div>
        <div
          className="font-display"
          style={{ fontSize: 20, color: '#fde047', lineHeight: 1.15, marginTop: 2 }}
        >
          {entry.label}
        </div>
      </div>

      <svg viewBox="0 0 92 275" style={{ width: 86, height: 'auto', maxHeight: 250 }}>
        <defs>
          <linearGradient id="recWood" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#d6b48c" />
            <stop offset="38%" stopColor="#f5e6cc" />
            <stop offset="72%" stopColor="#c49a6c" />
            <stop offset="100%" stopColor="#8b5e34" />
          </linearGradient>
        </defs>
        {/* 취구(마우스피스) */}
        <path d="M 35 6 L 53 6 L 55 34 L 33 34 Z" fill="url(#recWood)" stroke="#78350f" strokeWidth="1" />
        <rect x="40" y="20" width="8" height="10" rx="2" fill="#451a03" />
        {/* 상단 관절 링 */}
        <rect x="31" y="34" width="26" height="6" rx="2" fill="#fef3c7" stroke="#b45309" strokeWidth="1" />
        {/* 본체 */}
        <path d="M 33 40 L 55 40 L 57 228 L 31 228 Z" fill="url(#recWood)" stroke="#78350f" strokeWidth="1" />
        {/* 하단 관절 링 & 벨 */}
        <rect x="29" y="226" width="30" height="6" rx="2" fill="#fef3c7" stroke="#b45309" strokeWidth="1" />
        <path d="M 31 232 L 57 232 L 62 266 L 26 266 Z" fill="url(#recWood)" stroke="#78350f" strokeWidth="1" />

        {/* 0번 뒷구멍(엄지) 왼쪽 표시 */}
        <g>
          <circle
            cx={14}
            cy={62}
            r={6.5}
            fill={holes[0] === 1 ? '#0f172a' : '#fef3c7'}
            stroke={holes[0] > 0 ? '#fde047' : '#78350f'}
            strokeWidth="2"
          />
          {holes[0] === 0.5 && (
            <path d="M 14 55.5 A 6.5 6.5 0 0 0 14 68.5 Z" fill="#0f172a" />
          )}
          <text x="14" y="49" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde047">
            뒤0
          </text>
          <line x1="21" y1="62" x2="33" y2="62" stroke="#94a3b8" strokeDasharray="2 2" strokeWidth="1" />
        </g>

        {/* 앞구멍 1~7번 */}
        {renderHole(44, 68, holes[1], false, 1)}
        {renderHole(44, 92, holes[2], false, 2)}
        {renderHole(44, 116, holes[3], false, 3)}
        {/* 왼손/오른손 구분선 */}
        <line x1="30" y1="130" x2="58" y2="130" stroke="rgba(120,53,15,0.45)" strokeWidth="1" />
        {renderHole(44, 144, holes[4], false, 4)}
        {renderHole(44, 168, holes[5], false, 5)}
        {renderHole(44, 192, holes[6], true, 6)}
        {renderHole(44, 214, holes[7], true, 7)}
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
        <button
          type="button"
          onClick={onToggleSystem}
          style={{
            background: system === 'german' ? '#0284c7' : '#ea580c',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '4px 6px',
            fontSize: 10,
            fontWeight: 800,
          }}
        >
          {system === 'german' ? '독일식 (G)' : '바로크식 (B)'}
        </button>
        <button
          type="button"
          onClick={onOpenChart}
          style={{
            background: 'rgba(255,255,255,0.12)',
            color: '#e2e8f0',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: 8,
            padding: '4px 6px',
            fontSize: 10,
            fontWeight: 700,
          }}
        >
          교과서 운지표
        </button>
      </div>
    </div>
  );
};

interface InstrumentPadDeckProps {
  instrument: InstrumentId;
  pressedLanes: boolean[];
  upcomingNote: ScheduledNote | null;
  onHitLane: (laneIdx: number) => void;
}

const ACCORDION_WHITE = [
  { lane: 0, label: '도', key: 'A', pitch: 'C4' },
  { lane: 1, label: '레', key: 'S', pitch: 'D4' },
  { lane: 2, label: '미', key: 'D', pitch: 'E4' },
  { lane: 3, label: '파', key: 'F', pitch: 'F4' },
  { lane: 4, label: '솔', key: 'J', pitch: 'G4' },
  { lane: 5, label: '라', key: 'K', pitch: 'A4' },
];

const XYLO_BARS = [
  { lane: 0, label: '미', key: 'A', color: '#eab308', dark: '#a16207', heightPct: 100 },
  { lane: 1, label: '파', key: 'S', color: '#22c55e', dark: '#15803d', heightPct: 95 },
  { lane: 2, label: '솔', key: 'D', color: '#06b6d4', dark: '#0e7490', heightPct: 90 },
  { lane: 3, label: '라', key: 'F', color: '#3b82f6', dark: '#1d4ed8', heightPct: 85 },
  { lane: 4, label: '시', key: 'J', color: '#8b5cf6', dark: '#6d28d9', heightPct: 80 },
  { lane: 5, label: '도↑', key: 'K', color: '#ef4444', dark: '#b91c1c', heightPct: 75 },
  { lane: 6, label: '레↑', key: 'L', color: '#f97316', dark: '#c2410c', heightPct: 70 },
];

/**
 * 6개 악기별 실제 악기 외형을 반영한 인터랙티브 터치/키보드 연주 패드
 */
export const InstrumentPadDeck: React.FC<InstrumentPadDeckProps> = ({
  instrument,
  pressedLanes,
  upcomingNote,
  onHitLane,
}) => {
  const targetLanes = upcomingNote ? upcomingNote.hitLanes : [];

  // 1. 아코디언: 실제 피아노/아코디언 건반 (흰건반 도~라 + 검은건반 파#)
  if (instrument === 'accordion') {
    const isFSharpTarget = upcomingNote?.pitches.includes('F#4') ?? false;
    return (
      <div
        style={{
          width: '100%',
          maxWidth: 720,
          margin: '0 auto',
          padding: '6px 10px 12px',
        }}
      >
        <div
          style={{
            position: 'relative',
            background: '#1e1b18',
            borderTop: '5px solid #dc2626', // 아코디언/피아노 빨간 펠트 띠
            borderRadius: '10px 10px 16px 16px',
            padding: '4px 6px 8px',
            boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
          }}
        >
          {/* 흰건반 6개 */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
            {ACCORDION_WHITE.map((k) => {
              const pressed = pressedLanes[k.lane];
              const isHint = targetLanes.includes(k.lane) && !(k.lane === 3 && isFSharpTarget);
              return (
                <button
                  key={k.lane}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onHitLane(k.lane);
                  }}
                  style={{
                    height: 112,
                    borderRadius: '0 0 12px 12px',
                    border: isHint ? '2.5px solid #f59e0b' : '1px solid #cbd5e1',
                    background: pressed
                      ? 'linear-gradient(180deg, #bae6fd 0%, #7dd3fc 100%)'
                      : isHint
                      ? 'linear-gradient(180deg, #fef9c3 0%, #fde68a 100%)'
                      : 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 85%, #e2e8f0 100%)',
                    boxShadow: pressed
                      ? 'inset 0 4px 10px rgba(0,0,0,0.28)'
                      : '0 5px 0 #94a3b8',
                    transform: pressed ? 'translateY(3px)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    paddingBottom: 10,
                    color: '#0f172a',
                    transition: 'transform 0.05s ease, background 0.08s ease',
                    touchAction: 'none',
                  }}
                >
                  <span style={{ fontSize: 18, fontWeight: 900 }}>{k.label}</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color: '#64748b',
                      marginTop: 2,
                      background: 'rgba(15,23,42,0.08)',
                      padding: '1px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {k.key}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 검은건반 장식 + 실제 연주 가능한 파#(F#4) 검은건반 */}
          {[
            { leftPct: 16.6, playable: false, label: '도#' },
            { leftPct: 33.3, playable: false, label: '레#' },
            { leftPct: 66.6, playable: true, label: '파#', lane: 3, key: 'T' },
            { leftPct: 83.3, playable: false, label: '솔#' },
          ].map((bk, idx) => (
            <button
              key={idx}
              type="button"
              disabled={!bk.playable}
              onPointerDown={(e) => {
                if (!bk.playable || bk.lane === undefined) return;
                e.preventDefault();
                e.stopPropagation();
                onHitLane(bk.lane);
              }}
              style={{
                position: 'absolute',
                top: 4,
                left: `calc(${bk.leftPct}% - 22px)`,
                width: 44,
                height: 64,
                borderRadius: '0 0 8px 8px',
                border:
                  bk.playable && isFSharpTarget
                    ? '2.5px solid #fde047'
                    : '1px solid #020617',
                background:
                  bk.playable && pressedLanes[3]
                    ? 'linear-gradient(180deg, #10b981, #047857)'
                    : bk.playable && isFSharpTarget
                    ? 'linear-gradient(180deg, #059669, #065f46)'
                    : 'linear-gradient(180deg, #334155 0%, #0f172a 85%)',
                boxShadow: '0 4px 8px rgba(0,0,0,0.65)',
                color: bk.playable ? '#fde047' : '#475569',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                paddingBottom: 6,
                fontSize: 11,
                fontWeight: 800,
                cursor: bk.playable ? 'pointer' : 'default',
                pointerEvents: bk.playable ? 'auto' : 'none',
                touchAction: 'none',
              }}
            >
              <span>{bk.label}</span>
              {bk.playable && <span style={{ fontSize: 9, opacity: 0.85 }}>{bk.key}</span>}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 2. 실로폰: 실제 무지개 글로켄슈필/실로폰 음판 + 나무 프레임 + 금속 고정핀
  if (instrument === 'xylophone') {
    const isFSharpTarget = upcomingNote?.pitches.includes('F#4') ?? false;
    return (
      <div
        style={{
          width: '100%',
          maxWidth: 720,
          margin: '0 auto',
          padding: '6px 10px 12px',
        }}
      >
        <div
          style={{
            position: 'relative',
            background: 'linear-gradient(180deg, #78350f 0%, #451a03 100%)',
            border: '2px solid #b45309',
            borderRadius: 16,
            padding: '10px 8px 10px',
            boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
          }}
        >
          {/* 실로폰 레일 바 */}
          <div
            style={{
              position: 'absolute',
              left: 14,
              right: 14,
              top: '32%',
              height: 6,
              background: '#1c1917',
              borderRadius: 99,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 14,
              right: 14,
              bottom: '22%',
              height: 6,
              background: '#1c1917',
              borderRadius: 99,
            }}
          />

          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 6,
              alignItems: 'center',
              height: 114,
            }}
          >
            {XYLO_BARS.map((bar) => {
              const pressed = pressedLanes[bar.lane];
              const isHint = targetLanes.includes(bar.lane);
              return (
                <button
                  key={bar.lane}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onHitLane(bar.lane);
                  }}
                  style={{
                    height: `${bar.heightPct}%`,
                    borderRadius: 10,
                    border: isHint
                      ? '2.5px solid #fde047'
                      : '1.5px solid rgba(255,255,255,0.45)',
                    background: `linear-gradient(180deg, ${bar.color} 0%, ${bar.dark} 100%)`,
                    boxShadow: pressed
                      ? '0 0 22px #fde047, inset 0 0 12px rgba(255,255,255,0.6)'
                      : '0 5px 0 rgba(0,0,0,0.45)',
                    transform: pressed ? 'scale(0.94)' : 'none',
                    filter: pressed ? 'brightness(1.3)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 2px',
                    color: '#ffffff',
                    transition: 'transform 0.05s ease, filter 0.06s ease',
                    touchAction: 'none',
                  }}
                >
                  {/* 상단 은색 고정핀 */}
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: 'radial-gradient(circle at 35% 35%, #fff, #94a3b8)',
                      border: '1px solid #334155',
                    }}
                  />
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 900, textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>
                      {bar.lane === 1 && isFSharpTarget ? '파#' : bar.label}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        background: 'rgba(0,0,0,0.28)',
                        borderRadius: 4,
                        padding: '0 5px',
                        marginTop: 2,
                      }}
                    >
                      {bar.key}
                    </div>
                  </div>
                  {/* 하단 은색 고정핀 */}
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: 'radial-gradient(circle at 35% 35%, #fff, #94a3b8)',
                      border: '1px solid #334155',
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 3. 작은북: 실제 스네어 드럼 헤드 이미지 + 좌/우 드럼스틱 타격
  if (instrument === 'snare_drum') {
    return (
      <div
        style={{
          width: '100%',
          maxWidth: 640,
          margin: '0 auto',
          padding: '4px 12px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
        }}
      >
        {[
          { lane: 0, title: '왼손 스틱', key: 'F / 왼쪽 터치', align: 'left' },
          { lane: 1, title: '오른손 스틱', key: 'J / 오른쪽 터치', align: 'right' },
        ].map((side) => {
          const pressed = pressedLanes[side.lane];
          const isHint = targetLanes.includes(side.lane);
          return (
            <button
              key={side.lane}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onHitLane(side.lane);
              }}
              style={{
                position: 'relative',
                flex: 1,
                maxWidth: 230,
                height: 132,
                borderRadius: 22,
                border: isHint
                  ? '3px solid #fde047'
                  : '2px solid rgba(167, 139, 250, 0.45)',
                background: 'rgba(15, 23, 42, 0.92)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                transform: pressed ? 'scale(0.95)' : 'none',
                boxShadow: pressed
                  ? '0 0 28px rgba(168, 85, 247, 0.8)'
                  : '0 8px 22px rgba(0,0,0,0.45)',
                transition: 'transform 0.05s ease, box-shadow 0.08s ease',
                touchAction: 'none',
              }}
            >
              <img
                src="./assets/snare_drum.png"
                alt="작은북"
                draggable={false}
                style={{
                  position: 'absolute',
                  width: 124,
                  height: 124,
                  objectFit: 'contain',
                  opacity: pressed ? 1 : 0.9,
                  transform: pressed ? 'scale(1.06)' : 'scale(1)',
                  transition: 'transform 0.06s ease',
                  pointerEvents: 'none',
                }}
              />
              {/* 타격 충격파 링 */}
              {pressed && (
                <span
                  style={{
                    position: 'absolute',
                    width: 84,
                    height: 84,
                    borderRadius: 999,
                    border: '4px solid #fde047',
                    boxShadow: '0 0 18px #fde047',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div
                style={{
                  position: 'relative',
                  zIndex: 2,
                  background: 'rgba(15, 23, 42, 0.78)',
                  color: '#fff',
                  padding: '4px 12px',
                  borderRadius: 999,
                  fontWeight: 900,
                  fontSize: 15,
                  border: '1px solid rgba(255,255,255,0.2)',
                }}
              >
                🥁 {side.title}
              </div>
              <div
                style={{
                  position: 'relative',
                  zIndex: 2,
                  marginTop: 4,
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#fde047',
                  background: 'rgba(0,0,0,0.65)',
                  padding: '2px 8px',
                  borderRadius: 6,
                }}
              >
                {side.key}
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  // 4. 큰북: 실제 콘서트 큰북 이미지 + 대형 중앙 터치 북면
  if (instrument === 'bass_drum') {
    const pressed = pressedLanes[0];
    const isHint = targetLanes.includes(0);
    return (
      <div
        style={{
          width: '100%',
          maxWidth: 640,
          margin: '0 auto',
          padding: '4px 12px 12px',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onHitLane(0);
          }}
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: 340,
            height: 140,
            borderRadius: 24,
            border: isHint
              ? '3px solid #fde047'
              : '2px solid rgba(236, 72, 153, 0.5)',
            background: 'radial-gradient(circle, #1e1b2e 0%, #0b1120 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            overflow: 'hidden',
            transform: pressed ? 'scale(0.95)' : 'none',
            boxShadow: pressed
              ? '0 0 36px rgba(236, 72, 153, 0.85)'
              : '0 8px 24px rgba(0,0,0,0.5)',
            transition: 'transform 0.06s ease, box-shadow 0.08s ease',
            touchAction: 'none',
          }}
        >
          <img
            src="./assets/bass_drum.png"
            alt="큰북"
            draggable={false}
            style={{
              width: 126,
              height: 126,
              objectFit: 'contain',
              transform: pressed ? 'scale(1.09)' : 'scale(1)',
              transition: 'transform 0.06s ease',
              pointerEvents: 'none',
            }}
          />
          {pressed && (
            <span
              style={{
                position: 'absolute',
                width: 118,
                height: 118,
                borderRadius: 999,
                border: '5px solid #fde047',
                boxShadow: '0 0 24px #f43f5e',
                pointerEvents: 'none',
              }}
            />
          )}
          <div style={{ textAlign: 'left', color: '#fff', zIndex: 2 }}>
            <div className="font-display" style={{ fontSize: 26, color: '#fde047' }}>
              둥! 큰북 치기
            </div>
            <div style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 700, marginTop: 2 }}>
              북면 터치 또는 Space / F / J
            </div>
          </div>
        </button>
      </div>
    );
  }

  // 5. 리코더 고음 / 저음: 지공 링 모양의 4개 음역 터치 패드
  const recorderPads = [
    { lane: 0, label: '낮은 도~미', sub: '지공 5~7개 막기', key: 'D', color: '#ef4444' },
    { lane: 1, label: '파 · 파# · 솔', sub: '지공 3~5개 막기', key: 'F', color: '#f59e0b' },
    { lane: 2, label: '라 · 시', sub: '지공 1~2개 막기', key: 'J', color: '#10b981' },
    { lane: 3, label: '높은 도~미', sub: '높은 음 / 서밍', key: 'K', color: '#3b82f6' },
  ];

  return (
    <div
      style={{
        width: '100%',
        maxWidth: 720,
        margin: '0 auto',
        padding: '6px 10px 12px',
        display: 'grid',
        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
        gap: 8,
      }}
    >
      {recorderPads.map((p) => {
        const pressed = pressedLanes[p.lane];
        const isHint = targetLanes.includes(p.lane);
        return (
          <button
            key={p.lane}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onHitLane(p.lane);
            }}
            style={{
              height: 92,
              borderRadius: 16,
              border: isHint ? '2.5px solid #fde047' : '2px solid rgba(245, 230, 204, 0.35)',
              background: pressed
                ? `linear-gradient(180deg, ${p.color}, #0f172a)`
                : 'linear-gradient(180deg, #422006 0%, #1c1917 100%)',
              boxShadow: pressed
                ? `0 0 22px ${p.color}`
                : '0 5px 14px rgba(0,0,0,0.45)',
              transform: pressed ? 'scale(0.95)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              color: '#fff',
              transition: 'transform 0.05s ease, box-shadow 0.08s ease',
              touchAction: 'none',
            }}
          >
            {/* 리코더 지공 원형 아이콘 */}
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: 999,
                background: pressed ? '#fde047' : p.color,
                border: '3px solid #f5e6cc',
                display: 'inline-block',
                boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.55)',
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 900 }}>{p.label}</span>
            <span style={{ fontSize: 10, color: '#cbd5e1', fontWeight: 700 }}>
              키 {p.key} · {p.sub}
            </span>
          </button>
        );
      })}
    </div>
  );
};
