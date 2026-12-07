/**
 * 지학사 5학년 음악 교과서 76~77쪽 〈학교 가는 길〉 (허정미 작사 | 김광민 작곡 | 이엘림 편곡)
 * 6개 기악합주 파트 전 마디 채보 데이터 (4/4박자, 다장조)
 */

export type InstrumentId =
  | 'recorder_high'
  | 'recorder_low'
  | 'accordion'
  | 'xylophone'
  | 'snare_drum'
  | 'bass_drum';

export type SectionMode = 'full' | 'part_a' | 'part_b';

export interface InstrumentMeta {
  id: InstrumentId;
  name: string;
  shortName: string;
  emoji: string;
  image: string;
  roleDesc: string;
  color: string;
  bgGradient: string;
  kind: 'melodic' | 'snare' | 'bass';
  laneCount: number;
  laneKeys: string[];
  laneLabels: string[];
}

export const INSTRUMENTS: InstrumentMeta[] = [
  {
    id: 'recorder_high',
    name: '리코더 고음',
    shortName: '리코더(고)',
    emoji: '🪈',
    image: './assets/recorder.png',
    roleDesc: '주선율 · 실제 0~7번 지공 운지 연주',
    color: '#ef4444',
    bgGradient: 'from-rose-500 to-orange-500',
    kind: 'melodic',
    laneCount: 9,
    laneKeys: ['Q', 'A', 'S', 'D', 'F', 'J', 'K', 'L', ';'],
    laneLabels: ['0½', '0뒤', '1번', '2번', '3번', '4번', '5번', '6번', '7번'],
  },
  {
    id: 'recorder_low',
    name: '리코더 저음',
    shortName: '리코더(저)',
    emoji: '🎵',
    image: './assets/recorder.png',
    roleDesc: '아름다운 화음 · 실제 0~7번 지공 운지',
    color: '#f59e0b',
    bgGradient: 'from-amber-500 to-yellow-500',
    kind: 'melodic',
    laneCount: 9,
    laneKeys: ['Q', 'A', 'S', 'D', 'F', 'J', 'K', 'L', ';'],
    laneLabels: ['0½', '0뒤', '1번', '2번', '3번', '4번', '5번', '6번', '7번'],
  },
  {
    id: 'accordion',
    name: '아코디언',
    shortName: '아코디언',
    emoji: '🪗',
    image: './assets/accordion.png',
    roleDesc: '실제 아코디언 건반·주름통 화음 반주',
    color: '#10b981',
    bgGradient: 'from-emerald-500 to-teal-500',
    kind: 'melodic',
    laneCount: 6,
    laneKeys: ['A', 'S', 'D', 'F', 'J', 'K'],
    laneLabels: ['도', '레', '미', '파/파#', '솔', '라'],
  },
  {
    id: 'xylophone',
    name: '실로폰',
    shortName: '실로폰',
    emoji: '🎼',
    image: './assets/xylophone.png',
    roleDesc: '무지개 실로폰 음판·채 타격 연주',
    color: '#3b82f6',
    bgGradient: 'from-blue-500 to-indigo-500',
    kind: 'melodic',
    laneCount: 7,
    laneKeys: ['A', 'S', 'D', 'F', 'J', 'K', 'L'],
    laneLabels: ['미', '파/파#', '솔', '라', '시', '도↑', '레↑'],
  },
  {
    id: 'snare_drum',
    name: '작은북',
    shortName: '작은북',
    emoji: '🥁',
    image: './assets/snare_drum.png',
    roleDesc: '경쾌한 8분음표 리듬 · 왼손/오른손 스틱',
    color: '#8b5cf6',
    bgGradient: 'from-violet-500 to-purple-500',
    kind: 'snare',
    laneCount: 2,
    laneKeys: ['F', 'J'],
    laneLabels: ['왼손 (L)', '오른손 (R)'],
  },
  {
    id: 'bass_drum',
    name: '큰북',
    shortName: '큰북',
    emoji: '🪘',
    image: './assets/bass_drum.png',
    roleDesc: '든든한 1박·3박 콘서트 큰북 타격',
    color: '#ec4899',
    bgGradient: 'from-pink-500 to-rose-600',
    kind: 'bass',
    laneCount: 1,
    laneKeys: ['SPACE'],
    laneLabels: ['둥! (북면 터치 / 스페이스)'],
  },
];

