import { InstrumentId, SectionMode } from '../data/schoolRoadScore';

/**
 * 지학사 5학년 음악 교과서 76~77쪽 〈학교 가는 길〉 공식 전자저작물 음원
 * - 출처: 지학사 5학년 음악 4단원 5_4_7_학교가는길 (교육용·수업 활용)
 * - 원곡 싱크(NoteSync.js 실측):
 *   start = 5.30초 (1마디 1박 시작), 1박 = 0.5465초 (약 109.79 BPM)
 */
const MEDIA_BASE =
  'https://dcziozxkawa71.cloudfront.net/tsol/22tp/e/mus/5_ework/book_music5/musicnote/5_4_7_%ED%95%99%EA%B5%90%EA%B0%80%EB%8A%94%EA%B8%B8/media';

export const TEXTBOOK_FINGERING_CHART_URL =
  'https://s3.ap-northeast-2.amazonaws.com/tsol.jihak.co.kr/tsol/archive/content/QR/ele/mus/ele5_qr27/p27/%EB%A6%AC%EC%BD%94%EB%8D%94%EC%9A%B4%EC%A7%80%ED%91%9C.png';

export const TEXTBOOK_ORIG_START_SEC = 5.3;
export const TEXTBOOK_ORIG_SEC_PER_BEAT = 0.5465; // 0.6 + (-0.0535)
export const TEXTBOOK_ORIG_BPM = Math.round(60 / TEXTBOOK_ORIG_SEC_PER_BEAT); // 110 BPM

export type TextbookTrackMode = 'ensemble' | 'part_focus' | 'mr' | 'vocal_ensemble';

export const TRACK_MODE_OPTIONS: { id: TextbookTrackMode; label: string; desc: string }[] = [
  { id: 'ensemble', label: '교과서 기악합주', desc: '6개 악기 전체 합주 원곡' },
  { id: 'part_focus', label: '내 악기 강조 음원', desc: '선택한 악기 소리가 크게 들리는 연습 음원' },
  { id: 'mr', label: '교과서 반주 (MR)', desc: '선율 없이 반주에 맞춰 연주' },
  { id: 'vocal_ensemble', label: '노래 + 기악합주', desc: '학생 노래와 기악합주 함께 듣기' },
];

const PART_TRACK_FILE: Record<InstrumentId, string> = {
  recorder_high: '5_4_7_inst_03.mp3',
  recorder_low: '5_4_7_inst_04.mp3',
  accordion: '5_4_7_inst_05.mp3',
  xylophone: '5_4_7_inst_06.mp3',
  snare_drum: '5_4_7_inst_07.mp3',
  bass_drum: '5_4_7_inst_08.mp3',
};

export function getTextbookAudioUrl(
  mode: TextbookTrackMode,
  instrument: InstrumentId
): string {
  if (mode === 'mr') return `${MEDIA_BASE}/5_4_7_mr.mp3`;
  if (mode === 'vocal_ensemble') return `${MEDIA_BASE}/5_4_7_inst_01.mp3`;
  if (mode === 'part_focus') return `${MEDIA_BASE}/${PART_TRACK_FILE[instrument]}`;
  return `${MEDIA_BASE}/5_4_7_inst_02.mp3`;
}

/**
 * 구간별 MP3 기준 시작 시각(곡 0박 = 해당 구간의 첫 번째 마디 1박)
 * - full / part_a: 1마디 1박 = 5.30초 (전주 0~5.30초 재생)
 * - part_b: 9마디 1박 = 5.30 + 64 * 0.5465 = 40.276초 (4박 전 38.09초부터 시작)
 */
export function getSectionBeatZeroSec(section: SectionMode): number {
  if (section === 'part_b') {
    return TEXTBOOK_ORIG_START_SEC + 64 * TEXTBOOK_ORIG_SEC_PER_BEAT;
  }
  return TEXTBOOK_ORIG_START_SEC;
}

export function getSectionLeadInStartSec(section: SectionMode): number {
  if (section === 'part_b') {
    return Math.max(0, getSectionBeatZeroSec('part_b') - 4 * TEXTBOOK_ORIG_SEC_PER_BEAT);
  }
  return 0;
}

/**
 * 싱글톤 교과서 MP3 플레이어
 * - 버튼 클릭 제스처에서 바로 play()를 시작해 모바일/크롬 자동재생 차단을 원천 방지
 * - preservesPitch=true로 음정 변화 없이 속도(BPM) 조절 지원
 */
class TextbookAudioPlayer {
  private audio: HTMLAudioElement;
  private currentUrl = '';

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.setPreservesPitch(true);
  }

  private setPreservesPitch(val: boolean) {
    const a = this.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in a) a.preservesPitch = val;
    if ('mozPreservesPitch' in a) a.mozPreservesPitch = val;
    if ('webkitPreservesPitch' in a) a.webkitPreservesPitch = val;
  }

  public getElement(): HTMLAudioElement {
    return this.audio;
  }

  public setVolume(vol: number) {
    this.audio.volume = Math.max(0, Math.min(1, vol));
  }

  public setBpm(bpm: number) {
    const rate = Math.max(0.6, Math.min(1.3, bpm / (60 / TEXTBOOK_ORIG_SEC_PER_BEAT)));
    this.audio.playbackRate = rate;
    this.setPreservesPitch(true);
  }

  public load(url: string) {
    if (this.currentUrl !== url) {
      this.currentUrl = url;
      this.audio.src = url;
      this.audio.load();
    }
  }

  /**
   * 사용자 클릭 이벤트 안에서 동기 호출해 오디오 권한을 확보하고 재생 시작
   */
  public async startFrom(
    url: string,
    startSec: number,
    bpm: number,
    volume = 0.9
  ): Promise<boolean> {
    this.load(url);
    this.setBpm(bpm);
    this.setVolume(volume);
    try {
      this.audio.currentTime = Math.max(0, startSec);
    } catch {
      // 메타데이터 로드 전이면 loadedmetadata 후 seek
      const target = Math.max(0, startSec);
      const onMeta = () => {
        try {
          this.audio.currentTime = target;
        } catch {
          // ignore
        }
        this.audio.removeEventListener('loadedmetadata', onMeta);
      };
      this.audio.addEventListener('loadedmetadata', onMeta);
    }

    try {
      await this.audio.play();
      return true;
    } catch {
      return false;
    }
  }

  public pause() {
    this.audio.pause();
  }

  public stop() {
    this.audio.pause();
    try {
      this.audio.currentTime = 0;
    } catch {
      // ignore
    }
  }

  public isPlaying(): boolean {
    return !this.audio.paused && !this.audio.ended;
  }
}

export const textbookAudio = new TextbookAudioPlayer();
