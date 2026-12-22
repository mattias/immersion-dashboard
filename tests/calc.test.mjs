process.env.TZ = 'Europe/Stockholm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { avrunda, norm, dagMedByte, kombinera, ankiDagar, gsmResultat, mokuroResultat, mokuroTitel, mpvResultat, webbResultat, lyssnaResultat, rubiResultat, piyoMinuter, piyoResultat, rubiTecken, csvRader, nyttResultat, rent, ttuResultat, hoshiResultat } from '../js/calc.js';

const ms = s => new Date(s).getTime();

test('rounds like Python', () => {
  // Python: round(31.95, 1) == 31.9 because 31.95 is stored as 31.9499..., and round(2.25, 1) == 2.2 (tie to even).
  assert.deepEqual([31.95, 2.25, 2.35, 0.05, 48.55, -2.25, 1.15, 7].map(x => avrunda(x, 1)), [31.9, 2.2, 2.4, 0.1, 48.5, -2.2, 1.1, 7]);
});

test('normalises titles across width and spaces', () => {
  assert.equal(norm('ＮＨＫに　ようこそ !'), norm('NHKにようこそ!'));
});

test('Anki day changes at the rollover hour', () => {
  assert.equal(dagMedByte(ms('2026-11-03T03:59:00+01:00'), 4), '2026-11-02');
  assert.equal(dagMedByte(ms('2026-11-03T04:00:00+01:00'), 4), '2026-11-03');
  assert.equal(dagMedByte(ms('2026-11-01T00:30:00+01:00'), 4), '2026-10-31');
});

test('the same book in two readers counts once, the larger entry wins', () => {
  const a = nyttResultat(), b = nyttResultat();
  ttuResultat(a, [{ dateKey: '2026-11-01', title: '本 好き', charactersRead: 1000, readingTime: 600 }], 'ttu');
  ttuResultat(b, [{ dateKey: '2026-11-01', title: '本好き', charactersRead: 1500, readingTime: 700 }], 'yatsu');
  const d = kombinera([rent(a), rent(b)]);
  assert.equal(d['2026-11-01'].akt.length, 1);
  assert.deepEqual(d['2026-11-01'].akt[0], { k: 'bok', t: '本好き', c: 1500, m: 11.7, s: 'yatsu' });
});

test('tiny entries are dropped', () => {
  const r = nyttResultat();
  r.lagg('2026-11-01', 'bok', 'x', 0, 0.4, 'ttu');
  assert.deepEqual(kombinera([rent(r)]), {});
});

test('Anki reviews per day', () => {
  const lekar = new Map([[1, '日本語::Mining'], [2, 'Filtered']]);
  const rader = [
    [ms('2026-11-02T10:00:00+01:00'), 10, 3, 6000, 0, 1, 0],
    [ms('2026-11-02T11:00:00+01:00'), 10, 1, 6000, 1, 1, 0],
    [ms('2026-11-02T12:00:00+01:00'), 11, 3, 6000, 1, 2, 1],
    [ms('2026-11-02T12:00:01+01:00'), 11, 0, 0, 1, 2, 1], // rescheduled, not a review
    [ms('2026-11-02T12:00:02+01:00'), 12, 3, 6000, 4, 1, 0], // manual
    [ms('2026-11-02T13:00:00+01:00'), 99, 3, 3000, 1, null, null]
  ];
  assert.deepEqual(ankiDagar(rader, lekar, 4), { '2026-11-02': { r: 4, m: 0.4, n: 1, ok: 2, t: 3, d: { Mining: 3, 'Deleted cards': 1 } } });
});

test('GSM: rollup up to the last rolled-up day, lines after it, speed cap and pauses', () => {
  const namn = new Map([[1, 'ゲーム'], [2, 'Discord']]);
  const rollup = [['2026-11-01', 1, 96000, 300], ['2026-11-01', 2, 500, 600]];
  const t0 = ms('2026-11-02T20:00:00+01:00') / 1000;
  const lines = [[1, t0, 10], [1, t0 + 60, 20], [1, t0 + 1000, 30], [2, t0, 99]];
  const r = gsmResultat(namn, rollup, lines, { bort: ['Discord'], maxFart: 20000, paus: 180 });
  assert.deepEqual(r.akt, [['2026-11-01', 'spel', 'ゲーム', 1666, 5, 'GSM'], ['2026-11-02', 'spel', 'ゲーム', 60, 4, 'GSM']]);
});