export const INSTRUMENT_MAP: Record<InstrumentId, InstrumentMeta> = INSTRUMENTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<InstrumentId, InstrumentMeta>
);

export const SECTION_OPTIONS: { id: SectionMode; label: string; desc: string; measures: number }[] = [
  { id: 'full', label: '전체 연주 (도돌이표 포함)', desc: '76~77쪽 전곡 · 32마디', measures: 32 },
  { id: 'part_a', label: '1부분 집중 연습 (76쪽)', desc: 'A부분 1~8마디 · 8마디', measures: 8 },
  { id: 'part_b', label: '2부분 집중 연습 (77쪽)', desc: 'B부분 9~18마디(1·2번 괄호) · 16마디', measures: 16 },
];

export interface RawNote {
  /** 마디 내 시작 박자 (0 ~ 3.5) */
  beat: number;
  /** 길이 (박 단위: 0.5=8분, 1=4분, 1.5=점4분, 2=2분, 3=점2분) */
  dur: number;
  /** 음이름 배열 (화음이면 2개 이상, 타악기는 ['SNARE'] 또는 ['BASS']) */
  pitches: string[];
  /** 가사 음절 (리코더 고음 기준) */
  lyric?: string;
}

export interface ScheduledNote {
  id: string;
  instrument: InstrumentId;
  /** 교과서 원본 마디 번호 (1~18) */
  scoreMeasure: number;
  /** 실제 연주 순서 마디 번호 (1~32) */
  playMeasure: number;
  /** 곡 시작(0박) 기준 절대 박자 */
  absBeat: number;
  dur: number;
  pitches: string[];
  solfege: string;
  lane: number;
  /** 실제 건반/음판/드럼 타격 가능 레인 목록 (화음이면 2개 레인) */
  hitLanes: number[];
  color: string;
  lyric?: string;
}

export interface MeasureMeta {
  playMeasure: number;
  scoreMeasure: number;
  page: 76 | 77;
  partLabel: string;
  lyricLine: string;
}

const NOTE_SEMITONE: Record<string, number> = {
  C4: 60, 'C#4': 61, D4: 62, 'D#4': 63, E4: 64, F4: 65, 'F#4': 66,
  G4: 67, 'G#4': 68, A4: 69, 'A#4': 70, B4: 71,
  C5: 72, 'C#5': 73, D5: 74, 'D#5': 75, E5: 76, F5: 77, 'F#5': 78, G5: 79,
};

