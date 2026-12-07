import { InstrumentId, SectionMode } from '../data/schoolRoadScore';

export const DEFAULT_GAS_DEPLOYMENT_ID =
  'AKfycbz2z-m98PzaZ07ZX94XAg5Du0WEE4AugJEphkUCsgyim_fzymlF_nDLTG-GBlhq_P7UrQ';

const STORAGE_KEY_DEPLOY_ID = 'musicrydme_gas_deploy_id';
const STORAGE_KEY_CLIENT_ID = 'musicrydme_client_id';

export function getDeploymentId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_DEPLOY_ID);
    if (saved && saved.trim().length > 10) return saved.trim();
  } catch {
    // ignore
  }
  return DEFAULT_GAS_DEPLOYMENT_ID;
}

export function setDeploymentId(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY_DEPLOY_ID, id.trim() || DEFAULT_GAS_DEPLOYMENT_ID);
  } catch {
    // ignore
  }
}

export function getGasUrl(): string {
  return `https://script.google.com/macros/s/${getDeploymentId()}/exec`;
}

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY_CLIENT_ID);
    if (existing) return existing;
    const created = `stu_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    localStorage.setItem(STORAGE_KEY_CLIENT_ID, created);
    return created;
  } catch {
    return `stu_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export interface RoomState {
  room: string;
  status: 'lobby' | 'playing';
  sessionId: string;
  startAtServerMs: number;
  bpm: number;
  section: SectionMode;
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  updatedAt: number;
}

export interface RosterStudent {
  clientId: string;
  studentName: string;
  instrument: InstrumentId;
  readyState: string;
  lastSeen: number;
}

export interface StateResponse {
  ok: boolean;
  serverNow: number;
  room: string;
  state: RoomState;
  roster: RosterStudent[];
  error?: string;
}

export interface WeakMeasureStat {
  hits: number;
  misses: number;
  missRate?: number;
}

export interface PerformanceResultPayload {
  sessionId: string;
  room: string;
  studentName: string;
  instrument: InstrumentId;
  bpm: number;
  section: SectionMode;
  score: number;
  accuracy: number;
  perfect: number;
  good: number;
  miss: number;
  maxCombo: number;
  avgOffsetMs: number;
  weakMeasures: Record<number, WeakMeasureStat>;
}

export interface AnalyticsResponse {
  ok: boolean;
  serverNow: number;
  room: string;
  spreadsheetUrl?: string;
  totalSubmissions: number;
  avgAccuracy: number;
  avgScore: number;
  byInstrument: Record<
    string,
    { count: number; avgAccuracy: number; avgScore: number; avgOffsetMs: number }
  >;
  weakMeasures: Record<string, { hits: number; misses: number; missRate: number }>;
  recentResults: Array<{
    timestamp: string;
    sessionId: string;
    room: string;
    studentName: string;
    instrument: InstrumentId;
    bpm: number;
    section: SectionMode;
    score: number;
    accuracy: number;
    perfect: number;
    good: number;
    miss: number;
    maxCombo: number;
    avgOffsetMs: number;
    weakMeasures: Record<string, WeakMeasureStat>;
  }>;
  sessions: Array<{
    timestamp: string;
    sessionId: string;
    room: string;
    bpm: number;
    section: SectionMode;
  }>;
  error?: string;
}

export type GasConnectionStatus = 'connected' | 'not_deployed' | 'error' | 'checking';

/**
 * NTP 스타일 시계 오차 보정 (serverNow - clientMidpoint)
 * 교실 내 모든 태블릿이 서버 시각 기준으로 밀리초 단위 동시 시작할 수 있게 해줍니다.
 */
class ClockSync {
  private samples: number[] = [];
  public offsetMs = 0;

  public record(tReq: number, tRes: number, serverNow?: number) {
    if (!serverNow || Number.isNaN(serverNow)) return;
    const midpoint = (tReq + tRes) / 2;
    const sample = serverNow - midpoint;
    this.samples.push(sample);
    if (this.samples.length > 7) this.samples.shift();
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.offsetMs = sorted[Math.floor(sorted.length / 2)];
  }

  public toLocalTime(serverMs: number): number {
    return serverMs - this.offsetMs;
  }

  public nowServerEstimate(): number {
    return Date.now() + this.offsetMs;
  }
}

export const clockSync = new ClockSync();

async function parseGasResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (text.trim().startsWith('<')) {
    if (text.includes('doGet') || text.includes('doPost') || text.includes('스크립트 함수')) {
      throw new Error('GAS_NOT_DEPLOYED');
    }
    throw new Error('GAS_HTML_RESPONSE');
  }
  return JSON.parse(text) as T;
}

export async function gasGet<T extends { serverNow?: number }>(
  params: Record<string, string | number>
): Promise<T> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => qs.set(k, String(v)));
  qs.set('_t', String(Date.now()));
  const url = `${getGasUrl()}?${qs.toString()}`;
  const tReq = Date.now();
  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  const data = await parseGasResponse<T>(res);
  const tRes = Date.now();
  clockSync.record(tReq, tRes, data.serverNow);
  return data;
}

export async function gasPost<T extends { serverNow?: number }>(
  payload: Record<string, unknown>
): Promise<T> {
  const tReq = Date.now();
  // text/plain을 사용하면 CORS preflight(OPTIONS) 없이 Google Apps Script doPost로 바로 전송됩니다.
  const res = await fetch(getGasUrl(), {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const data = await parseGasResponse<T>(res);
  const tRes = Date.now();
  clockSync.record(tReq, tRes, data.serverNow);
  return data;
}

export async function pingGas(): Promise<{ status: GasConnectionStatus; message: string }> {
  try {
    const res = await gasGet<{ ok: boolean; serverNow?: number; version?: string }>({
      action: 'ping',
    });
    if (res.ok) {
      return { status: 'connected', message: `Apps Script 연결됨 (v${res.version || '1.0'})` };
    }
    return { status: 'error', message: '서버 응답 오류' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'GAS_NOT_DEPLOYED') {
      return {
        status: 'not_deployed',
        message: 'Apps Script에 Code.gs를 붙여넣고 새 버전으로 배포해 주세요.',
      };
    }
    return { status: 'error', message: `연결 확인 실패 (${msg})` };
  }
}

export function fetchRoomState(room: string) {
  return gasGet<StateResponse>({ action: 'state', room });
}

export function joinRoom(
  room: string,
  studentName: string,
  instrument: InstrumentId,
  readyState = 'ready'
) {
  return gasPost<StateResponse>({
    action: 'join',
    room,
    clientId: getOrCreateClientId(),
    studentName,
    instrument,
    readyState,
  });
}

export function startEnsemble(params: {
  room: string;
  bpm: number;
  section: SectionMode;
  guideMode: 'backing' | 'full_guide' | 'silent_self';
  leadTimeMs?: number;
}) {
  return gasPost<{ ok: boolean; serverNow: number; state: RoomState }>({
    action: 'start',
    leadTimeMs: 4500,
    ...params,
  });
}

export function stopEnsemble(room: string) {
  return gasPost<{ ok: boolean; serverNow: number; state: RoomState }>({
    action: 'stop',
    room,
  });
}

export function submitPerformanceResult(payload: PerformanceResultPayload) {
  return gasPost<{ ok: boolean; serverNow: number; spreadsheetUrl?: string }>({
    action: 'submitResult',
    ...payload,
  });
}

export function fetchAnalytics(room: string, sessionId = '') {
  return gasGet<AnalyticsResponse>({
    action: 'analytics',
    room,
    sessionId,
    limit: 200,
  });
}
