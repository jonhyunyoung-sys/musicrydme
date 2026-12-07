import React from 'react';
import { ScheduledNote } from '../data/schoolRoadScore';
import { RECORDER_FINGERING } from './InstrumentDecks';

export interface RecorderPadSpec {
  slot: number; // 0..4 = 왼손(좌측 5개), 5..8 = 오른손(우측 4개)
  side: 'left' | 'right';
  rowIndex: number; // left: 0..4, right: 0..3
  shortLabel: string;
  holeLabel: string;
  fingerName: string;
  keyLabel: string;
  keyCodes: string[];
  color: string;
  isHalf?: boolean;
  isDouble?: boolean;
}

export const RECORDER_LEFT_PADS: RecorderPadSpec[] = [
  {
    slot: 0,
    side: 'left',
    rowIndex: 0,
    shortLabel: '0½',
    holeLabel: '뒤 0½ (서밍)',
    fingerName: '왼손 엄지 반열기',
    keyLabel: 'Q',
    keyCodes: ['KeyQ', 'Digit1'],
    color: '#ec4899',
    isHalf: true,
  },
  {
    slot: 1,
    side: 'left',
    rowIndex: 1,
    shortLabel: '0뒤',
    holeLabel: '뒤 0번',
    fingerName: '왼손 엄지',
    keyLabel: 'A',
    keyCodes: ['KeyA', 'Digit2'],
    color: '#f59e0b',
  },
  {
    slot: 2,
    side: 'left',
    rowIndex: 2,
    shortLabel: '1번',
    holeLabel: '앞 1번',
    fingerName: '왼손 검지',
    keyLabel: 'S',
    keyCodes: ['KeyS', 'Digit3'],
    color: '#ef4444',
  },
  {
    slot: 3,
    side: 'left',
    rowIndex: 3,
    shortLabel: '2번',
    holeLabel: '앞 2번',
    fingerName: '왼손 중지',
    keyLabel: 'D',
    keyCodes: ['KeyD', 'Digit4'],
    color: '#f97316',
  },
  {
    slot: 4,
    side: 'left',
    rowIndex: 4,
    shortLabel: '3번',
    holeLabel: '앞 3번',
    fingerName: '왼손 약지',
    keyLabel: 'F',
    keyCodes: ['KeyF', 'Digit5'],
    color: '#eab308',
  },
];

export const RECORDER_RIGHT_PADS: RecorderPadSpec[] = [
  {
    slot: 5,
    side: 'right',
    rowIndex: 0,
    shortLabel: '4번',
    holeLabel: '앞 4번',
    fingerName: '오른손 검지',
    keyLabel: 'J',
    keyCodes: ['KeyJ', 'Digit6'],
    color: '#22c55e',
  },
  {
    slot: 6,
    side: 'right',
    rowIndex: 1,
    shortLabel: '5번',
    holeLabel: '앞 5번',
    fingerName: '오른손 중지',
    keyLabel: 'K',
    keyCodes: ['KeyK', 'Digit7'],
    color: '#06b6d4',
  },
  {
    slot: 7,
    side: 'right',
    rowIndex: 2,
    shortLabel: '6번',
    holeLabel: '앞 6번',
    fingerName: '오른손 약지',
    keyLabel: 'L',
    keyCodes: ['KeyL', 'Digit8'],
    color: '#3b82f6',
    isDouble: true,
  },
  {
    slot: 8,
    side: 'right',
    rowIndex: 3,
    shortLabel: '7번',
    holeLabel: '앞 7번',
    fingerName: '오른손 새끼',
    keyLabel: ';',
    keyCodes: ['Semicolon', 'Digit9'],
    color: '#8b5cf6',
    isDouble: true,
  },
];

export const ALL_RECORDER_PADS: RecorderPadSpec[] = [
  ...RECORDER_LEFT_PADS,
  ...RECORDER_RIGHT_PADS,
];

export const RECORDER_KEY_TO_SLOT: Record<string, number> = ALL_RECORDER_PADS.reduce(
  (acc, pad) => {
    pad.keyCodes.forEach((code) => {
      acc[code] = pad.slot;
    });
    return acc;
  },
  {} as Record<string, number>
);

/**
 * 음이름과 운지 체계(독일식 G / 바로크식 B)에 따라 막아야 할 9개 슬롯 목록 반환
 * 예: C4(도) -> [1,2,3,4,5,6,7,8] (0뒤~7번 8개 구멍 전부 막기!)
 * 예: E5(높은 미) -> [0,2,3,4,5,6] (0½ 서밍 + 1~5번)
 */
