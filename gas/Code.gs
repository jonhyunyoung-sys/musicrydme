/**
 * 지학사 5학년 음악 76~77쪽 〈학교 가는 길〉 기악합주 리듬게임
 * Google Apps Script 백엔드 (일제 시작 신호 동기화 + 접속 현황 + 연주 데이터 분석)
 *
 * [설치 방법]
 * 1. Google Apps Script 편집기에서 이 코드를 Code.gs에 붙여넣기 합니다.
 * 2. 상단 [배포] -> [배포 관리] -> 기존 배포(AKfycbz2z-m98PzaZ07ZX94XAg5Du0WEE4AugJEphkUCsgyim_fzymlF_nDLTG-GBlhq_P7UrQ)의 연필 아이콘 클릭
 * 3. 버전을 [새 버전]으로 선택하고 [배포] 클릭 (실행 주체: 나 / 액세스 권한: 모든 사용자)
 * 4. 스프레드시트에 연결되지 않은 독립형 스크립트라도 첫 기록 시 자동으로 '학교가는길_기악합주_데이터' 시트를 생성합니다.
 */

var CACHE_TTL_SEC = 21600; // 6시간
var PRESENCE_TIMEOUT_MS = 35000; // 35초 이내 활동 학생을 접속 중으로 간주

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'ping');

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        serverNow: Date.now(),
        service: 'musicrydme-school-road',
        version: '1.0.0'
      });
    }

    if (action === 'state') {
      var room = sanitizeRoom_(params.room);
      return jsonOut(handleGetState_(room));
    }

    if (action === 'analytics') {
      var analyticsRoom = params.room ? sanitizeRoom_(params.room) : 'ALL';
      var sessionId = params.sessionId ? String(params.sessionId) : '';
      var limit = Number(params.limit || 200);
      return jsonOut(handleGetAnalytics_(analyticsRoom, sessionId, limit));
    }

    // GET 폴백(네트워크 환경에 따라 POST 대신 GET으로 보낼 경우 지원)
    if (action === 'join' || action === 'start' || action === 'stop') {
      return jsonOut(dispatchMutation_(action, params));
    }

    return jsonOut({ ok: false, error: 'Unknown action: ' + action, serverNow: Date.now() });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err), serverNow: Date.now() });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = String(payload.action || '');
    return jsonOut(dispatchMutation_(action, payload));
  } catch (err) {
    return jsonOut({ ok: false, error: String(err), serverNow: Date.now() });
  }
}

function dispatchMutation_(action, payload) {
  var room = sanitizeRoom_(payload.room);
  if (action === 'join') {
    return handleJoin_(room, payload);
  }
  if (action === 'leave') {
    return handleLeave_(room, payload);
  }
  if (action === 'start') {
    return handleStart_(room, payload);
  }
  if (action === 'stop') {
    return handleStop_(room);
  }
  if (action === 'submitResult') {
    return handleSubmitResult_(room, payload);
  }
  return { ok: false, error: 'Unsupported action: ' + action, serverNow: Date.now() };
}

function sanitizeRoom_(room) {
  var r = String(room || '5-1').trim().toUpperCase();
  r = r.replace(/[^A-Z0-9가-힣_-]/g, '');
  return r || '5-1';
}

function stateKey_(room) {
  return 'MR_STATE_' + room;
}

function rosterKey_(room) {
  return 'MR_ROSTER_' + room;
}

function readJsonCache_(key, fallback) {
  var cache = CacheService.getScriptCache();
  var raw = cache.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function writeJsonCache_(key, obj) {
  var cache = CacheService.getScriptCache();
  cache.put(key, JSON.stringify(obj), CACHE_TTL_SEC);
}

function defaultState_(room) {
  return {
    room: room,
    status: 'lobby',
    sessionId: '',
    startAtServerMs: 0,
    bpm: 92,
    section: 'full',
    guideMode: 'backing',
    updatedAt: Date.now()
  };
}

function pruneRoster_(rosterObj, now) {
  var pruned = {};
  var list = [];
  var keys = Object.keys(rosterObj || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var item = rosterObj[k];
    if (item && (now - Number(item.lastSeen || 0)) <= PRESENCE_TIMEOUT_MS) {
      pruned[k] = item;
      list.push(item);
    }
  }
  list.sort(function(a, b) {
    return String(a.studentName || '').localeCompare(String(b.studentName || ''), 'ko');
  });
  return { map: pruned, list: list };
}

function handleGetState_(room) {
  var now = Date.now();
  var state = readJsonCache_(stateKey_(room), defaultState_(room));
  var rosterRaw = readJsonCache_(rosterKey_(room), {});
  var pruned = pruneRoster_(rosterRaw, now);
  return {
    ok: true,
    serverNow: now,
    room: room,
    state: state,
    roster: pruned.list
  };
}

function handleJoin_(room, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var now = Date.now();
    var clientId = String(payload.clientId || ('c_' + now));
    var studentName = String(payload.studentName || '익명').slice(0, 30);
    var instrument = String(payload.instrument || 'recorder_high');
    var readyState = String(payload.readyState || 'ready');

    var rosterRaw = readJsonCache_(rosterKey_(room), {});
    var pruned = pruneRoster_(rosterRaw, now).map;
    pruned[clientId] = {
      clientId: clientId,
      studentName: studentName,
      instrument: instrument,
      readyState: readyState,
      lastSeen: now
    };
    writeJsonCache_(rosterKey_(room), pruned);

    var state = readJsonCache_(stateKey_(room), defaultState_(room));
    var list = pruneRoster_(pruned, now).list;
    return {
      ok: true,
      serverNow: now,
      room: room,
      state: state,
      roster: list
    };
  } finally {
    lock.releaseLock();
  }
}

