import React from 'react';
import { ScheduledNote } from '../data/schoolRoadScore';
import { RECORDER_FINGERING } from './InstrumentDecks';

export interface RecorderPadSpec {
  slot: number; // 0..4 = 왼손(좌하단 5개), 5..8 = 오른손(우상단 4개)
  side: 'left' | 'right';
  shortLabel: string;
  holeLabel: string;
  fingerName: string;
  keyLabel: string;
  keyCodes: string[];
  color: string;
  isThumb?: boolean;
  isHalf?: boolean;
  isDouble?: boolean;
}

/**
 * 실제 리코더를 손에 들고 내려다볼 때의 정확한 방향 (아래=취구/내 몸쪽, 위=벨/끝부분)
 * - 좌하단(왼손 5개): 위에서 아래로 3번(약지) -> 2번(중지) -> 1번(검지) -> 뒤0번(엄지) -> 뒤0½(서밍)
 * - 우상단(오른손 4개): 위에서 아래로 7번(새끼) -> 6번(약지) -> 5번(중지) -> 4번(검지)
 */
export const RECORDER_LEFT_PADS: RecorderPadSpec[] = [
  {
    slot: 0,
    side: 'left',
    shortLabel: '0½',
    holeLabel: '뒤 0½ (서밍)',
    fingerName: '왼손 엄지 반열기',
    keyLabel: 'Q',
    keyCodes: ['KeyQ', 'KeyZ', 'Digit1'],
    color: '#ec4899',
    isThumb: true,
    isHalf: true,
  },
  {
    slot: 1,
    side: 'left',
    shortLabel: '0뒤',
    holeLabel: '뒤 0번',
    fingerName: '왼손 엄지',
    keyLabel: 'A',
    keyCodes: ['KeyA', 'KeyX', 'Digit2'],
    color: '#f59e0b',
    isThumb: true,
  },
  {
    slot: 2,
    side: 'left',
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

export interface ThumbPositionConfig {
  /** 엄지 상하 미세 조절 (-10 ~ +6, 단위: % of stage height) */
  offsetY: number;
  /** 엄지 안쪽(오른쪽) 돌출 조절 (0 ~ 64, 단위: px) */
  shiftX: number;
}

export const DEFAULT_THUMB_CONFIG: ThumbPositionConfig = {
  offsetY: 0,
  shiftX: 22,
};

/**
 * 중앙 리코더 지공, 캔버스 노트 레인, 좌하단/우상단 터치 패드가
 * 모두 100% 동일한 수평선(yFrac: 0~1)을 공유하도록 하는 단일 좌표 계산기
 *
 * - 아래(y=1.0) = 취구(입 대는 곳, 내 몸쪽)
 * - 위(y=0.0)   = 벨(리코더 끝부분)
 */
export function getRecorderSlotYFrac(
  slot: number,
  thumbConfig: ThumbPositionConfig
): number {
  const dy = thumbConfig.offsetY / 100;
  switch (slot) {
    // 우상단(오른손: 위->아래 = 7, 6, 5, 4번)
    case 8:
      return 0.105; // 7번 새끼 (벨 쪽)
    case 7:
      return 0.215; // 6번 약지
    case 6:
      return 0.325; // 5번 중지
    case 5:
      return 0.435; // 4번 검지
    // 좌하단(왼손: 위->아래 = 3, 2, 1, 뒤0, 뒤0½)
    case 4:
      return 0.545; // 3번 약지
    case 3:
      return 0.65; // 2번 중지
    case 2:
      return 0.755; // 1번 검지 (취구 쪽)
    case 1: {
      // 뒤 0번(엄지): 사용자 조절 반영 (안쪽 돌출 시 검지 옆까지 올라올 수 있음)
      const minY = thumbConfig.shiftX >= 32 ? 0.68 : 0.82;
      return Math.min(0.895, Math.max(minY, 0.855 + dy));
    }
    case 0:
    default: {
      // 뒤 0½(서밍): 뒤 0번 바로 아래
      const thumbY = getRecorderSlotYFrac(1, thumbConfig);
      return Math.min(0.958, thumbY + 0.088);
    }
  }
}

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
 * 중앙 리코더(아래=취구, 위=벨)의 각 지공 위치와 100% 수평 동기화되어
 * 좌하단(왼손 5개) & 우상단(오른손 4개)으로만 깔끔하게 노트가 방사되는 60fps 렌더러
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
  thumbConfig: ThumbPositionConfig;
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
    thumbConfig,
    slotFlash,
    heldSlots,
    particles,
    judgeFx,
    perfNow,
  } = params;

  ctx.clearRect(0, 0, W, H);

  const centerBandW = Math.min(116, Math.max(84, W * 0.22));
  const centerLeftX = (W - centerBandW) / 2;
  const centerRightX = (W + centerBandW) / 2;
  const leftHitX = 18;
  const leftThumbHitX = Math.min(centerLeftX - 42, leftHitX + thumbConfig.shiftX);
  const rightHitX = W - 18;
  const rightTravel = Math.max(40, rightHitX - centerRightX);
  const trackHalfH = Math.max(14, H * 0.047);

  const getHitX = (slot: number) => {
    if (slot >= 5) return rightHitX;
    return slot <= 1 ? leftThumbHitX : leftHitX;
  };

  // 1. 좌하단(왼손 5개) 전용 트랙 배경 (좌상단은 비워두어 실제 악기 대각선 느낌!)
  const leftTrackSlots = [4, 3, 2, 1, 0];
  leftTrackSlots.forEach((slot, idx) => {
    const cy = getRecorderSlotYFrac(slot, thumbConfig) * H;
    const hitX = getHitX(slot);
    const travel = Math.max(36, centerLeftX - hitX);
    const isHeld = heldSlots.has(slot);
    const pad = RECORDER_LEFT_PADS[slot];

    ctx.fillStyle = isHeld
      ? 'rgba(16, 185, 129, 0.2)'
      : idx % 2 === 0
      ? 'rgba(15, 23, 42, 0.72)'
      : 'rgba(30, 41, 59, 0.56)';
    ctx.beginPath();
    ctx.roundRect(hitX - 10, cy - trackHalfH, travel + 12, trackHalfH * 2, 10);
    ctx.fill();

    // 레인 가이드 중심선
    ctx.strokeStyle = `${pad.color}44`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hitX, cy);
    ctx.lineTo(centerLeftX, cy);
    ctx.stroke();

    if (slotFlash[slot] > 0.02) {
      const g = ctx.createLinearGradient(hitX, 0, hitX + Math.min(130, travel), 0);
      g.addColorStop(0, `rgba(250, 204, 21, ${0.48 * slotFlash[slot]})`);
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(hitX - 10, cy - trackHalfH, Math.min(130, travel) + 10, trackHalfH * 2, 10);
      ctx.fill();
      slotFlash[slot] *= 0.85;
    }

    // 타겟 링
    ctx.strokeStyle = isHeld ? '#34d399' : 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = isHeld ? 3 : 2;
    ctx.beginPath();
    ctx.arc(hitX, cy, Math.min(14, trackHalfH * 0.72), 0, Math.PI * 2);
    ctx.stroke();
  });

  // 2. 우상단(오른손 4개) 전용 트랙 배경 (우하단은 비워둠!)
  const rightTrackSlots = [8, 7, 6, 5];
  rightTrackSlots.forEach((slot, idx) => {
    const cy = getRecorderSlotYFrac(slot, thumbConfig) * H;
    const isHeld = heldSlots.has(slot);
    const pad = RECORDER_RIGHT_PADS[slot - 5];

    ctx.fillStyle = isHeld
      ? 'rgba(16, 185, 129, 0.2)'
      : idx % 2 === 0
      ? 'rgba(15, 23, 42, 0.72)'
      : 'rgba(30, 41, 59, 0.56)';
    ctx.beginPath();
    ctx.roundRect(centerRightX - 2, cy - trackHalfH, rightTravel + 12, trackHalfH * 2, 10);
    ctx.fill();

    ctx.strokeStyle = `${pad.color}44`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(centerRightX, cy);
    ctx.lineTo(rightHitX, cy);
    ctx.stroke();

    if (slotFlash[slot] > 0.02) {
      const g = ctx.createLinearGradient(rightHitX, 0, rightHitX - Math.min(130, rightTravel), 0);
      g.addColorStop(0, `rgba(250, 204, 21, ${0.48 * slotFlash[slot]})`);
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(
        rightHitX - Math.min(130, rightTravel),
        cy - trackHalfH,
        Math.min(130, rightTravel) + 10,
        trackHalfH * 2,
        10
      );
      ctx.fill();
      slotFlash[slot] *= 0.85;
    }

    ctx.strokeStyle = isHeld ? '#34d399' : 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = isHeld ? 3 : 2;
    ctx.beginPath();
    ctx.arc(rightHitX, cy, Math.min(14, trackHalfH * 0.72), 0, Math.PI * 2);
    ctx.stroke();
  });

  // 3. 좌하단 / 우상단 판정선 세로 가이드
  const rightTopY = getRecorderSlotYFrac(8, thumbConfig) * H - trackHalfH;
  const rightBotY = getRecorderSlotYFrac(5, thumbConfig) * H + trackHalfH;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rightHitX, rightTopY);
  ctx.lineTo(rightHitX, rightBotY);
  ctx.stroke();

  const leftFingerTopY = getRecorderSlotYFrac(4, thumbConfig) * H - trackHalfH;
  const leftFingerBotY = getRecorderSlotYFrac(2, thumbConfig) * H + trackHalfH;
  ctx.beginPath();
  ctx.moveTo(leftHitX, leftFingerTopY);
  ctx.lineTo(leftHitX, leftFingerBotY);
  ctx.stroke();

  const thumbTopY = getRecorderSlotYFrac(1, thumbConfig) * H - trackHalfH;
  const thumbBotY = getRecorderSlotYFrac(0, thumbConfig) * H + trackHalfH;
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(leftThumbHitX, thumbTopY);
  ctx.lineTo(leftThumbHitX, thumbBotY);
  ctx.stroke();

  // 4. 중앙 리코더 기둥 배경
  const centerGrad = ctx.createLinearGradient(centerLeftX, 0, centerRightX, 0);
  centerGrad.addColorStop(0, 'rgba(15, 23, 42, 0.92)');
  centerGrad.addColorStop(0.5, 'rgba(30, 41, 59, 0.95)');
  centerGrad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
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

  // 5. 박자 눈금선 (좌하단 & 우상단 트랙 영역에만 표시)
  const minBeat = Math.max(0, Math.floor(nowBeat - 0.5));
  const maxBeat = Math.min(totalBeats, Math.ceil(nowBeat + visibleBeatsAhead + 0.5));
  const leftTravelBase = Math.max(36, centerLeftX - leftHitX);
  for (let b = minBeat; b <= maxBeat; b++) {
    const beatsUntil = b - nowBeat;
    const progress = 1 - beatsUntil / visibleBeatsAhead;
    if (progress < 0 || progress > 1.05) continue;
    const isBar = b % 4 === 0;
    ctx.strokeStyle = isBar ? 'rgba(226, 232, 240, 0.34)' : 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = isBar ? 2 : 1;

    const xl = centerLeftX - progress * leftTravelBase;
    const xr = centerRightX + progress * rightTravel;
    ctx.beginPath();
    ctx.moveTo(xl, leftFingerTopY);
    ctx.lineTo(xl, thumbBotY);
    ctx.moveTo(xr, rightTopY);
    ctx.lineTo(xr, rightBotY);
    ctx.stroke();
  }

  // 6. 지공 노트 렌더링 (중앙에서 좌하단 5개 / 우상단 4개로 동시 이동)
  const noteRadius = Math.min(15, Math.max(10, trackHalfH * 0.72));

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
    if (status === 'miss') ctx.globalAlpha = 0.28;

    // 좌측 3,2,1번 연결선
    const leftFingerSlots = leftSlots.filter((s) => s >= 2);
    if (leftFingerSlots.length >= 2) {
      const xl = centerLeftX - progress * leftTravelBase;
      const ys = leftFingerSlots.map((s) => getRecorderSlotYFrac(s, thumbConfig) * H);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(xl, Math.min(...ys));
      ctx.lineTo(xl, Math.max(...ys));
      ctx.stroke();
    }

    // 우측 4,5,6,7번 연결선
    if (rightSlots.length >= 2) {
      const xr = centerRightX + progress * rightTravel;
      const ys = rightSlots.map((s) => getRecorderSlotYFrac(s, thumbConfig) * H);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(xr, Math.min(...ys));
      ctx.lineTo(xr, Math.max(...ys));
      ctx.stroke();
    }

    // 좌하단 5개 슬롯 개별 노트
    const topMostLeftSlot = leftSlots.length
      ? leftSlots.reduce((best, s) =>
          getRecorderSlotYFrac(s, thumbConfig) < getRecorderSlotYFrac(best, thumbConfig)
            ? s
            : best
        )
      : -1;

    leftSlots.forEach((slot) => {
      const pad = RECORDER_LEFT_PADS[slot];
      const cy = getRecorderSlotYFrac(slot, thumbConfig) * H;
      const hitX = getHitX(slot);
      const travel = Math.max(36, centerLeftX - hitX);
      const x = centerLeftX - progress * travel;
      if (x < hitX - 28 || x > centerLeftX + 18) return;

      if (note.dur >= 1.25) {
        const tailPx = Math.min(
          centerLeftX - x,
          ((note.dur - 0.15) / visibleBeatsAhead) * travel
        );
        if (tailPx > 8) {
          ctx.fillStyle = `${pad.color}55`;
          ctx.strokeStyle = `${pad.color}cc`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(x, cy - noteRadius * 0.45, tailPx, noteRadius * 0.9, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.fillStyle = pad.color;
      ctx.shadowColor = pad.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(x, cy, noteRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (pad.isHalf) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.beginPath();
        ctx.arc(x, cy, noteRadius - 2.5, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 10px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad.shortLabel, x, cy + 0.5);

      if (slot === topMostLeftSlot) {
        const tagY = Math.max(14, cy - noteRadius - 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.beginPath();
        ctx.roundRect(x - 18, tagY - 9, 36, 17, 6);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 11px "Noto Sans KR", sans-serif';
        ctx.fillText(note.solfege, x, tagY);
      }
    });

    // 우상단 4개 슬롯 개별 노트
    const topMostRightSlot = rightSlots.length
      ? rightSlots.reduce((best, s) =>
          getRecorderSlotYFrac(s, thumbConfig) < getRecorderSlotYFrac(best, thumbConfig)
            ? s
            : best
        )
      : -1;

    rightSlots.forEach((slot) => {
      const pad = RECORDER_RIGHT_PADS[slot - 5];
      const cy = getRecorderSlotYFrac(slot, thumbConfig) * H;
      const x = centerRightX + progress * rightTravel;
      if (x < centerRightX - 18 || x > rightHitX + 28) return;

      if (note.dur >= 1.25) {
        const tailPx = Math.min(
          x - centerRightX,
          ((note.dur - 0.15) / visibleBeatsAhead) * rightTravel
        );
        if (tailPx > 8) {
          ctx.fillStyle = `${pad.color}55`;
          ctx.strokeStyle = `${pad.color}cc`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(x - tailPx, cy - noteRadius * 0.45, tailPx, noteRadius * 0.9, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.fillStyle = pad.color;
      ctx.shadowColor = pad.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(x, cy, noteRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 10px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad.shortLabel, x, cy + 0.5);

      if (slot === topMostRightSlot) {
        const tagY = Math.max(14, cy - noteRadius - 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.beginPath();
        ctx.roundRect(x - 18, tagY - 9, 36, 17, 6);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 11px "Noto Sans KR", sans-serif';
        ctx.fillText(note.solfege, x, tagY);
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
    ctx.font = '900 24px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fx.text, W / 2, H * 0.14 - age * 22);
    if (fx.sub) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 12px "Noto Sans KR", sans-serif';
      ctx.fillText(fx.sub, W / 2, H * 0.14 - age * 22 + 19);
    }
    ctx.restore();
  }

  // 9. 전주 / 카운트다운 오버레이
  if (nowBeat < 0) {
    const isCount4 = nowBeat >= -4.2;
    const countNum = Math.min(4, Math.max(1, Math.ceil(-nowBeat)));
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${isCount4 ? 80 : 28}px "Jua", "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isCount4 ? String(countNum) : '♪ 교과서 전주 듣는 중...', W / 2, H * 0.42);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 15px "Noto Sans KR", sans-serif';
    ctx.fillText(
      isCount4
        ? '좌하단(왼손 0~3번) · 우상단(오른손 4~7번) 구멍을 막으세요!'
        : '아래가 취구(내 몸쪽)입니다 · 실제 리코더 방향 그대로!',
      W / 2,
      H * 0.56
    );
    ctx.restore();
  }
}

export function spawnRecorderSlotParticles(
  canvas: HTMLCanvasElement | null,
  slots: number[],
  thumbConfig: ThumbPositionConfig,
  color: string,
  particles: RecorderParticle[]
) {
  if (!canvas) return;
  const W = canvas.width;
  const H = canvas.height;
  const centerBandW = Math.min(116, Math.max(84, W * 0.22));
  const centerLeftX = (W - centerBandW) / 2;
  const leftHitX = 18;
  const leftThumbHitX = Math.min(centerLeftX - 42, leftHitX + thumbConfig.shiftX);
  const rightHitX = W - 18;

  for (const slot of slots) {
    const cx = slot >= 5 ? rightHitX : slot <= 1 ? leftThumbHitX : leftHitX;
    const cy = getRecorderSlotYFrac(slot, thumbConfig) * H;
    for (let i = 0; i < 7; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 3.4;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        alpha: 1,
        radius: 2.5 + Math.random() * 2.8,
      });
    }
  }
}

/**
 * 중앙 인체공학 리코더 (아래=취구/내 몸쪽, 위=벨)
 * - 모든 지공(뒤0, 1~7번)의 Y좌표가 캔버스 노트 레인 & 좌하단/우상단 패드와 100% 일직선 동기화!
 * - 현재 막을 구멍(노랑/초록) + 다음에 누를 음의 구멍(하늘색 점선 링) 동시 표시!
 */
interface RecorderCenterOverlayProps {
  activePitch: string;
  nextPitch: string | null;
  system: 'german' | 'baroque';
  thumbConfig: ThumbPositionConfig;
  heldSlots: Set<number>;
}

export const RecorderCenterOverlay: React.FC<RecorderCenterOverlayProps> = ({
  activePitch,
  nextPitch,
  system,
  thumbConfig,
  heldSlots,
}) => {
  const reqSlots = getRequiredRecorderSlots(activePitch, system);
  const nextSlots = nextPitch ? getRequiredRecorderSlots(nextPitch, system) : [];
  const reqSet = new Set(reqSlots);
  const nextSet = new Set(nextSlots);

  const frontSlots = [8, 7, 6, 5, 4, 3, 2]; // 위(벨쪽 7번) -> 아래(취구쪽 1번)
  const thumbYFrac = getRecorderSlotYFrac(1, thumbConfig);
  const halfYFrac = getRecorderSlotYFrac(0, thumbConfig);

  const getHoleStyle = (slot: number) => {
    const req = reqSet.has(slot);
    const held = heldSlots.has(slot);
    const upcomingNext = nextSet.has(slot);
    if (req && held) {
      return {
        bg: '#34d399',
        border: '2.5px solid #ecfdf5',
        glow: '0 0 12px #34d399',
        nextRing: upcomingNext,
      };
    }
    if (req && !held) {
      return {
        bg: '#fde047',
        border: '2.5px solid #ffffff',
        glow: '0 0 12px #fde047',
        nextRing: upcomingNext,
      };
    }
    if (!req && held) {
      return {
        bg: '#f87171',
        border: '2.5px solid #fecaca',
        glow: '0 0 10px #ef4444',
        nextRing: upcomingNext,
      };
    }
    return {
      bg: '#1c1917',
      border: upcomingNext ? '2px dashed #38bdf8' : '1.5px solid rgba(254, 243, 199, 0.5)',
      glow: upcomingNext ? '0 0 8px rgba(56, 189, 248, 0.65)' : 'none',
      nextRing: upcomingNext,
    };
  };

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'clamp(84px, 22%, 116px)',
        pointerEvents: 'none',
        zIndex: 5,
      }}
    >
      {/* 리코더 본체 관 (위=벨, 아래=취구/내 몸쪽) */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          transform: 'translateX(-50%)',
          top: '3%',
          bottom: '2%',
          width: 40,
          borderRadius: '18px 18px 12px 12px',
          background:
            'linear-gradient(90deg, #5c3a21 0%, #8c5a32 32%, #b07d4f 52%, #5c3a21 100%)',
          border: '1.5px solid rgba(254, 243, 199, 0.45)',
          boxShadow: '0 0 18px rgba(0,0,0,0.65)',
        }}
      >
        {/* 상단 벨(끝부분) 아이보리 링 */}
        <div
          style={{
            position: 'absolute',
            top: -3,
            left: -5,
            right: -5,
            height: 11,
            borderRadius: 999,
            background: 'linear-gradient(90deg, #e7d7b9, #fffbeb, #d6c29f)',
            border: '1px solid #92400e',
          }}
        />
        {/* 왼손/오른손 중간 관절 링 (y=48.5%) */}
        <div
          style={{
            position: 'absolute',
            top: '48.5%',
            left: -4,
            right: -4,
            height: 8,
            transform: 'translateY(-50%)',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #e7d7b9, #fffbeb, #d6c29f)',
            border: '1px solid #92400e',
          }}
        />
        {/* 하단 취구(마우스피스 · 내 몸쪽) */}
        <div
          style={{
            position: 'absolute',
            bottom: -2,
            left: -2,
            right: -2,
            height: '11%',
            minHeight: 28,
            borderRadius: '6px 6px 14px 14px',
            background: 'linear-gradient(90deg, #e7d7b9, #fffbeb, #d6c29f)',
            border: '1.5px solid #92400e',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 취구 바람 구멍(라비움) */}
          <span
            style={{
              width: 12,
              height: 6,
              borderRadius: 2,
              background: '#29170b',
              marginBottom: 2,
            }}
          />
          <span style={{ fontSize: 8.5, fontWeight: 900, color: '#78350f', lineHeight: 1 }}>
            취구(몸쪽)
          </span>
        </div>
      </div>

      {/* 상단 벨 라벨 */}
      <div
        style={{
          position: 'absolute',
          top: 2,
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: 9,
          fontWeight: 800,
          color: '#cbd5e1',
          background: 'rgba(15,23,42,0.8)',
          padding: '0 6px',
          borderRadius: 99,
          whiteSpace: 'nowrap',
        }}
      >
        ▲ 끝(벨)
      </div>

      {/* 앞구멍 1~7번 (노트 레인과 100% 동일 Y좌표!) */}
      {frontSlots.map((slot) => {
        const yPct = getRecorderSlotYFrac(slot, thumbConfig) * 100;
        const holeNum = slot - 1; // slot 2->1번 .. slot 8->7번
        const st = getHoleStyle(slot);
        const isRight = slot >= 5;

        return (
          <div
            key={slot}
            style={{
              position: 'absolute',
              left: '50%',
              top: `${yPct}%`,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: holeNum >= 6 ? 20 : 18,
                height: holeNum >= 6 ? 20 : 18,
                borderRadius: 999,
                background: st.bg,
                border: st.border,
                boxShadow: st.glow,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 9.5,
                fontWeight: 900,
                color: reqSet.has(slot) ? '#0f172a' : '#f8fafc',
              }}
            >
              {holeNum}
            </div>
            {/* 다음 음 미리보기 링(하늘색) */}
            {st.nextRing && !reqSet.has(slot) && (
              <span
                style={{
                  position: 'absolute',
                  [isRight ? 'right' : 'left']: -17,
                  fontSize: 8.5,
                  fontWeight: 900,
                  color: '#38bdf8',
                }}
              >
                다음
              </span>
            )}
          </div>
        );
      })}

      {/* 뒤 0번(엄지) & 0½(서밍) — 좌측 엄지 트랙과 100% 동일 Y좌표! */}
      {[1, 0].map((slot) => {
        const yPct = (slot === 1 ? thumbYFrac : halfYFrac) * 100;
        const st = getHoleStyle(slot);
        return (
          <div
            key={slot}
            style={{
              position: 'absolute',
              left: 6,
              top: `${yPct}%`,
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: 20,
                height: 20,
                borderRadius: 999,
                background: st.bg,
                border: st.border,
                boxShadow: st.glow,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 8.5,
                fontWeight: 900,
                color: reqSet.has(slot) ? '#0f172a' : '#fde047',
              }}
            >
              {slot === 0 && (
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: '50%',
                    background: 'rgba(15, 23, 42, 0.65)',
                  }}
                />
              )}
              <span style={{ position: 'relative', zIndex: 1 }}>
                {slot === 1 ? '뒤0' : '0½'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface RecorderStageFullProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  activePitch: string;
  nextPitch: string | null;
  activeSolfege: string;
  nextSolfege: string | null;
  system: 'german' | 'baroque';
  lockMode: boolean;
  thumbConfig: ThumbPositionConfig;
  heldSlots: Set<number>;
  onChangeThumbConfig: (next: ThumbPositionConfig) => void;
  onToggleSystem: () => void;
  onOpenChart: () => void;
  onPointerDownPad: (slot: number, pointerId: number) => void;
  onPointerUpPad: (slot: number, pointerId: number) => void;
}

/**
 * 실제 리코더 연주 인체공학 스테이지:
 * - 좌상단: 왼손 엄지 위치 조절 미니 패널 (위/아래 + 바깥/안쪽)
 * - 좌하단: 왼손 5개 지공 패드 (3번, 2번, 1번 + 조절 가능한 뒤0번, 0½ 서밍)
 * - 중앙:   취구(아래)~벨(위) 동기화 리코더 + 좌하단/우상단 방사형 노트 캔버스
 * - 우상단: 오른손 4개 지공 패드 (7번, 6번, 5번, 4번)
 * - 우하단: 현재 음(NOW) + 다음 누를 음(NEXT) 실시간 운지 변화 가이드
 */
export const RecorderErgonomicStage: React.FC<RecorderStageFullProps> = ({
  canvasRef,
  activePitch,
  nextPitch,
  activeSolfege,
  nextSolfege,
  system,
  lockMode,
  thumbConfig,
  heldSlots,
  onChangeThumbConfig,
  onToggleSystem,
  onOpenChart,
  onPointerDownPad,
  onPointerUpPad,
}) => {
  const reqSlots = getRequiredRecorderSlots(activePitch, system);
  const nextSlots = nextPitch ? getRequiredRecorderSlots(nextPitch, system) : [];
  const reqSet = new Set(reqSlots);
  const nextSet = new Set(nextSlots);

  // 현재 음 -> 다음 음 전환 시 추가/해제할 구멍 계산
  const nextAddSlots = nextSlots.filter((s) => !reqSet.has(s));
  const nextLiftSlots = reqSlots.filter((s) => !nextSet.has(s));
  const slotToShort = (s: number) =>
    s < 5 ? RECORDER_LEFT_PADS[s].shortLabel : RECORDER_RIGHT_PADS[s - 5].shortLabel;

  const renderFloatingPad = (pad: RecorderPadSpec) => {
    const yPct = getRecorderSlotYFrac(pad.slot, thumbConfig) * 100;
    const held = heldSlots.has(pad.slot);
    const req = reqSet.has(pad.slot);
    const nextNeed = nextSet.has(pad.slot);
    const rightMatch = held && req;
    const wrongExtra = held && !req;
    const needCover = !held && req;
    const shiftX = pad.isThumb ? thumbConfig.shiftX : 0;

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
          position: 'absolute',
          top: `${yPct}%`,
          left: pad.side === 'left' ? 6 + shiftX : 6,
          right: pad.side === 'right' ? 6 : 6 - shiftX,
          height: pad.isThumb ? '8.2%' : '9.6%',
          minHeight: 38,
          transform: `translateY(-50%) ${held ? 'scale(0.95)' : ''}`,
          zIndex: pad.isThumb ? 12 : 10,
          borderRadius: 13,
          border: rightMatch
            ? '2.5px solid #34d399'
            : wrongExtra
            ? '2.5px solid #f87171'
            : needCover
            ? '2.5px solid #fde047'
            : nextNeed
            ? '2px dashed #38bdf8'
            : '1.5px solid rgba(245, 230, 204, 0.3)',
          background: rightMatch
            ? 'linear-gradient(135deg, #065f46 0%, #047857 100%)'
            : wrongExtra
            ? 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)'
            : needCover
            ? `linear-gradient(135deg, ${pad.color}55 0%, #1e293b 100%)`
            : 'linear-gradient(135deg, #2b1d14 0%, #16100c 100%)',
          boxShadow: rightMatch
            ? '0 0 16px rgba(52, 211, 153, 0.65)'
            : needCover
            ? '0 0 14px rgba(253, 224, 71, 0.45)'
            : '0 4px 10px rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          padding: '0 9px',
          color: '#fff',
          transition: 'transform 0.05s ease, border-color 0.08s ease, background 0.08s ease',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {/* 지공 아이콘 */}
          {pad.isDouble ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 999,
                  background: held ? '#020617' : pad.color,
                  border: `2px solid ${held ? '#34d399' : '#f5e6cc'}`,
                }}
              />
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: held ? '#020617' : pad.color,
                  border: `1.5px solid ${held ? '#34d399' : '#f5e6cc'}`,
                }}
              />
            </span>
          ) : (
            <span
              style={{
                position: 'relative',
                width: 18,
                height: 18,
                borderRadius: 999,
                background: held ? '#020617' : pad.color,
                border: `2.5px solid ${held ? '#34d399' : '#f5e6cc'}`,
                flexShrink: 0,
                overflow: 'hidden',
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

          <div style={{ textAlign: 'left', minWidth: 0 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 900,
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
              }}
            >
              {pad.holeLabel}
            </div>
            <div
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                color: rightMatch
                  ? '#a7f3d0'
                  : wrongExtra
                  ? '#fecaca'
                  : needCover
                  ? '#fde047'
                  : nextNeed
                  ? '#7dd3fc'
                  : '#94a3b8',
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
              }}
            >
              {rightMatch
                ? '막음 ✓'
                : wrongExtra
                ? '떼기!'
                : needCover
                ? '막기!'
                : nextNeed
                ? '다음 예정'
                : pad.fingerName}
            </div>
          </div>
        </div>

        <span
          style={{
            fontSize: 9.5,
            fontWeight: 800,
            color: 'rgba(226, 232, 240, 0.8)',
            background: 'rgba(0,0,0,0.4)',
            padding: '2px 5px',
            borderRadius: 5,
            flexShrink: 0,
          }}
        >
          {pad.keyLabel}
        </span>
      </button>
    );
  };

  return (
    <div
      style={{
        flex: 1,
        minHeight: 360,
        width: '100%',
        maxWidth: 1140,
        margin: '0 auto',
        padding: '4px 6px 6px',
        display: 'flex',
        alignItems: 'stretch',
        overflow: 'hidden',
      }}
    >
      {/* 좌측 영역: 좌상단(엄지 위치 조절) + 좌하단(왼손 5개 패드: 3,2,1,뒤0,0½) */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          width: 'clamp(124px, 19vw, 176px)',
          flexShrink: 0,
          background: 'rgba(15, 23, 42, 0.85)',
          borderRadius: '14px 0 0 14px',
          border: '1px solid rgba(148,163,184,0.2)',
          borderRight: 'none',
          touchAction: 'none',
        }}
      >
        {/* 좌상단: 왼손 엄지 인체공학 위치 조절 패널 */}
        <div
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            right: 8,
            background: 'rgba(30, 41, 59, 0.92)',
            border: '1px solid rgba(250, 204, 21, 0.3)',
            borderRadius: 12,
            padding: '8px 8px',
            zIndex: 15,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 10.5, fontWeight: 900, color: '#fde047' }}>
              👍 왼손 엄지 조절
            </span>
            <button
              type="button"
              onClick={() => onChangeThumbConfig(DEFAULT_THUMB_CONFIG)}
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#cbd5e1',
                border: 'none',
                borderRadius: 6,
                padding: '2px 5px',
                fontSize: 9,
                fontWeight: 700,
              }}
            >
              기본
            </button>
          </div>

          <label style={{ display: 'block', fontSize: 9.5, color: '#cbd5e1', fontWeight: 700 }}>
            위·아래 ({thumbConfig.offsetY > 0 ? `+${thumbConfig.offsetY}` : thumbConfig.offsetY})
            <input
              type="range"
              min={-10}
              max={4}
              step={1}
              value={thumbConfig.offsetY}
              onChange={(e) =>
                onChangeThumbConfig({ ...thumbConfig, offsetY: Number(e.target.value) })
              }
              style={{ width: '100%', marginTop: 2, accentColor: '#f59e0b' }}
            />
          </label>

          <label
            style={{
              display: 'block',
              fontSize: 9.5,
              color: '#cbd5e1',
              fontWeight: 700,
              marginTop: 4,
            }}
          >
            바깥·안쪽 ({thumbConfig.shiftX}px)
            <input
              type="range"
              min={0}
              max={64}
              step={4}
              value={thumbConfig.shiftX}
              onChange={(e) =>
                onChangeThumbConfig({ ...thumbConfig, shiftX: Number(e.target.value) })
              }
              style={{ width: '100%', marginTop: 2, accentColor: '#f59e0b' }}
            />
          </label>
        </div>

        {/* 좌하단 왼손 라벨 */}
        <div
          style={{
            position: 'absolute',
            top: '46%',
            left: 10,
            fontSize: 10.5,
            fontWeight: 900,
            color: '#fbbf24',
          }}
        >
          ✋ 왼손 (좌하단 · 취구쪽)
        </div>

        {/* 좌하단 5개 패드 (3,2,1,뒤0,0½) */}
        {[4, 3, 2, 1, 0].map((slot) => renderFloatingPad(RECORDER_LEFT_PADS[slot]))}
      </div>

      {/* 중앙: 방사형 캔버스 + 취구(아래) 동기화 리코더 */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          flex: 1,
          minWidth: 160,
          overflow: 'hidden',
          borderTop: '1px solid rgba(148,163,184,0.2)',
          borderBottom: '1px solid rgba(148,163,184,0.2)',
          background: 'rgba(2, 6, 23, 0.45)',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block' }}
        />
        <RecorderCenterOverlay
          activePitch={activePitch}
          nextPitch={nextPitch}
          system={system}
          thumbConfig={thumbConfig}
          heldSlots={heldSlots}
        />
      </div>

      {/* 우측 영역: 우상단(오른손 4개 패드: 7,6,5,4) + 우하단(현재/다음 음 운지 가이드) */}
      <div
        style={{
          position: 'relative',
          width: 'clamp(124px, 19vw, 176px)',
          flexShrink: 0,
          background: 'rgba(15, 23, 42, 0.85)',
          borderRadius: '0 14px 14px 0',
          border: '1px solid rgba(148,163,184,0.2)',
          borderLeft: 'none',
          touchAction: 'none',
        }}
      >
        {/* 우상단 오른손 라벨 */}
        <div
          style={{
            position: 'absolute',
            top: 4,
            right: 10,
            fontSize: 10.5,
            fontWeight: 900,
            color: '#38bdf8',
          }}
        >
          🤚 오른손 (우상단 · 벨쪽)
        </div>

        {/* 우상단 4개 패드 (7,6,5,4) */}
        {[8, 7, 6, 5].map((slot) => renderFloatingPad(RECORDER_RIGHT_PADS[slot - 5]))}

        {/* 우하단: 현재 음(NOW) & 다음에 누를 음(NEXT) 실시간 가이드 + 독일식/운지표 */}
        <div
          style={{
            position: 'absolute',
            top: '53%',
            bottom: 8,
            left: 8,
            right: 8,
            background: 'rgba(30, 41, 59, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: 14,
            padding: '10px 8px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 6,
            overflow: 'hidden',
          }}
        >
          {/* 지금 막을 음 */}
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 800 }}>지금 막을 음</div>
            <div
              className="font-display"
              style={{ fontSize: 26, color: '#fde047', lineHeight: 1.1, marginTop: 1 }}
            >
              {activeSolfege}
            </div>
            <div style={{ fontSize: 10.5, color: '#34d399', fontWeight: 800, marginTop: 2 }}>
              {reqSlots.map(slotToShort).join(' · ')}
            </div>
          </div>

          {/* 다음에 누를 음 미리보기 */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px dashed rgba(56, 189, 248, 0.5)',
              borderRadius: 10,
              padding: '6px 6px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 9.5, color: '#7dd3fc', fontWeight: 800 }}>
              ▶ 다음에 누를 음
            </div>
            {nextPitch ? (
              <>
                <div
                  className="font-display"
                  style={{ fontSize: 19, color: '#38bdf8', lineHeight: 1.15 }}
                >
                  {nextSolfege || RECORDER_FINGERING[nextPitch]?.label || nextPitch}
                </div>
                <div style={{ fontSize: 9.5, color: '#e2e8f0', fontWeight: 700, marginTop: 2, lineHeight: 1.35 }}>
                  {nextAddSlots.length === 0 && nextLiftSlots.length === 0 ? (
                    <span style={{ color: '#a7f3d0' }}>같은 운지 유지!</span>
                  ) : (
                    <>
                      {nextAddSlots.length > 0 && (
                        <div style={{ color: '#fde047' }}>
                          +막기: {nextAddSlots.map(slotToShort).join(', ')}
                        </div>
                      )}
                      {nextLiftSlots.length > 0 && (
                        <div style={{ color: '#fca5a5' }}>
                          -떼기: {nextLiftSlots.map(slotToShort).join(', ')}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : (
              <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700, marginTop: 2 }}>
                마지막 음!
              </div>
            )}
          </div>

          {/* 독일식/바로크식 전환 & 교과서 운지표 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <button
              type="button"
              onClick={onToggleSystem}
              style={{
                background: system === 'german' ? '#0284c7' : '#ea580c',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '5px 4px',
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
                background: 'rgba(255,255,255,0.12)',
                color: '#e2e8f0',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: 8,
                padding: '5px 4px',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              운지표
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