export function getRequiredRecorderSlots(
  pitch: string,
  system: 'german' | 'baroque'
): number[] {
  const entry = RECORDER_FINGERING[pitch] || RECORDER_FINGERING.G4;
  const holes = system === 'german' ? entry.german : entry.baroque;
  const slots: number[] = [];
  if (holes[0] === 0.5) slots.push(0);
  else if (holes[0] === 1) slots.push(1);
  if (holes[1] === 1) slots.push(2);
  if (holes[2] === 1) slots.push(3);
  if (holes[3] === 1) slots.push(4);
  if (holes[4] === 1) slots.push(5);
  if (holes[5] === 1) slots.push(6);
  if (holes[6] === 1) slots.push(7);
  if (holes[7] === 1) slots.push(8);
  return slots;
}

export function isExactRecorderFingeringMatch(
  heldSlots: Set<number>,
  requiredSlots: number[]
): boolean {
  if (heldSlots.size !== requiredSlots.length) return false;
  for (const s of requiredSlots) {
    if (!heldSlots.has(s)) return false;
  }
  return true;
}

export interface RecorderParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  radius: number;
}

export interface RecorderJudgeFx {
  text: 'PERFECT' | 'GOOD' | 'MISS';
  sub?: string;
  color: string;
  createdAt: number;
}

/**
 * 중앙 리코더에서 좌측 5개 패드(왼손) & 우측 4개 패드(오른손)로
 * 실제 막아야 할 지공 노트가 양쪽으로 퍼져 나가는 60fps 캔버스 렌더러
 */