function handleLeave_(room, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var now = Date.now();
    var clientId = String(payload.clientId || '');
    var rosterRaw = readJsonCache_(rosterKey_(room), {});
    if (clientId && rosterRaw[clientId]) {
      delete rosterRaw[clientId];
      writeJsonCache_(rosterKey_(room), rosterRaw);
    }
    return { ok: true, serverNow: now };
  } finally {
    lock.releaseLock();
  }
}

function handleStart_(room, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var now = Date.now();
    var leadTimeMs = Math.max(2500, Math.min(10000, Number(payload.leadTimeMs || 4500)));
    var bpm = Math.max(60, Math.min(140, Number(payload.bpm || 92)));
    var section = String(payload.section || 'full');
    var guideMode = String(payload.guideMode || 'backing');
    var sessionId = 'S_' + room + '_' + now;

    var state = {
      room: room,
      status: 'playing',
      sessionId: sessionId,
      startAtServerMs: now + leadTimeMs,
      bpm: bpm,
      section: section,
      guideMode: guideMode,
      updatedAt: now
    };
    writeJsonCache_(stateKey_(room), state);

    try {
      var ss = getOrCreateSpreadsheet_();
      var sh = getOrCreateSheet_(ss, 'Sessions', [
        'Timestamp', 'SessionId', 'Room', 'BPM', 'Section', 'GuideMode', 'StartAtServerMs'
      ]);
      sh.appendRow([new Date(now), sessionId, room, bpm, section, guideMode, state.startAtServerMs]);
    } catch (sheetErr) {
      // 시트 권한이 일시적으로 실패해도 실시간 합주 신호 전송은 정상 동작하도록 보호
    }

    return {
      ok: true,
      serverNow: now,
      room: room,
      state: state
    };
  } finally {
    lock.releaseLock();
  }
}

function handleStop_(room) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var now = Date.now();
    var prev = readJsonCache_(stateKey_(room), defaultState_(room));
    var state = {
      room: room,
      status: 'lobby',
      sessionId: prev.sessionId || '',
      startAtServerMs: 0,
      bpm: prev.bpm || 92,
      section: prev.section || 'full',
      guideMode: prev.guideMode || 'backing',
      updatedAt: now
    };
    writeJsonCache_(stateKey_(room), state);
    return { ok: true, serverNow: now, room: room, state: state };
  } finally {
    lock.releaseLock();
  }
}

function handleSubmitResult_(room, payload) {
  var now = Date.now();
  var ss = getOrCreateSpreadsheet_();
  var sh = getOrCreateSheet_(ss, 'Results', [
    'Timestamp',
    'SessionId',
    'Room',
    'StudentName',
    'Instrument',
    'BPM',
    'Section',
    'Score',
    'Accuracy',
    'Perfect',
    'Good',
    'Miss',
    'MaxCombo',
    'AvgOffsetMs',
    'WeakMeasuresJson'
  ]);

  var weakJson = typeof payload.weakMeasures === 'string'
    ? payload.weakMeasures
    : JSON.stringify(payload.weakMeasures || {});

  sh.appendRow([
    new Date(now),
    String(payload.sessionId || 'SOLO'),
    room,
    String(payload.studentName || '익명').slice(0, 30),
    String(payload.instrument || 'recorder_high'),
    Number(payload.bpm || 92),
    String(payload.section || 'full'),
    Number(payload.score || 0),
    Number(payload.accuracy || 0),
    Number(payload.perfect || 0),
    Number(payload.good || 0),
    Number(payload.miss || 0),
    Number(payload.maxCombo || 0),
    Number(payload.avgOffsetMs || 0),
    weakJson
  ]);

  return {
    ok: true,
    serverNow: now,
    spreadsheetUrl: ss.getUrl()
  };
}