test('Hoshi sessions are summed per day', () => {
  const r = nyttResultat();
  hoshiResultat(r, { metadata: { value: { title: 'カラフル' } }, sessions: {
    a: { value: { startedAt: ms('2026-11-02T08:00:00+01:00'), readingTime: 600, charactersRead: 1000 } },
    b: { value: { startedAt: ms('2026-11-02T21:00:00+01:00'), readingTime: 300, charactersRead: 400 } },
    c: { value: { startedAt: ms('2026-11-02T22:00:00+01:00'), readingTime: 0, charactersRead: 50 } } } });
  assert.deepEqual(r.akt, [['2026-11-02', 'bok', 'カラフル', 1400, 15, 'Hoshi']]);
});

test('Mokuro titles lose release tags', () => {
  assert.equal(mokuroTitel('[Group] よつばと! 第01巻 (2003)'), 'よつばと! 第01巻');
  assert.equal(mokuroTitel('[x]'), '[x]');
});

test('Mokuro: paging back is not new text, the rest goes on the last day', () => {
  const t = ms('2026-11-02T20:00:00+01:00');
  const vol = {
    a: { volume_title: 'マンガ 1', chars: 900, timeReadInMinutes: 30, recentPageTurns: [[t, 1, 0], [t + 60e3, 2, 300], [t + 120e3, 1, 0], [t + 180e3, 2, 300], [t + 240e3, 3, 500]] },
    b: { volume_title: 'gone', deletedOn: 1 }
  };
  const r = mokuroResultat(vol, { paus: 180, maxFart: 20000 });
  assert.deepEqual(r.akt, [['2026-11-02', 'manga', 'マンガ 1', 900, 30, 'Mokuro']]);
});

test('immersion-mpv lines are increments, summed per file', () => {
  const rader = [
    { date: '2026-11-02', file: '[Sub] Show - 03 (1080p).mkv', title: 'Show - 03', seconds: 50, chars: 100, episode: 3 },
    { date: '2026-11-02', file: '[Sub] Show - 03 (1080p).mkv', title: 'Show', anilist_id: 1, seconds: 40, chars: 50, episode: 3 },
    { date: '2026-11-02', file: 'clip.mp4', title: 'clip.mp4', seconds: 30, chars: 0 }
  ].map(x => JSON.stringify(x)).join('\n');
  const d = kombinera([mpvResultat(rader)]);
  assert.deepEqual(d['2026-11-02'].akt, [{ k: 'titta', t: 'Show', c: 150, m: 1.5, s: 'mpv', e: [3] }, { k: 'titta', t: 'clip', c: 0, m: 0.5, s: 'mpv' }]);
});

test('Immersion Web entries are summed per site and series', () => {
  const fil = JSON.stringify({ app: 'immersion-web', version: 1, entries: [
    { date: '2026-11-03', site: 'netflix', id: '1', series: 'Frieren', title: 'A', episode: 3, seconds: 1440, active: 1440, chars: 300 },
    { date: '2026-11-03', site: 'netflix', id: '2', series: 'Frieren', title: 'B', episode: 4, seconds: 1380, active: 600, chars: 250 },
    { date: '2026-11-03', site: 'netflix', id: '3', series: 'Frieren', title: 'C', episode: 5, seconds: 30, active: 30, chars: 5 },
    { date: '2026-11-03', site: 'youtube', id: 'x', series: 'ANNnewsCH', title: 'ニュース', episode: null, seconds: 600, active: 0, chars: 0 },
    { date: '2026-11-04', site: 'twitch', id: 'stylishnoob4', series: 'stylishnoob4', title: '配信', episode: null, seconds: 20, active: 20, chars: 0 },
    { date: '2026-11-04', site: 'ytmusic', id: 'm', series: 'YOASOBI', title: '夜に駆ける', episode: null, seconds: 240, active: 0, chars: 0 }
  ] });
  const r = webbResultat(fil);
  assert.deepEqual(r.akt, [
    ['2026-11-03', 'titta', 'Frieren', 555, 47.5, 'Netflix', [3, 4]],
    ['2026-11-03', 'titta', 'ANNnewsCH', 0, 10, 'YouTube'],
    ['2026-11-04', 'titta', 'YOASOBI', 0, 4, 'YouTube Music']
  ]);
  // The same show watched in mpv the same day counts once, the larger entry.
  const d = kombinera([r, mpvResultat(JSON.stringify({ date: '2026-11-03', file: 'f.mkv', title: 'Frieren', anilist_id: 1, seconds: 600, chars: 100, episode: 3 }))]);
  assert.deepEqual(d['2026-11-03'].akt.map(a => [a.t, a.s]), [['Frieren', 'Netflix'], ['ANNnewsCH', 'YouTube']]);
  assert.throws(() => webbResultat('{"app":"something else"}'));
});