export function drawRecorderCenterOutCanvas(params: {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  nowBeat: number;
  totalBeats: number;
  visibleBeatsAhead: number;
  myNotes: ScheduledNote[];
  noteStatus: Map<string, 'pending' | 'perfect' | 'good' | 'miss'>;
  system: 'german' | 'baroque';
  slotFlash: number[];
  heldSlots: Set<number>;
  particles: RecorderParticle[];
  judgeFx: RecorderJudgeFx[];
  perfNow: number;
}) {
  const {
    ctx,
    W,
    H,
    nowBeat,
    totalBeats,
    visibleBeatsAhead,
    myNotes,
    noteStatus,
    system,
    slotFlash,
    heldSlots,
    particles,
    judgeFx,
    perfNow,
  } = params;

  ctx.clearRect(0, 0, W, H);

  const centerBandW = Math.min(118, Math.max(82, W * 0.21));
  const centerLeftX = (W - centerBandW) / 2;
  const centerRightX = (W + centerBandW) / 2;
  const leftHitX = 18;
  const rightHitX = W - 18;
  const leftTravel = Math.max(40, centerLeftX - leftHitX);
  const rightTravel = Math.max(40, rightHitX - centerRightX);
  const leftRowH = H / 5;
  const rightRowH = H / 4;

  // 1. 좌측 5개 레인 배경 & 플래시
  for (let r = 0; r < 5; r++) {
    const y0 = r * leftRowH;
    const isHeld = heldSlots.has(r);
    ctx.fillStyle = isHeld
      ? 'rgba(16, 185, 129, 0.16)'
      : r % 2 === 0
      ? 'rgba(15, 23, 42, 0.72)'
      : 'rgba(30, 41, 59, 0.56)';
    ctx.fillRect(0, y0, centerLeftX, leftRowH);

    if (slotFlash[r] > 0.02) {
      const g = ctx.createLinearGradient(0, 0, Math.min(140, leftTravel), 0);
      g.addColorStop(0, `rgba(250, 204, 21, ${0.42 * slotFlash[r]})`);
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0, Math.min(140, leftTravel), leftRowH);
      slotFlash[r] *= 0.85;
    }

    if (r > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(centerLeftX, y0);
      ctx.stroke();
    }
  }

  // 2. 우측 4개 레인 배경 & 플래시
  for (let r = 0; r < 4; r++) {
    const slot = r + 5;
    const y0 = r * rightRowH;
    const isHeld = heldSlots.has(slot);
    ctx.fillStyle = isHeld
      ? 'rgba(16, 185, 129, 0.16)'
      : r % 2 === 0
      ? 'rgba(15, 23, 42, 0.72)'
      : 'rgba(30, 41, 59, 0.56)';
    ctx.fillRect(centerRightX, y0, W - centerRightX, rightRowH);

    if (slotFlash[slot] > 0.02) {
      const g = ctx.createLinearGradient(W, 0, W - Math.min(140, rightTravel), 0);
      g.addColorStop(0, `rgba(250, 204, 21, ${0.42 * slotFlash[slot]})`);
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(W - Math.min(140, rightTravel), y0, Math.min(140, rightTravel), rightRowH);
      slotFlash[slot] *= 0.85;
    }

    if (r > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerRightX, y0);
      ctx.lineTo(W, y0);
      ctx.stroke();
    }
  }

  // 3. 중앙 리코더 배경 기둥
  const centerGrad = ctx.createLinearGradient(centerLeftX, 0, centerRightX, 0);
  centerGrad.addColorStop(0, 'rgba(15, 23, 42, 0.95)');
  centerGrad.addColorStop(0.5, 'rgba(30, 41, 59, 0.95)');
  centerGrad.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
  ctx.fillStyle = centerGrad;
  ctx.fillRect(centerLeftX, 0, centerBandW, H);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerLeftX, 0);
  ctx.lineTo(centerLeftX, H);
  ctx.moveTo(centerRightX, 0);
  ctx.lineTo(centerRightX, H);
  ctx.stroke();

  // 4. 박자선 (중앙 -> 좌/우로 대칭 방사)
  const minBeat = Math.max(0, Math.floor(nowBeat - 0.5));
  const maxBeat = Math.min(totalBeats, Math.ceil(nowBeat + visibleBeatsAhead + 0.5));
  for (let b = minBeat; b <= maxBeat; b++) {
    const beatsUntil = b - nowBeat;
    const progress = 1 - beatsUntil / visibleBeatsAhead;
    if (progress < 0 || progress > 1.08) continue;
    const isBar = b % 4 === 0;
    ctx.strokeStyle = isBar ? 'rgba(226, 232, 240, 0.36)' : 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = isBar ? 2 : 1;

    const xl = centerLeftX - progress * leftTravel;
    const xr = centerRightX + progress * rightTravel;
    ctx.beginPath();
    ctx.moveTo(xl, 0);
    ctx.lineTo(xl, H);
    ctx.moveTo(xr, 0);
    ctx.lineTo(xr, H);
    ctx.stroke();
  }

  // 5. 좌/우 판정선 (패드 바로 안쪽)
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.fillRect(leftHitX - 10, 0, 20, H);
  ctx.fillRect(rightHitX - 10, 0, 20, H);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(leftHitX, 0);
  ctx.lineTo(leftHitX, H);
  ctx.moveTo(rightHitX, 0);
  ctx.lineTo(rightHitX, H);
  ctx.stroke();

  // 판정선 위 구멍 타겟 링
  for (let r = 0; r < 5; r++) {
    const cy = (r + 0.5) * leftRowH;
    ctx.strokeStyle = heldSlots.has(r) ? '#34d399' : 'rgba(253, 224, 71, 0.5)';
    ctx.lineWidth = heldSlots.has(r) ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(leftHitX, cy, Math.min(13, leftRowH * 0.28), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let r = 0; r < 4; r++) {
    const cy = (r + 0.5) * rightRowH;
    const slot = r + 5;
    ctx.strokeStyle = heldSlots.has(slot) ? '#34d399' : 'rgba(253, 224, 71, 0.5)';
    ctx.lineWidth = heldSlots.has(slot) ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(rightHitX, cy, Math.min(14, rightRowH * 0.25), 0, Math.PI * 2);
    ctx.stroke();
  }

  // 6. 지공 노트 렌더링 (중앙에서 좌 5 / 우 4로 동시에 퍼짐!)
  for (const note of myNotes) {
    const status = noteStatus.get(note.id);
    if (status === 'perfect' || status === 'good') continue;

    const beatsUntil = note.absBeat - nowBeat;
    if (beatsUntil > visibleBeatsAhead + 0.2) continue;
    if (beatsUntil + note.dur < -0.5) continue;

    const progress = 1 - beatsUntil / visibleBeatsAhead;
    if (progress < -0.05) continue;

    const slots = getRequiredRecorderSlots(note.pitches[0] || 'G4', system);
    const leftSlots = slots.filter((s) => s < 5);
    const rightSlots = slots.filter((s) => s >= 5);

    ctx.save();
    if (status === 'miss') ctx.globalAlpha = 0.3;

    const xLeft = centerLeftX - progress * leftTravel;
    const xRight = centerRightX + progress * rightTravel;
    const leftRadius = Math.min(16, Math.max(10, leftRowH * 0.31));
    const rightRadius = Math.min(17, Math.max(11, rightRowH * 0.28));

    // 좌측 동시 막기 연결선 (예: 도 = 0뒤,1,2,3번이 한 묶음으로 보임)
    if (leftSlots.length >= 2 && xLeft >= -20 && xLeft <= centerLeftX + 10) {
      const yMin = (Math.min(...leftSlots) + 0.5) * leftRowH;
      const yMax = (Math.max(...leftSlots) + 0.5) * leftRowH;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(xLeft, yMin);
      ctx.lineTo(xLeft, yMax);
      ctx.stroke();
    }

    // 우측 동시 막기 연결선 (예: 도 = 4,5,6,7번이 한 묶음으로 보임)
    if (rightSlots.length >= 2 && xRight >= centerRightX - 10 && xRight <= W + 20) {
      const yMin = (Math.min(...rightSlots) - 5 + 0.5) * rightRowH;
      const yMax = (Math.max(...rightSlots) - 5 + 0.5) * rightRowH;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(xRight, yMin);
      ctx.lineTo(xRight, yMax);
      ctx.stroke();
    }

    // 좌측 5슬롯 개별 구멍 노트
    leftSlots.forEach((slot, idx) => {
      const pad = RECORDER_LEFT_PADS[slot];
      const cy = (slot + 0.5) * leftRowH;
      if (xLeft < -30 || xLeft > centerLeftX + 20) return;

      // 긴 음 꼬리 (중앙 쪽으로 늘어남)
      if (note.dur >= 1.25) {
        const tailPx = Math.min(
          centerLeftX - xLeft,
          ((note.dur - 0.15) / visibleBeatsAhead) * leftTravel
        );
        if (tailPx > 8) {
          ctx.fillStyle = `${pad.color}55`;
          ctx.strokeStyle = `${pad.color}cc`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(xLeft, cy - leftRadius * 0.45, tailPx, leftRadius * 0.9, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 구멍 원형 토큰
      ctx.fillStyle = pad.color;
      ctx.shadowColor = pad.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(xLeft, cy, leftRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 반열기(서밍) 시각 표시
      if (pad.isHalf) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.beginPath();
        ctx.arc(xLeft, cy, leftRadius - 2.5, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${leftRadius >= 14 ? 11 : 10}px "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad.shortLabel, xLeft, cy + 0.5);

      // 가장 위쪽 노트에 계이름 배지 표시
      if (idx === 0) {
        const tagY = Math.max(14, cy - leftRadius - 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.beginPath();
        ctx.roundRect(xLeft - 18, tagY - 9, 36, 17, 6);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 11px "Noto Sans KR", sans-serif';
        ctx.fillText(note.solfege, xLeft, tagY);
      }
    });

    // 우측 4슬롯 개별 구멍 노트
    rightSlots.forEach((slot, idx) => {
      const pad = RECORDER_RIGHT_PADS[slot - 5];
      const cy = (slot - 5 + 0.5) * rightRowH;
      if (xRight < centerRightX - 20 || xRight > W + 30) return;

      if (note.dur >= 1.25) {
        const tailPx = Math.min(
          xRight - centerRightX,
          ((note.dur - 0.15) / visibleBeatsAhead) * rightTravel
        );
        if (tailPx > 8) {
          ctx.fillStyle = `${pad.color}55`;
          ctx.strokeStyle = `${pad.color}cc`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(xRight - tailPx, cy - rightRadius * 0.45, tailPx, rightRadius * 0.9, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.fillStyle = pad.color;
      ctx.shadowColor = pad.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(xRight, cy, rightRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${rightRadius >= 14 ? 11 : 10}px "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad.shortLabel, xRight, cy + 0.5);

      if (idx === 0) {
        const tagY = Math.max(14, cy - rightRadius - 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.beginPath();
        ctx.roundRect(xRight - 18, tagY - 9, 36, 17, 6);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 11px "Noto Sans KR", sans-serif';
        ctx.fillText(note.solfege, xRight, tagY);
      }
    });

    ctx.restore();
  }

  // 7. 파티클
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.alpha *= 0.91;
    if (p.alpha <= 0.04) {
      particles.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 8. 판정 텍스트 (중앙 상단)
  for (let i = judgeFx.length - 1; i >= 0; i--) {
    const fx = judgeFx[i];
    const age = (perfNow - fx.createdAt) / 560;
    if (age >= 1) {
      judgeFx.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = fx.color;
    ctx.font = '900 26px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fx.text, W / 2, H * 0.2 - age * 26);
    if (fx.sub) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px "Noto Sans KR", sans-serif';
      ctx.fillText(fx.sub, W / 2, H * 0.2 - age * 26 + 20);
    }
    ctx.restore();
  }

  // 9. 전주 / 카운트다운 오버레이
  if (nowBeat < 0) {
    const isCount4 = nowBeat >= -4.2;
    const countNum = Math.min(4, Math.max(1, Math.ceil(-nowBeat)));
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${isCount4 ? 82 : 30}px "Jua", "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isCount4 ? String(countNum) : '♪ 교과서 전주 듣는 중...', W / 2, H * 0.42);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 16px "Noto Sans KR", sans-serif';
    ctx.fillText(
      isCount4
        ? '좌측(왼손 5개) · 우측(오른손 4개) 지공을 막아 연주하세요!'
        : '중앙 리코더에서 양쪽 구멍으로 노트가 다가옵니다!',
      W / 2,
      H * 0.56
    );
    ctx.restore();
  }
}

export function spawnRecorderSlotParticles(
  canvas: HTMLCanvasElement | null,
  slots: number[],
  color: string,
  particles: RecorderParticle[]
) {
  if (!canvas) return;
  const W = canvas.width;
  const H = canvas.height;
  const leftHitX = 18;
  const rightHitX = W - 18;
  const leftRowH = H / 5;
  const rightRowH = H / 4;

  for (const slot of slots) {
    const cx = slot < 5 ? leftHitX : rightHitX;
    const cy = slot < 5 ? (slot + 0.5) * leftRowH : (slot - 5 + 0.5) * rightRowH;
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 3.6;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        alpha: 1,
        radius: 2.5 + Math.random() * 3,
      });
    }
  }
}

/**
 * 실제 소프라노 리코더 사진(recorder.png) 위 픽셀 정밀 위치에
 * 실시간 막아야 할 구멍(노랑) / 현재 막은 구멍(초록) / 잘못 막은 구멍(빨강)을 오버레이 표시
 */
const FRONT_HOLE_Y_PCT = [44.4, 50.7, 57.2, 63.9, 70.7, 76.3, 84.2]; // 앞 1~7번

interface RecorderCenterOverlayProps {
  activePitch: string;
  system: 'german' | 'baroque';
  heldSlots: Set<number>;
  onToggleSystem: () => void;
  onOpenChart: () => void;
}

export const RecorderCenterOverlay: React.FC<RecorderCenterOverlayProps> = ({
  activePitch,
  system,
  heldSlots,
  onToggleSystem,
  onOpenChart,
}) => {
  const entry = RECORDER_FINGERING[activePitch] || RECORDER_FINGERING.G4;
  const requiredSlots = getRequiredRecorderSlots(activePitch, system);
  const reqSet = new Set(requiredSlots);

  const getHoleVisual = (slot: number) => {
    const req = reqSet.has(slot);
    const held = heldSlots.has(slot);
    if (req && held) return { bg: '#34d399', border: '#ecfdf5', glow: '0 0 12px #34d399' };
    if (req && !held) return { bg: '#fde047', border: '#fef08a', glow: '0 0 12px #fde047' };
    if (!req && held) return { bg: '#f87171', border: '#fecaca', glow: '0 0 10px #ef4444' };
    return { bg: 'rgba(15, 23, 42, 0.45)', border: 'rgba(255,255,255,0.35)', glow: 'none' };
  };

  const thumbReqHalf = reqSet.has(0);
  const thumbReqFull = reqSet.has(1);
  const thumbHeld = heldSlots.has(0) || heldSlots.has(1);
  const thumbMatched =
    (thumbReqHalf && heldSlots.has(0) && !heldSlots.has(1)) ||
    (thumbReqFull && heldSlots.has(1) && !heldSlots.has(0));

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'clamp(82px, 21%, 118px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 4px',
        pointerEvents: 'none',
        zIndex: 5,
      }}
    >
      {/* 상단 다가오는 음이름 배지 */}
      <div
        style={{
          background: 'rgba(15, 23, 42, 0.92)',
          border: '1.5px solid #fde047',
          borderRadius: 12,
          padding: '2px 10px',
          textAlign: 'center',
          boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 800 }}>다음 음</div>
        <div className="font-display" style={{ fontSize: 20, color: '#fde047', lineHeight: 1.1 }}>
          {entry.label}
        </div>
      </div>

      {/* 중앙 실제 리코더 이미지 + 실시간 지공 오버레이 */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 140,
          maxHeight: '72%',
          aspectRatio: '78 / 640',
          margin: '4px 0',
        }}
      >
        <img
          src="./assets/recorder.png"
          alt="실제 소프라노 리코더"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
            filter: 'drop-shadow(0 0 12px rgba(250, 204, 21, 0.18))',
          }}
        />

        {/* 뒤 0번(엄지) 표시 (리코더 목 좌측) */}
        <div
          style={{
            position: 'absolute',
            left: -20,
            top: '43%',
            transform: 'translateY(-50%)',
            width: 15,
            height: 15,
            borderRadius: 999,
            background: thumbMatched
              ? '#34d399'
              : thumbReqHalf || thumbReqFull
              ? '#fde047'
              : thumbHeld
              ? '#f87171'
              : 'rgba(15,23,42,0.75)',
            border: '2px solid #fff',
            boxShadow:
              thumbMatched
                ? '0 0 10px #34d399'
                : thumbReqHalf || thumbReqFull
                ? '0 0 10px #fde047'
                : 'none',
            overflow: 'hidden',
          }}
          title="뒤 0번 엄지 구멍"
        >
          {thumbReqHalf && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: '50%',
                background: '#0f172a',
              }}
            />
          )}
        </div>
        <span
          style={{
            position: 'absolute',
            left: -24,
            top: '36.5%',
            fontSize: 9,
            fontWeight: 900,
            color: thumbReqHalf ? '#f472b6' : '#fde047',
            textShadow: '0 1px 3px #000',
          }}
        >
          {thumbReqHalf ? '0½' : '뒤0'}
        </span>

        {/* 앞 1~7번 구멍 픽셀 정밀 오버레이 */}
        {FRONT_HOLE_Y_PCT.map((yPct, idx) => {
          const slot = idx + 2; // 앞 1번 = slot 2 .. 앞 7번 = slot 8
          const vis = getHoleVisual(slot);
          return (
            <div
              key={slot}
              style={{
                position: 'absolute',
                left: '50%',
                top: `${yPct}%`,
                transform: 'translate(-50%, -50%)',
                width: idx >= 5 ? 14 : 12,
                height: idx >= 5 ? 14 : 12,
                borderRadius: 999,
                background: vis.bg,
                border: `2px solid ${vis.border}`,
                boxShadow: vis.glow,
              }}
            />
          );
        })}
      </div>

      {/* 하단 독일식/바로크식 & 운지표 버튼 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          width: '100%',
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          onClick={onToggleSystem}
          style={{
            background: system === 'german' ? '#0284c7' : '#ea580c',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '3px 4px',
            fontSize: 10,
            fontWeight: 800,
          }}
        >
          {system === 'german' ? '독일식(G)' : '바로크(B)'}
        </button>
        <button
          type="button"
          onClick={onOpenChart}
          style={{
            background: 'rgba(15,23,42,0.88)',
            color: '#e2e8f0',
            border: '1px solid rgba(255,255,255,0.25)',
            borderRadius: 8,
            padding: '3px 4px',
            fontSize: 10,
            fontWeight: 700,
          }}
        >
          운지표
        </button>
      </div>
    </div>
  );
};

interface RecorderSidePadColumnProps {
  pads: RecorderPadSpec[];
  heldSlots: Set<number>;
  requiredSlots: number[];
  lockMode: boolean;
  onPointerDownPad: (slot: number, pointerId: number) => void;
  onPointerUpPad: (slot: number, pointerId: number) => void;
}

/**
 * 좌측 5개(왼손) 또는 우측 4개(오른손) 리코더 실제 지공 터치 패드 컬럼
 */
export const RecorderSidePadColumn: React.FC<RecorderSidePadColumnProps> = ({
  pads,
  heldSlots,
  requiredSlots,
  lockMode,
  onPointerDownPad,
  onPointerUpPad,
}) => {
  const reqSet = new Set(requiredSlots);

  return (
    <div
      style={{
        width: 'clamp(92px, 16vw, 148px)',
        flexShrink: 0,
        display: 'grid',
        gridTemplateRows: `repeat(${pads.length}, minmax(0, 1fr))`,
        gap: 6,
        padding: '4px 6px',
        background: 'rgba(15, 23, 42, 0.92)',
        borderLeft: pads[0].side === 'right' ? '1px solid rgba(148,163,184,0.22)' : 'none',
        borderRight: pads[0].side === 'left' ? '1px solid rgba(148,163,184,0.22)' : 'none',
        touchAction: 'none',
      }}
    >
      {pads.map((pad) => {
        const held = heldSlots.has(pad.slot);
        const req = reqSet.has(pad.slot);
        const rightMatch = held && req;
        const wrongExtra = held && !req;
        const needCover = !held && req;

        return (
          <button
            key={pad.slot}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              if (!lockMode) {
                try {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              onPointerDownPad(pad.slot, e.pointerId);
            }}
            onPointerUp={(e) => {
              e.preventDefault();
              onPointerUpPad(pad.slot, e.pointerId);
            }}
            onPointerCancel={(e) => {
              e.preventDefault();
              onPointerUpPad(pad.slot, e.pointerId);
            }}
            style={{
              position: 'relative',
              borderRadius: 14,
              border: rightMatch
                ? '2.5px solid #34d399'
                : wrongExtra
                ? '2.5px solid #f87171'
                : needCover
                ? '2.5px solid #fde047'
                : '1.5px solid rgba(245, 230, 204, 0.28)',
              background: rightMatch
                ? 'linear-gradient(135deg, #065f46 0%, #047857 100%)'
                : wrongExtra
                ? 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)'
                : needCover
                ? `linear-gradient(135deg, ${pad.color}44 0%, #1e293b 100%)`
                : 'linear-gradient(135deg, #2b1d14 0%, #16100c 100%)',
              boxShadow: rightMatch
                ? '0 0 18px rgba(52, 211, 153, 0.65), inset 0 2px 8px rgba(0,0,0,0.4)'
                : needCover
                ? '0 0 14px rgba(253, 224, 71, 0.45)'
                : 'inset 0 2px 6px rgba(0,0,0,0.5)',
              transform: held ? 'scale(0.96)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              padding: '4px 4px',
              color: '#fff',
              transition: 'transform 0.05s ease, border-color 0.08s ease, background 0.08s ease',
              touchAction: 'none',
              userSelect: 'none',
            }}
          >
            {/* 리코더 지공 원형(단공/쌍공/서밍) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {pad.isDouble ? (
                <>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 999,
                      background: held ? '#020617' : pad.color,
                      border: `2.5px solid ${held ? '#34d399' : '#f5e6cc'}`,
                      display: 'inline-block',
                    }}
                  />
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: 999,
                      background: held ? '#020617' : pad.color,
                      border: `2px solid ${held ? '#34d399' : '#f5e6cc'}`,
                      display: 'inline-block',
                    }}
                  />
                </>
              ) : (
                <span
                  style={{
                    position: 'relative',
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: held ? '#020617' : pad.color,
                    border: `3px solid ${held ? '#34d399' : '#f5e6cc'}`,
                    display: 'inline-block',
                    overflow: 'hidden',
                    boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.65)',
                  }}
                >
                  {pad.isHalf && (
                    <span
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: '50%',
                        background: held ? '#34d399' : '#020617',
                      }}
                    />
                  )}
                </span>
              )}
            </div>

            <div style={{ fontSize: 13, fontWeight: 900, lineHeight: 1.1 }}>
              {pad.holeLabel}
            </div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: rightMatch
                  ? '#a7f3d0'
                  : wrongExtra
                  ? '#fecaca'
                  : needCover
                  ? '#fde047'
                  : '#cbd5e1',
                lineHeight: 1.1,
              }}
            >
              {rightMatch
                ? '막음 ✓'
                : wrongExtra
                ? '떼기!'
                : needCover
                ? '막기!'
                : pad.fingerName}
            </div>
            <span
              style={{
                position: 'absolute',
                top: 4,
                right: 6,
                fontSize: 9,
                fontWeight: 800,
                color: 'rgba(226, 232, 240, 0.72)',
                background: 'rgba(0,0,0,0.4)',
                padding: '1px 4px',
                borderRadius: 4,
              }}
            >
              {pad.keyLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
};