export function pitchToFreq(pitch: string): number {
  const midi = NOTE_SEMITONE[pitch];
  if (!midi) return 440;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const SOLFEGE_MAP: Record<string, string> = {
  C4: '도', D4: '레', E4: '미', F4: '파', 'F#4': '파#', G4: '솔', A4: '라', B4: '시',
  C5: '도↑', D5: '레↑', E5: '미↑', F5: '파↑', G5: '솔↑',
  SNARE: '따', BASS: '둥',
};

const PITCH_COLOR_MAP: Record<string, string> = {
  C4: '#ef4444', D4: '#f97316', E4: '#eab308', F4: '#22c55e', 'F#4': '#10b981',
  G4: '#06b6d4', A4: '#3b82f6', B4: '#8b5cf6',
  C5: '#f43f5e', D5: '#fb923c', E5: '#facc15', F5: '#4ade80', G5: '#22d3ee',
  SNARE: '#a855f7', BASS: '#ec4899',
};

export function formatSolfege(pitches: string[]): string {
  if (pitches.length === 1) return SOLFEGE_MAP[pitches[0]] || pitches[0];
  return pitches.map((p) => SOLFEGE_MAP[p] || p).join('·');
}

function getNoteColor(pitches: string[]): string {
  const top = pitches[pitches.length - 1];
  return PITCH_COLOR_MAP[top] || '#38bdf8';
}

const ACCORDION_LANE: Record<string, number> = {
  C4: 0,
  D4: 1,
  E4: 2,
  F4: 3,
  'F#4': 3,
  G4: 4,
  A4: 5,
};

const XYLO_LANE: Record<string, number> = {
  E4: 0,
  F4: 1,
  'F#4': 1,
  G4: 2,
  A4: 3,
  B4: 4,
  C5: 5,
  D5: 6,
};

function mapNoteToLanes(instrument: InstrumentId, pitches: string[], snareToggle: number): number[] {
  if (instrument === 'bass_drum') return [0];
  if (instrument === 'snare_drum') return [snareToggle % 2];

  if (instrument === 'accordion') {
    const lanes = pitches.map((p) => ACCORDION_LANE[p] ?? 0);
    return Array.from(new Set(lanes)).sort((a, b) => a - b);
  }
  if (instrument === 'xylophone') {
    const lanes = pitches.map((p) => XYLO_LANE[p] ?? 2);
    return Array.from(new Set(lanes)).sort((a, b) => a - b);
  }
  // recorder_high & recorder_low (4개 음역 레인)
  const topMidi = NOTE_SEMITONE[pitches[pitches.length - 1]] ?? 67;
  if (topMidi <= 64) return [0]; // C4, D4, E4
  if (topMidi <= 67) return [1]; // F4, F#4, G4
  if (topMidi <= 71) return [2]; // A4, B4
  return [3]; // C5, D5, E5
}

// ============================================================================
// 교과서 76~77쪽 18개 원본 마디(M1 ~ M18) 전체 악보
// ============================================================================

const n = (beat: number, dur: number, pitches: string | string[], lyric?: string): RawNote => ({
  beat,
  dur,
  pitches: Array.isArray(pitches) ? pitches : [pitches],
  lyric,
});

const RECORDER_HIGH: Record<number, RawNote[]> = {
  // 76쪽 1단 (M1~M4)
  1: [n(0, 1.5, 'G4', '새'), n(1.5, 0.5, 'G4', '들'), n(2, 0.5, 'G4', '노'), n(2.5, 0.5, 'F4', '래'), n(3, 0.5, 'E4', '하'), n(3.5, 0.5, 'F4', '는')],
  2: [n(0, 3, 'G4', '길'), n(3, 0.5, 'B4', '푸'), n(3.5, 0.5, 'C5', '른')],
  3: [n(0, 1, 'A4', '나'), n(1, 0.5, 'B4', '뭇'), n(1.5, 0.5, 'C5', '-'), n(2, 1, 'G4', '잎'), n(3, 0.5, 'B4', '반'), n(3.5, 0.5, 'C5', '짝')],
  4: [n(0, 1, 'F4', '반'), n(1, 0.5, 'F4', '짝'), n(1.5, 0.5, 'E4', '이'), n(2, 1, 'D4', '는'), n(3, 0.5, 'E4', '학'), n(3.5, 0.5, 'F4', '교')],
  // 76쪽 2단 (M5~M8)
  5: [n(0, 2, 'G4', '길'), n(2, 1, 'C4', '친'), n(3, 0.5, 'D4', '구'), n(3.5, 0.5, 'E4', '와')],
  6: [n(0, 0.5, 'F4', '함'), n(0.5, 0.5, 'E4', '께'), n(1, 0.5, 'D4', '가'), n(1.5, 0.5, 'C4', '는'), n(2, 1, 'D4', '길'), n(3, 0.5, 'E4', '두'), n(3.5, 0.5, 'F4', '-')],
  7: [n(0, 1, 'G4', '손'), n(1, 1, 'C5', '을'), n(2, 0.5, 'C5', '마'), n(2.5, 0.5, 'A4', '주'), n(3, 0.5, 'G4', '잡'), n(3.5, 0.5, 'E4', '고')],
  8: [n(0, 1, 'E4', '걷'), n(1, 0.5, 'D4', '는'), n(1.5, 0.5, 'C4', '-'), n(2, 2, 'D4', '길')],
  // 77쪽 1단 (M9~M13)
  9: [n(0, 1.5, 'C5', '골'), n(1.5, 0.5, 'C5', '목'), n(2, 1, 'B4', '길'), n(3, 1, 'A4', '에')],
  10: [n(0, 1, 'A4', '정'), n(1, 1, 'G4', '다'), n(2, 1.5, 'G4', '운'), n(3.5, 0.5, 'G4', '모')],
  11: [n(0, 1, 'G4', '습'), n(1, 1, 'G4', '이'), n(2, 1, 'B4', '가'), n(3, 1, 'C5', '득')],
  12: [n(0, 3, 'A4', '한'), n(3, 1, 'A4', '꽃')],
  13: [n(0, 1, 'A4', '처'), n(1, 1, 'A4', '럼'), n(2, 0.5, 'E5', '환'), n(2.5, 1, 'D5', '하'), n(3.5, 0.5, 'C5', '고')],
  // 77쪽 2단 (M14~M18)
  14: [n(0, 1, 'E5', '빛'), n(1, 1, 'C5', '나'), n(2, 1, 'C5', '는'), n(3, 0.5, 'G4', '웃'), n(3.5, 0.5, 'G4', '-')],
  15: [n(0, 1.5, 'A4', '음'), n(1.5, 0.5, 'A4', '넘'), n(2, 1, 'B4', '치'), n(3, 1, 'C5', '는')],
  16: [n(0, 3, 'D5', '길')],
  17: [n(0, 2, 'A4', '가'), n(2, 2, 'B4', '는')],
  18: [n(0, 3, 'C5', '길')],
};

// 2번째 반복 시 M14는 "아 침 - 학 교" (2~3박 붙임줄)
const RECORDER_HIGH_M14_V2: RawNote[] = [
  n(0, 1, 'E5', '아'), n(1, 2, 'C5', '침-'), n(3, 0.5, 'G4', '학'), n(3.5, 0.5, 'G4', '교'),
];

const RECORDER_LOW: Record<number, RawNote[]> = {
  1: [n(0, 1.5, 'G4'), n(1.5, 0.5, 'G4'), n(2, 0.5, 'G4'), n(2.5, 0.5, 'F4'), n(3, 0.5, 'E4'), n(3.5, 0.5, 'F4')],
  2: [n(0, 3, 'G4'), n(3, 0.5, 'G4'), n(3.5, 0.5, 'G4')],
  3: [n(0, 1, 'F4'), n(1, 0.5, 'F4'), n(1.5, 0.5, 'F4'), n(2, 1, 'E4'), n(3, 0.5, 'E4'), n(3.5, 0.5, 'E4')],
  4: [n(0, 1, 'D4'), n(1, 0.5, 'D4'), n(1.5, 0.5, 'C4'), n(2, 1, 'D4')],
  5: [n(0, 1, 'G4'), n(1, 1, 'B4'), n(2, 2, 'C5')],
  6: [n(0, 1, 'A4'), n(1, 1, 'C5'), n(2, 1, 'B4'), n(3, 1, 'A4')],
  7: [n(0, 1, 'G4'), n(1, 1, 'D4'), n(2, 0.5, 'E4'), n(2.5, 0.5, 'F4'), n(3, 1, 'G4')],
  8: [n(0, 2, 'A4'), n(2, 2, 'G4')],
  9: [n(0, 1.5, 'E4'), n(1.5, 0.5, 'E4'), n(2, 1, 'G4'), n(3, 1, 'F4')],
  10: [n(0, 1, 'F4'), n(1, 1, 'E4'), n(2, 1.5, 'E4'), n(3.5, 0.5, 'E4')],
  11: [n(0, 1, 'E4'), n(1, 1, 'E4'), n(2, 1, 'G4'), n(3, 1, 'G4')],
  12: [n(0, 3, 'F4'), n(3, 1, 'F4')],
  13: [n(0, 1, 'F#4'), n(1, 1, 'F#4'), n(2, 0.5, 'F#4'), n(2.5, 1, 'G4'), n(3.5, 0.5, 'A4')],
  14: [n(0, 1, 'G4'), n(1, 1, 'E4'), n(2, 1, 'E4'), n(3, 1, 'G4')],
  15: [n(0, 1, 'C5'), n(1, 1, 'C5'), n(2, 1, 'B4'), n(3, 1, 'A4')],
  16: [n(0, 3, 'G4')],
  17: [n(0, 2, 'F#4'), n(2, 1, 'G4'), n(3, 1, 'F4')],
  18: [n(0, 3, 'E4')],
};

const ACCORDION: Record<number, RawNote[]> = {
  1: [n(0, 2, 'C4'), n(2, 2, 'D4')],
  2: [n(0, 2, 'E4'), n(2, 1, 'G4')],
  3: [n(0, 2, 'F4'), n(2, 2, 'E4')],
  4: [n(0, 2, 'F4'), n(2, 1, 'G4')],
  5: [n(0, 2, 'E4'), n(2, 2, 'A4')],
  6: [n(0, 2, 'D4'), n(2, 1, 'G4'), n(3, 1, 'F4')],
  7: [n(0, 2, 'E4'), n(2, 2, 'A4')],
  8: [n(0, 2, 'D4'), n(2, 2, 'G4')],
  9: [n(0, 2, 'C4'), n(2, 1, ['E4', 'G4']), n(3, 1, ['E4', 'G4'])],
  10: [n(0, 2, 'C4'), n(2, 1, ['E4', 'G4']), n(3, 1, ['E4', 'G4'])],
  11: [n(0, 2, 'C4'), n(2, 1, 'D4'), n(3, 1, 'E4')],
  12: [n(0, 2, 'F4'), n(2, 1, 'F4'), n(3, 1, 'E4')],
  13: [n(0, 2, 'D4'), n(2, 1, ['F#4', 'A4']), n(3, 1, ['F#4', 'A4'])],
  14: [n(0, 2, 'C4'), n(2, 1, ['E4', 'G4']), n(3, 1, ['E4', 'G4'])],
  15: [n(0, 2, 'D4'), n(2, 1, ['F#4', 'A4']), n(3, 1, ['F#4', 'A4'])],
  16: [n(0, 1, 'G4'), n(1, 1, 'F4'), n(2, 1, 'E4'), n(3, 1, 'D4')],
  17: [n(0, 2, 'D4'), n(2, 1, ['F4', 'G4']), n(3, 1, ['F4', 'G4'])],
  18: [n(0, 3, ['C4', 'E4'])],
};

const XYLOPHONE: Record<number, RawNote[]> = {
  1: [n(0, 1, 'E4'), n(1, 1, 'G4'), n(2, 1, 'F4'), n(3, 1, 'A4')],
  2: [n(0, 1, 'G4'), n(1, 1, 'C5'), n(2, 1, 'B4'), n(3, 1, 'C5')],
  3: [n(0, 1, ['A4', 'C5']), n(2, 1, ['G4', 'C5'])],
  4: [n(0, 1, ['A4', 'C5']), n(2, 1, ['B4', 'D5'])],
  5: [n(1, 1, ['B4', 'D5']), n(2, 1, ['A4', 'C5'])],
  6: [n(1, 1, ['A4', 'C5']), n(2, 1, ['G4', 'B4'])],
  7: [n(1, 1, ['B4', 'D5']), n(2, 1, ['A4', 'C5'])],
  8: [n(1, 1, ['A4', 'C5']), n(2, 1, ['G4', 'B4'])],
  9: [n(0, 0.5, 'E4'), n(0.5, 0.5, 'G4'), n(1, 0.5, 'E4'), n(1.5, 0.5, 'G4'), n(2, 1, 'E4')],
  10: [n(0, 0.5, 'E4'), n(0.5, 0.5, 'G4'), n(1, 0.5, 'E4'), n(1.5, 0.5, 'G4'), n(2, 1, 'E4')],
  11: [n(0, 0.5, 'E4'), n(0.5, 0.5, 'G4'), n(1, 0.5, 'E4'), n(1.5, 0.5, 'G4'), n(2, 1, 'E4')],
  12: [n(0, 0.5, 'F4'), n(0.5, 0.5, 'A4'), n(1, 0.5, 'F4'), n(1.5, 0.5, 'A4'), n(2, 1, 'F4')],
  13: [n(0, 0.5, 'F#4'), n(0.5, 0.5, 'A4'), n(1, 0.5, 'F#4'), n(1.5, 0.5, 'A4'), n(2, 1, 'F#4')],
  14: [n(0, 0.5, 'E4'), n(0.5, 0.5, 'G4'), n(1, 0.5, 'E4'), n(1.5, 0.5, 'G4'), n(2, 1, 'E4')],
  15: [n(0, 0.5, 'A4'), n(0.5, 0.5, 'C5'), n(1, 0.5, 'A4'), n(1.5, 0.5, 'C5'), n(2, 1, 'A4')],
  16: [n(0, 1, 'B4'), n(1, 1, 'A4'), n(2, 1, 'G4'), n(3, 1, 'F4')],
  17: [n(0, 1, 'A4'), n(1, 1, 'C5'), n(2, 1, 'B4'), n(3, 1, 'D5')],
  18: [n(0, 1, 'C5'), n(1, 1, 'G4'), n(2, 1, 'C5')],
};

const SNARE_DRUM: Record<number, RawNote[]> = {
  1: [n(1, 1, 'SNARE'), n(3, 1, 'SNARE')],
  2: [n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE')],
  3: [n(1, 1, 'SNARE'), n(3, 1, 'SNARE')],
  4: [n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE')],
  5: [n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  6: [n(1, 1, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  7: [n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  8: [n(1, 1, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  9: [n(0, 1, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 0.5, 'SNARE'), n(3.5, 0.5, 'SNARE')],
  10: [n(0, 1, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 0.5, 'SNARE'), n(3.5, 0.5, 'SNARE')],
  11: [n(0, 1, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 0.5, 'SNARE'), n(3.5, 0.5, 'SNARE')],
  12: [n(0, 1, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 0.5, 'SNARE'), n(2.5, 0.5, 'SNARE'), n(3, 1, 'SNARE')],
  13: [n(0, 0.5, 'SNARE'), n(0.5, 0.5, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  14: [n(0, 0.5, 'SNARE'), n(0.5, 0.5, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  15: [n(0, 0.5, 'SNARE'), n(0.5, 0.5, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 0.5, 'SNARE'), n(2.5, 0.5, 'SNARE'), n(3, 0.5, 'SNARE'), n(3.5, 0.5, 'SNARE')],
  16: [n(0, 0.5, 'SNARE'), n(0.5, 0.5, 'SNARE'), n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 0.5, 'SNARE'), n(2.5, 0.5, 'SNARE'), n(3, 0.5, 'SNARE'), n(3.5, 0.5, 'SNARE')],
  17: [n(1, 0.5, 'SNARE'), n(1.5, 0.5, 'SNARE'), n(2, 1, 'SNARE'), n(3, 1, 'SNARE')],
  18: [n(1, 1, 'SNARE'), n(2, 1, 'SNARE')],
};

const BASS_DRUM: Record<number, RawNote[]> = {
  1: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  2: [n(0, 2, 'BASS')],
  3: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  4: [n(0, 2, 'BASS')],
  5: [n(0, 2, 'BASS')],
  6: [n(0, 2, 'BASS')],
  7: [n(0, 2, 'BASS')],
  8: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  9: [n(0, 2, 'BASS')],
  10: [n(0, 2, 'BASS')],
  11: [n(0, 2, 'BASS')],
  12: [n(0, 2, 'BASS')],
  13: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  14: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  15: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  16: [n(0, 2, 'BASS'), n(2, 1, 'BASS'), n(3, 1, 'BASS')],
  17: [n(0, 2, 'BASS'), n(2, 2, 'BASS')],
  18: [n(0, 2, 'BASS'), n(2, 1, 'BASS')],
};

const LYRICS_V1: Record<number, string> = {
  1: '새들 노래하는',
  2: '길 ~ 푸른',
  3: '나뭇잎 반짝',
  4: '반짝이는 학교',
  5: '길 ~ 친구와',
  6: '함께 가는 길 두-',
  7: '손을 마주 잡고',
  8: '걷는 길 ~',
  9: '골목길에',
  10: '정다운 모',
  11: '습이 가득',
  12: '한 ~ 꽃',
  13: '처럼 환하고',
  14: '빛나는 웃-',
  15: '음 넘치는',
  16: '길 ~',
  17: '가는',
  18: '길 ~',
};

const LYRICS_V2: Record<number, string> = {
  9: '별과 같은',
  10: '이야기 서',
  11: '로가 나누',
  12: '는 ~ 발',
  13: '걸음 가벼운',
  14: '아침 ~ 학교',
  17: '가는',
  18: '길 ~',
};

const PART_BANK: Record<InstrumentId, Record<number, RawNote[]>> = {
  recorder_high: RECORDER_HIGH,
  recorder_low: RECORDER_LOW,
  accordion: ACCORDION,
  xylophone: XYLOPHONE,
  snare_drum: SNARE_DRUM,
  bass_drum: BASS_DRUM,
};

interface MeasurePlanItem {
  scoreMeasure: number;
  verse: 1 | 2;
  partLabel: string;
}

function buildMeasurePlan(section: SectionMode): MeasurePlanItem[] {
  const partA = (label: string): MeasurePlanItem[] =>
    [1, 2, 3, 4, 5, 6, 7, 8].map((m) => ({ scoreMeasure: m, verse: 1, partLabel: label }));

  const partB1: MeasurePlanItem[] = [9, 10, 11, 12, 13, 14, 15, 16].map((m) => ({
    scoreMeasure: m,
    verse: 1,
    partLabel: '77쪽 B (1번 괄호)',
  }));

  const partB2: MeasurePlanItem[] = [9, 10, 11, 12, 13, 14, 17, 18].map((m) => ({
    scoreMeasure: m,
    verse: 2,
    partLabel: '77쪽 B (2번 괄호)',
  }));

  if (section === 'part_a') return partA('76쪽 A');
  if (section === 'part_b') return [...partB1, ...partB2];
  return [...partA('76쪽 A (1회)'), ...partA('76쪽 A (도돌이)'), ...partB1, ...partB2];
}

export interface BuiltScore {
  section: SectionMode;
  totalMeasures: number;
  totalBeats: number;
  measures: MeasureMeta[];
  notesByInstrument: Record<InstrumentId, ScheduledNote[]>;
  allNotes: ScheduledNote[];
}

export function buildScore(section: SectionMode): BuiltScore {
  const plan = buildMeasurePlan(section);
  const measures: MeasureMeta[] = [];
  const notesByInstrument: Record<InstrumentId, ScheduledNote[]> = {
    recorder_high: [],
    recorder_low: [],
    accordion: [],
    xylophone: [],
    snare_drum: [],
    bass_drum: [],
  };
  const allNotes: ScheduledNote[] = [];

  const snareCounter = { count: 0 };

  plan.forEach((step, idx) => {
    const playMeasure = idx + 1;
    const baseBeat = idx * 4;
    const m = step.scoreMeasure;
    const lyricLine =
      step.verse === 2 && LYRICS_V2[m] ? LYRICS_V2[m] : LYRICS_V1[m] || '';

    measures.push({
      playMeasure,
      scoreMeasure: m,
      page: m <= 8 ? 76 : 77,
      partLabel: step.partLabel,
      lyricLine,
    });

    (Object.keys(PART_BANK) as InstrumentId[]).forEach((inst) => {
      let rawNotes = PART_BANK[inst][m] || [];
      if (inst === 'recorder_high' && m === 14 && step.verse === 2) {
        rawNotes = RECORDER_HIGH_M14_V2;
      }

      rawNotes.forEach((rn, ni) => {
        const hitLanes = mapNoteToLanes(inst, rn.pitches, snareCounter.count);
        const lane = hitLanes[0] ?? 0;
        if (inst === 'snare_drum') snareCounter.count++;

        const scheduled: ScheduledNote = {
          id: `${inst}_${playMeasure}_${ni}`,
          instrument: inst,
          scoreMeasure: m,
          playMeasure,
          absBeat: baseBeat + rn.beat,
          dur: rn.dur,
          pitches: rn.pitches,
          solfege: formatSolfege(rn.pitches),
          lane,
          hitLanes,
          color: getNoteColor(rn.pitches),
          lyric: rn.lyric,
        };
        notesByInstrument[inst].push(scheduled);
        allNotes.push(scheduled);
      });
    });
  });

  allNotes.sort((a, b) => a.absBeat - b.absBeat);

  return {
    section,
    totalMeasures: plan.length,
    totalBeats: plan.length * 4,
    measures,
    notesByInstrument,
    allNotes,
  };
}