test('Shorts are one title a day, and scraps from many channels are summed instead of dropped', () => {
  const e = (series, seconds, x = {}) => ({ date: '2026-12-22', site: 'youtube', id: series, series, title: series, episode: null, seconds, active: seconds, chars: 0, ...x });
  const fil = entries => JSON.stringify({ app: 'immersion-phone', version: 1, entries });
  assert.deepEqual(webbResultat(fil([e('猫', 20, { short: true }), e('犬', 25, { short: true }), e('鳥', 45, { short: true })])).akt, [['2026-12-22', 'titta', 'YouTube Shorts', 0, 1.5, 'YouTube']]);
  assert.deepEqual(webbResultat(fil([e('猫', 15, { short: true })])).akt, [['2026-12-22', 'titta', 'YouTube Shorts', 0, 0.5, 'YouTube']]);
  // Entries from the phone have no mark for Shorts.
  assert.deepEqual(webbResultat(fil([e('猫', 20), e('犬', 25), e('長い動画', 300)])).akt,
    [['2026-12-22', 'titta', '長い動画', 0, 5, 'YouTube'], ['2026-12-22', 'titta', 'Short clips on YouTube', 0, 0.75, 'YouTube']]);
  assert.deepEqual(webbResultat(fil([e('猫', 20)])).akt, []);
});