function handleGetAnalytics_(room, sessionId, limit) {
  var now = Date.now();
  var ss = getOrCreateSpreadsheet_();
  var resSheet = getOrCreateSheet_(ss, 'Results', [
    'Timestamp', 'SessionId', 'Room', 'StudentName', 'Instrument', 'BPM', 'Section',
    'Score', 'Accuracy', 'Perfect', 'Good', 'Miss', 'MaxCombo', 'AvgOffsetMs', 'WeakMeasuresJson'
  ]);
  var sesSheet = getOrCreateSheet_(ss, 'Sessions', [
    'Timestamp', 'SessionId', 'Room', 'BPM', 'Section', 'GuideMode', 'StartAtServerMs'
  ]);

  var rows = resSheet.getDataRange().getValues();
  var results = [];
  for (var i = rows.length - 1; i >= 1 && results.length < limit; i--) {
    var r = rows[i];
    var rowRoom = String(r[2] || '');
    var rowSession = String(r[1] || '');
    if (room !== 'ALL' && rowRoom !== room) continue;
    if (sessionId && rowSession !== sessionId) continue;

    var weakObj = {};
    try {
      weakObj = JSON.parse(String(r[14] || '{}'));
    } catch (e) {}

    results.push({
      timestamp: r[0] ? new Date(r[0]).toISOString() : '',
      sessionId: rowSession,
      room: rowRoom,
      studentName: String(r[3] || ''),
      instrument: String(r[4] || ''),
      bpm: Number(r[5] || 0),
      section: String(r[6] || ''),
      score: Number(r[7] || 0),
      accuracy: Number(r[8] || 0),
      perfect: Number(r[9] || 0),
      good: Number(r[10] || 0),
      miss: Number(r[11] || 0),
      maxCombo: Number(r[12] || 0),
      avgOffsetMs: Number(r[13] || 0),
      weakMeasures: weakObj
    });
  }

  var byInstrument = {};
  var measureAgg = {};
  var accSum = 0;
  var scoreSum = 0;

  for (var j = 0; j < results.length; j++) {
    var item = results[j];
    accSum += item.accuracy;
    scoreSum += item.score;

    if (!byInstrument[item.instrument]) {
      byInstrument[item.instrument] = {
        count: 0,
        accSum: 0,
        scoreSum: 0,
        offsetSum: 0
      };
    }
    var bucket = byInstrument[item.instrument];
    bucket.count++;
    bucket.accSum += item.accuracy;
    bucket.scoreSum += item.score;
    bucket.offsetSum += item.avgOffsetMs;

    var wm = item.weakMeasures || {};
    var mKeys = Object.keys(wm);
    for (var k = 0; k < mKeys.length; k++) {
      var mk = mKeys[k];
      var mStat = wm[mk];
      if (!measureAgg[mk]) measureAgg[mk] = { hits: 0, misses: 0 };
      measureAgg[mk].hits += Number(mStat.hits || 0);
      measureAgg[mk].misses += Number(mStat.misses || 0);
    }
  }

  var instSummary = {};
  var instKeys = Object.keys(byInstrument);
  for (var x = 0; x < instKeys.length; x++) {
    var ik = instKeys[x];
    var b = byInstrument[ik];
    instSummary[ik] = {
      count: b.count,
      avgAccuracy: Math.round((b.accSum / b.count) * 10) / 10,
      avgScore: Math.round(b.scoreSum / b.count),
      avgOffsetMs: Math.round(b.offsetSum / b.count)
    };
  }

  var weakMeasuresSummary = {};
  var mkList = Object.keys(measureAgg);
  for (var y = 0; y < mkList.length; y++) {
    var mNum = mkList[y];
    var totalM = measureAgg[mNum].hits + measureAgg[mNum].misses;
    weakMeasuresSummary[mNum] = {
      hits: measureAgg[mNum].hits,
      misses: measureAgg[mNum].misses,
      missRate: totalM > 0 ? Math.round((measureAgg[mNum].misses / totalM) * 1000) / 10 : 0
    };
  }

  var sesRows = sesSheet.getDataRange().getValues();
  var sessions = [];
  for (var s = sesRows.length - 1; s >= 1 && sessions.length < 25; s--) {
    var sr = sesRows[s];
    if (room !== 'ALL' && String(sr[2] || '') !== room) continue;
    sessions.push({
      timestamp: sr[0] ? new Date(sr[0]).toISOString() : '',
      sessionId: String(sr[1] || ''),
      room: String(sr[2] || ''),
      bpm: Number(sr[3] || 92),
      section: String(sr[4] || 'full')
    });
  }

  return {
    ok: true,
    serverNow: now,
    room: room,
    spreadsheetUrl: ss.getUrl(),
    totalSubmissions: results.length,
    avgAccuracy: results.length ? Math.round((accSum / results.length) * 10) / 10 : 0,
    avgScore: results.length ? Math.round(scoreSum / results.length) : 0,
    byInstrument: instSummary,
    weakMeasures: weakMeasuresSummary,
    recentResults: results.slice(0, 80),
    sessions: sessions
  };
}

function getOrCreateSpreadsheet_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (e) {}
  }

  var created = SpreadsheetApp.create('학교가는길_기악합주_데이터');
  props.setProperty('SPREADSHEET_ID', created.getId());
  return created;
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