test('Piyo rounds use the same minutes as Piyo', () => {
  const t = (h, m, s = 0) => `2026-12-21T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const j = (x, kind = 'chat') => ({ round: { kind }, started: t(10, 0), saved: t(10, 12), lines: [], notes: [], results: [], ...x });
  assert.equal(piyoMinuter(j({ ended: t(10, 12) })), 12);
  assert.equal(piyoMinuter(j({ saved: t(10, 0, 5), ended: t(10, 0, 5) })), 1);
  // A pause between two saves counts 20 minutes at most, and a round 120.
  assert.equal(piyoMinuter(j({ saved: t(11, 10), ended: t(11, 10), lines: [{ at: t(10, 5) }] })), 25);
  assert.equal(piyoMinuter(j({ saved: t(15, 0), ended: t(15, 0) })), 120);
  // Never closed: up to the last work within two hours, not the save the day after.
  assert.equal(piyoMinuter(j({ saved: '2026-12-22T09:00:00', results: [{ at: t(10, 8) }] })), 8);
  assert.equal(piyoMinuter(j({ saved: null })), 0);
  // Listening: the length of the sound. The lines of a dictation are counted by the dictation itself.
  assert.equal(piyoMinuter(j({}, 'listening'), 150), 2);
  assert.equal(piyoMinuter(j({}, 'listening')), 0);
  assert.equal(piyoMinuter({ ...j({}), round: { kind: 'listening', title: 'Dictation 3' } }, 150), 0);
});

test('Piyo rounds are summed per day and kind of practice, on the day they started', () => {
  const j = (started, ended, kind) => ({ j: { round: { kind }, started, saved: ended, ended } });
  const r = piyoResultat([j('2026-12-21T10:00:00', '2026-12-21T10:10:00', 'cloze'), j('2026-12-21T11:00:00', '2026-12-21T11:05:00', 'quiz'),
    j('2026-12-21T23:55:00', '2026-12-22T00:10:00', 'chat'), j('2026-12-22T08:00:00', '2026-12-22T08:03:00', 'something new'), {}, { j: { round: 'x' } }]);
  assert.deepEqual(r.akt, [['2026-12-21', 'ova', 'Vocabulary', 0, 15, 'Piyo'], ['2026-12-21', 'ova', 'Conversation', 0, 15, 'Piyo'], ['2026-12-22', 'ova', 'Other practice', 0, 3, 'Piyo']]);
});

test('Listening Practice statistics: Japanese only, one title per kind, seconds become minutes', () => {
  const fil = JSON.stringify({ app: 'listening-practice', version: 1, entries: [
    { date: '2026-11-08', language: 'ja', kind: 'anki', sentences: 12, plays: 80, clear: 3, seconds: 600, active: 900 },
    { date: '2026-11-08', language: 'ja', kind: 'song', sentences: 4, plays: 20, clear: 0, seconds: 90, active: 120 },
    { date: '2026-11-08', language: 'sv', kind: 'anki', sentences: 9, plays: 30, clear: 1, seconds: 300, active: 400 },
    { date: '2026-11-07', language: 'ja', kind: 'other', sentences: 5, plays: 0, clear: 5, seconds: 0, active: 0 }
  ] });
  const r = lyssnaResultat(fil);
  assert.deepEqual(r.akt, [
    ['2026-11-08', 'lyssna', 'Anki cards', 0, 10, 'Listening Practice'],
    ['2026-11-08', 'lyssna', 'Songs', 0, 1.5, 'Listening Practice']
  ]);
  assert.throws(() => lyssnaResultat('{"app":"immersion-web"}'));
});

// Rubi for Vita's history.csv: the five ExStatic columns, 36 more, then characters (42nd) and line_source.
const RUBI_HUVUD = 'uuid,given_identifier,name,line,time,' + Array.from({ length: 36 }, (_, i) => 'x' + i).join(',') + ',characters,line_source\n';
const rubiRad = (spel, nr, namn, rad, t, c) => `"vita-${spel}","vjo-${nr}-0","${namn}","${rad.replaceAll('"', '""')}",${t.toFixed(6)},${',0'.repeat(36).slice(1)},${c},"hook"\n`;
const t0 = ms('2026-11-03T20:00:00+01:00') / 1000;

test('Rubi: the characters of a line as Rubi counts them', () => {
  assert.equal(rubiTecken('「昨日、すき焼きを食べました！」'), 12);
  assert.equal(rubiTecken('HP 4778万 ー々ｶﾀｶﾅ'), 2 + 5 + 2 + 4);
});

test('Rubi: quoted cells with line breaks and quotes', () => {
  assert.deepEqual(csvRader('a,"b\r\nc","say ""hi"""\r\n1,2,3'), [['a', 'b\r\nc', 'say "hi"'], ['1', '2', '3']]);
});

test('Rubi: characters and adaptive reading time per day and game', () => {
  const text = RUBI_HUVUD
    + rubiRad('PCSG00001', 1, 'Game A', 'ああ', t0, 20)
    + rubiRad('PCSG00001', 2, 'Game A', 'いい', t0 + 10, 10)
    + rubiRad('PCSG00001', 3, 'Game A', 'うう', t0 + 400, 5) // a long pause: the line before gets its cap, not 390 s
    + rubiRad('PCSG00002', 4, 'Game B', 'ええ', t0 + 410, 7); // another game breaks the interval: Game A's last line gets no time
  const r = rubiResultat([text, text], { maxFart: 20000 }); // the same records twice count once
  assert.equal(r.akt.length, 1);
  const [dag, typ, titel, c, m, kalla] = r.akt[0];
  assert.deepEqual([dag, typ, titel, c, kalla], ['2026-11-03', 'spel', 'Game A', 35, 'Rubi']);
  // 10 s, then the 10-character line's cap: 2.5 × 10 × its pace (1.2 s a character less 1/32 after a faster line).
  const takt = 18750 - (18750 >> 5);
  assert.ok(Math.abs(m - (10 + takt * 10 * 160 / 1e6) / 60) < 1e-9, String(m));
});

test('Rubi: skip mode takes out quick runs of long lines', () => {
  let text = RUBI_HUVUD;
  for (let i = 0; i < 6; i++) text += rubiRad('PCSG00001', i, 'Game A', 'x', t0 + i * 0.5, 15);
  text += rubiRad('PCSG00001', 9, 'Game A', 'x', t0 + 13, 15);
  const [, , , c, m] = rubiResultat([text], { maxFart: 20000 }).akt[0];
  // The six skimmed lines count nothing; the line the skip landed on, and the last line, count.
  assert.equal(c, 30);
  assert.ok(Math.abs(m - 10.5 / 60) < 1e-9, String(m));
});

test('Rubi: an older file without the characters column counts the line itself, and a cut last record is skipped', () => {
  const text = 'uuid,given_identifier,name,line,time\n"vita-PCSG00001","vjo-1-0","Game A","今日は",' + t0.toFixed(6) + '\n'
    + '"vita-PCSG00001","vjo-2-0","Game A","明日",' + (t0 + 5).toFixed(6) + '\n"vita-PCSG00001","vjo-3-0","Game A","切れ';
  assert.deepEqual(rubiResultat([text], { maxFart: 20000 }).akt.map(a => a.slice(0, 4)), [['2026-11-03', 'spel', 'Game A', 5]]);
});
