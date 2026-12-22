// Ties the app together: settings, where each source is, syncing, setup, export and import.
// Runs both as the Windows app (reads AppData directly) and as the web app (folder handles, or data synced from the computer).
import { kombinera } from './calc.js';
import { lasAnki, lasAnkiConnect, lasGsm, lasLasare, lasMokuro, lasMpv, lasWebb, lasLyssna, lasRubi, lasPiyo, lasSomn, Kallfel } from './sources.js';
import { hamta, spara, radera, installningar, mapp, harBehorighet } from './store.js';
import { visa, sattBild } from './view.js';
import { APP, invoke, appMapp, appFil, ankiConnectViaApp } from './plattform.js';
import * as moln from './moln.js';
import { garminSkript, garminNatter } from './garmin.js';
import { datum } from './calc.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SYS = /Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'win' : 'linux';
const ANDROID = !APP && /Android/.test(navigator.userAgent);
const MOBIL = !APP && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent);
// Browsers on Android can open folders too, but the apps the dashboard reads are on the computer.
const MAPPAR = APP || (!MOBIL && 'showDirectoryPicker' in window);

// The sources in the order they are combined. When two sources have the same title on the same day, the largest entry counts.
// appdata: browsers may not open this folder on Windows and Mac, only the Windows app can.
const KALLOR = [
  { id: 'anki', namn: 'Anki', text: 'Reviews, time in Anki and mined cards.', typ: 'mapp', appdata: true,
    sokvag: { win: '%APPDATA%\\Anki2', mac: '~/Library/Application Support/Anki2', linux: '~/.local/share/Anki2' } },
  { id: 'gsm', namn: 'GameSentenceMiner', text: 'Visual novels and games read with GSM.', typ: 'mapp', appdata: true,
    sokvag: { win: '%APPDATA%\\GameSentenceMiner', mac: '~/.config/GameSentenceMiner', linux: '~/.config/GameSentenceMiner' } },
  { id: 'rubi', namn: 'Rubi for Vita', text: 'Games read on the PS Vita with Rubi.', typ: 'mapp', drive: true,
    hjalp: 'Rubi Drive Sync on the Vita uploads rubi-history.csv to the folder Immersion Dashboard in My Drive, and the dashboard reads it from there when you sync with Google. Without it, copy ux0:data/VitaJPOverlay/history.csv with VitaShell (FTP or USB) to a folder and choose that folder.' },
  { id: 'lasare', namn: 'Book and manga readers', text: 'ttu, yatsu, Hoshi Reader and Mokuro, through the folders they sync to Google Drive.', typ: 'mapp',
    sokvag: { win: 'G:\\My Drive', mac: '~/Google Drive/My Drive', linux: '~/GoogleDrive' },
    hjalp: 'Needs Google Drive for desktop. Choose the top of your Drive, the folder that holds ttu-reader-data, Hoshi Reader or mokuro-reader.' },
  { id: 'mokuro', namn: 'Mokuro without Google Drive', text: 'Manga read on reader.mokuro.app, from a file you download.', typ: 'fil' },
  { id: 'mpv', namn: 'immersion-mpv', text: 'Anime and video watched in mpv.', typ: 'mapp', appdata: true,
    sokvag: { win: '%APPDATA%\\immersion-mpv', mac: '~/.config/immersion-mpv', linux: '~/.config/immersion-mpv' } },
  { id: 'webb', namn: 'Netflix, YouTube and Twitch', text: 'Japanese video in the browser and in the apps on an Android phone.', typ: 'drive' },
  { id: 'lyssna', namn: 'Listening Practice', text: 'Japanese listening in the Listening Practice app on an Android phone.', typ: 'drive' },
  { id: 'piyo', namn: 'Piyo', text: 'Practice with Piyo in Surasura: conversations, stories, writing and reviews.', typ: 'mapp',
    sokvag: { win: '%USERPROFILE%\\Documents\\Surasura', mac: '~/Documents/Surasura', linux: '~/Documents/Surasura' },
    hjalp: 'Choose the Surasura folder in Documents. Only the date, kind and length of each practice round are used.' },
  { id: 'garmin', namn: 'Garmin Connect', text: 'Sleep per night from your Garmin watch.', typ: 'garmin' },
  { id: 'somn', namn: 'Sleep from a file', text: 'Hours per night from a CSV file, for other watches than Garmin.', typ: 'fil' }
];
const MOKURO_RAD = "(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([localStorage.volumes]));a.download='mokuro-volumes.json';a.click()})()";
const SPARRAD = SYS === 'win' || SYS === 'mac';

let S, STD = {}, synkar = false, bildUrl = null, senastSynk = 0;
const status = {};

const klockslag = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const molnFinns = () => APP ? !!STD.google : moln.finns;

function meddela(text, ms = 6000) {
  const m = $('meddelande');
  m.textContent = text;
  m.hidden = false;
  clearTimeout(meddela.t);
  meddela.t = setTimeout(() => { m.hidden = true; }, ms);
}

let sqlLaddas;
function sql() {
  return sqlLaddas ||= new Promise((ok, fel) => {
    const s = document.createElement('script');
    s.src = 'vendor/sql-wasm.js';
    s.onload = () => initSqlJs({ locateFile: f => 'vendor/' + f }).then(ok, fel);
    s.onerror = () => fel(new Error('Could not load sql.js.'));
    document.head.appendChild(s);
  });
}

const valfritt = k => ({ ...S.kallor[k], paus: S.paus, maxFart: S.maxFart });
const appSokvag = k => S.kallor[k.id].sokvag || STD[k.id] || '';

// Where the source's data is: a folder or file adapter, or null when it is not set up on this device.
async function plats(k, fraga) {
  if (k.typ === 'garmin') return APP ? 'garmin' : null;
  if (k.typ === 'drive') return molnFinns() ? 'drive' : null;
  if (APP) {
    const p = appSokvag(k);
    if (!p) return null;
    return k.typ === 'fil' ? appFil(p) : appMapp(p);
  }
  if (!MAPPAR) return null;
  const h = await hamta('handtag:' + k.id);
  if (!h) return null;
  if (!await harBehorighet(h, fraga)) return 'vantar';
  return k.typ === 'fil' ? await h.getFile() : mapp(h);
}

async function lasAnkiKalla(p, o) {
  const connect = o => lasAnkiConnect(o, APP ? ankiConnectViaApp : fetch);
  if (o.lage === 'connect') return connect(o);
  try {
    if (!p) throw new Kallfel('No Anki folder found.');
    const r = await lasAnki(p, o, await sql());
    status.profiler = r.profiler;
    status.profil = r.profil;
    return r;
  } catch (e) {
    // AnkiConnect is the backup when the collection file cannot be read.
    if (!APP) throw e;
    try { return { ...await connect(o), via: 'AnkiConnect' }; } catch { throw e; }
  }
}

// The first time everything Garmin has; after that from three days before the last night fetched, since watches sync late.
async function lasGarmin(fraga) {
  const forra = await hamta('resultat:garmin');
  const kanda = Object.keys(forra?.somn || {}).sort();
  const fran = kanda.length ? datum(new Date(Date.parse(kanda.at(-1) + 'T12:00:00') - 3 * 864e5)) : null;
  const svar = JSON.parse(await invoke('garmin_hamta', { skript: garminSkript(fran, datum(new Date())), visa: fraga }));
  if (svar.fel) throw new Kallfel('Garmin: ' + svar.fel);
  return { akt: [], anki: {}, minade: {}, somn: { ...forra?.somn, ...garminNatter(svar.natter) } };
}

let fragaNu = false, tokenNu = null;
// A file another app put in the dashboard's app folder in Google Drive, or null when there is none.
async function driveText(namn) {
  if (APP) return invoke('drive_las', { namn, fraga: fragaNu });
  const t = await tokenNu;
  if (!t) throw new Kallfel('Press ↻ to fetch from Google Drive.');
  if (t instanceof Error) throw new Kallfel(t.message);
  return moln.hamtaText(t, namn);
}
function las(k, p) {
  const o = valfritt(k.id);
  if (k.id === 'anki') return lasAnkiKalla(p, o);
  if (k.id === 'gsm') return sql().then(SQL => lasGsm(p, { ...o, bort: o.bort.split(',').map(x => x.trim()).filter(Boolean) }, SQL));
  if (k.id === 'lasare') return lasLasare(p, o);
  if (k.id === 'mokuro') return lasMokuro(p, o);
  if (k.id === 'somn') return lasSomn(p);
  if (k.id === 'garmin') return lasGarmin(fragaNu);
  if (k.id === 'webb') return lasWebb(driveText);
  if (k.id === 'lyssna') return lasLyssna(driveText);
  if (k.id === 'piyo') return lasPiyo(p);
  if (k.id === 'rubi') return lasRubi(p, o, molnFinns() ? driveText : null);
  return lasMpv(p);
}

// fraga: the user clicked, so the browser may ask for permission and Google may ask to sign in.
// With sync on, what the phone and the browser extension put in Drive comes along without a tick of its own.
const medDrive = k => k.typ === 'drive' && molnFinns() && S.moln.pa;

async function synka(fraga) {
  if (synkar) return;
  synkar = true;
  senastSynk = Date.now();
  $('synk').classList.add('snurrar');
  // Look for the folders again: Google Drive for desktop may have mounted its drive after the app started.
  if (APP) STD = await invoke('standard').catch(() => STD);
  const medMoln = molnFinns() && S.moln.pa;
  // Immersion Web is read from Drive even when the dashboard's own copy is not synced.
  const behoverToken = !APP && moln.finns && (medMoln || S.kallor.webb.pa || S.kallor.lyssna.pa || S.kallor.rubi.pa);
  const webbToken = behoverToken && (fraga || moln.harToken()) ? moln.begarToken().catch(e => e) : null;
  // Without a tick nothing is said when there is no such file.
  const sjalv = k => medDrive(k) && !S.kallor[k.id].pa;
  const fel = [];
  let lastes = 0, vantar = false;
  fragaNu = fraga;
  tokenNu = webbToken;
  try {
    // Permissions first, while the click still counts as a user gesture.
    const platser = {};
    for (const k of KALLOR) {
      if (!S.kallor[k.id].pa && !sjalv(k)) continue;
      const p = await plats(k, fraga);
      if (p === 'vantar') { vantar = true; status[k.id] = { fel: 'Waiting for permission. Click sync to allow.' }; } else platser[k.id] = p;
    }
    for (const k of KALLOR) {
      if (!(k.id in platser)) continue;
      if (!platser[k.id] && !(k.id === 'anki' && (APP || S.kallor.anki.lage === 'connect')) && !(k.drive && molnFinns())) continue;
      // Google may only ask to sign in after a click, so until then the last result read is shown.
      if ((k.typ === 'drive' || (k.drive && !platser[k.id])) && !APP && !webbToken) { status[k.id] = { fel: 'Press ↻ to fetch from Google Drive.' }; continue; }
      try {
        const r = await las(k, platser[k.id]);
        await spara('resultat:' + k.id, { akt: r.akt, anki: r.anki, minade: r.minade, somn: r.somn, tid: Date.now(), har: !sjalv(k) });
        status[k.id] = { ok: true, via: r.via };
        lastes++;
      } catch (e) {
        if (sjalv(k)) continue;
        console.error(e);
        status[k.id] = { fel: e.message };
        fel.push(`${k.namn}: ${e.message}`);
      }
    }
    if (medMoln && (APP || webbToken)) await synkaMoln(fraga, webbToken).catch(e => {
      console.error(e);
      status.moln = { fel: e.message };
      if (fraga || !/not signed in/.test(e.message)) fel.push('Google Drive: ' + e.message);
    });
    else if (medMoln && !APP && !fraga) status.moln = { fel: 'Press ↻ to fetch from Google Drive.' };
  } finally {
    synkar = false;
    $('synk').classList.remove('snurrar');
    $('synk').toggleAttribute('data-vantar', vantar);
  }
  await ritaOm(fel[0]);
  if (fel.length) meddela(fel.join(' · '), 10000);
  else if (fraga && !lastes && !medMoln) meddela('Nothing to sync yet. Choose your sources in Settings.');
  if ($('dialog').open) ritaDialog();
}

// Newest result per source wins, then everything goes back up.
async function synkaMoln(fraga, webbToken) {
  let data, id, token;
  if (APP) data = JSON.parse(await invoke('drive_hamta', { fraga }) || 'null');
  else {
    token = await webbToken;
    if (token instanceof Error) throw token;
    ({ id, data } = await moln.hamta(token));
  }
  for (const [k, r] of Object.entries(data?.resultat || {})) {
    if (!S.kallor[k]) continue;
    const har = await hamta('resultat:' + k);
    if (!har || r.tid > har.tid) await spara('resultat:' + k, { ...r, har: false });
  }
  const ut = await exportera();
  if (APP) await invoke('drive_spara', { data: JSON.stringify(ut) });
  else await moln.spara(token, id, ut);
  S.moln.senast = Date.now();
  status.moln = { ok: true, kallor: Object.keys(data?.resultat || {}).length };
  await spara('installningar', S);
}

async function ritaOm(fel) {
  const res = [];
  let senast = 0;
  for (const k of KALLOR) {
    const r = await hamta('resultat:' + k.id);
    // The tick means "read on this device". What another device read and synced is always shown,
    // so a phone with every source unticked still shows the computer's data.
    if (r && (S.kallor[k.id].pa || r.har === false)) { res.push(r); senast = Math.max(senast, r.tid); }
  }
  visa(kombinera(res), { mal: S.mal, uppdaterad: senast ? klockslag(senast) : '', fel });
}

async function exportera() {
  const resultat = {};
  for (const k of KALLOR) {
    const r = await hamta('resultat:' + k.id);
    if (r) resultat[k.id] = { akt: r.akt, anki: r.anki, minade: r.minade, somn: r.somn, tid: r.tid };
  }
  const { valkommen, ...installning } = S;
  return { app: 'immersion-dashboard', version: 1, exporterad: new Date().toISOString(), installningar: installning, resultat };
}

async function importera(fil) {
  let j;
  try { j = JSON.parse(await fil.text()); } catch { throw new Error('That file is not JSON.'); }
  if (j?.app !== 'immersion-dashboard') throw new Error('That file was not exported from this dashboard.');
  if (j.installningar) {
    const behall = { valkommen: true, kallor: S.kallor, moln: S.moln };
    S = { ...S, ...j.installningar, ...behall };
  }
  for (const [k, r] of Object.entries(j.resultat || {})) {
    if (!S.kallor[k]) continue;
    await spara('resultat:' + k, { ...r, har: false });
    S.kallor[k].pa = true;
  }
  await spara('installningar', S);
  await ritaOm();
}

function ladda(namn, data, typ = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: typ }));
  a.download = namn;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function visaBakgrund() {
  const b = await hamta('bakgrund');
  if (bildUrl) URL.revokeObjectURL(bildUrl);
  bildUrl = b ? URL.createObjectURL(b) : null;
  sattBild(bildUrl);
}

// ---- Setup and settings ----

// What the row says about a ticked source: [class, text]. 'gor' means there is something left to do.
async function kallStatus(k) {
  const o = S.kallor[k.id], r = await hamta('resultat:' + k.id), st = status[k.id];
  if (st?.fel) return ['fel', st.fel];
  const last = r && `✓ Read ${klockslag(r.tid)}${st?.via ? ' through ' + st.via : ''}`;
  if (r && !r.har) return ['ok', `✓ From your other device, ${klockslag(r.tid)}`];
  if (!last && !APP && !MAPPAR && k.typ !== 'drive' && k.typ !== 'garmin' && !(k.id === 'anki' && o.lage === 'connect')) return ['gor', k.appdata ? 'Needs the Windows app' : 'This browser cannot read folders'];
  if (k.typ === 'garmin') return !APP ? ['gor', 'Only the Windows app can read this'] : r ? ['ok', `${last} · ${Object.keys(r.somn || {}).length} nights`] : ['', 'You sign in at the next sync'];
  if (last) return ['ok', last];
  if (k.typ === 'drive' || (k.drive && molnFinns())) return molnFinns() ? ['', 'Fetched from Google Drive at the next sync'] : ['gor', 'Needs Google Drive'];
  if (k.id === 'anki' && o.lage === 'connect') return ['', 'Anki must be open when you sync'];
  if (APP ? appSokvag(k) : await hamta('handtag:' + k.id)) return ['', 'Read at the next sync'];
  if (APP && k.id === 'anki') return ['', 'No Anki folder found. AnkiConnect is used if Anki is open'];
  if (!APP && k.appdata && SPARRAD) return ['gor', 'Needs the Windows app'];
  return ['gor', k.typ === 'fil' ? 'Choose the file' : 'Choose the folder'];
}

const sokvagRad = text => `<div class="sokvag">Folder: <code>${esc(text)}</code><button type="button" data-kopiera="${esc(text)}">Copy</button></div>`;

function falt(k) {
  const o = S.kallor[k.id];
  if (k.id === 'anki') {
    const prof = (status.profiler || []).length > 1 ? `<label>Profile<select data-k="anki.profil">${status.profiler.map(p => `<option ${p === (o.profil || status.profil) ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : '';
    return `<label>Mined cards come from decks ending in<input type="text" data-k="anki.mining" value="${esc(o.mining)}"></label>
      <label>New day starts at (hour)<input type="number" min="0" max="23" data-k="anki.rollover" value="${o.rollover}"></label>${prof}
      <label class="val"><input type="checkbox" data-k="anki.wal" ${o.wal ? 'checked' : ''}>Include reviews Anki has not saved to disk yet</label>
      <label class="val"><input type="checkbox" data-k="anki.lage" data-varde="connect" ${o.lage === 'connect' ? 'checked' : ''}>Always use AnkiConnect instead of the collection file</label>`;
  }
  if (k.id === 'gsm') return `<label>Games to leave out (comma separated)<input type="text" data-k="gsm.bort" value="${esc(o.bort)}"></label>`;
  if (k.id === 'lasare') return ['ttu', 'yatsu', 'hoshi', 'mokuro'].map(x => `<label class="val"><input type="checkbox" data-k="lasare.${x}" ${o[x] ? 'checked' : ''}>${{ ttu: 'ttu Ebook Reader', yatsu: 'yatsu', hoshi: 'Hoshi Reader', mokuro: 'Mokuro' }[x]}</label>`).join('');
  return '';
}

function filHjalp(k) {
  if (k.id === 'mokuro') return `<p class="liten">Mokuro keeps its data inside the reader. On reader.mokuro.app, open the browser console (F12 → Console), paste this line and press Enter. It downloads <code>mokuro-volumes.json</code>.</p>
    <div class="sokvag"><code>${esc(MOKURO_RAD)}</code><button type="button" data-kopiera="${esc(MOKURO_RAD)}">Copy</button></div>
    <p class="liten">Choose the file here. Every sync reads it again, so save new downloads over the same file.</p>`;
  return `<p class="liten">One row per night with a <code>date</code> (or <code>datum</code>) column and an <code>hours</code> (or <code>timmar</code>) column. A <code>score</code> column is used too. Every sync reads the file again.</p>`;
}

// The screens of the Android app, which only it can open.
const appLank = (vard, text) => `<a class="knapp tyst" href="intent://${vard}#Intent;scheme=immersiondashboard;package=io.github.mattias.immersiondashboard;end">${text}</a>`;

// How to set the source up, and its options. Shown when the row is opened.
async function kallDetalj(k) {
  const o = S.kallor[k.id];
  const knapp = `<button type="button" class="knapp" data-valj="${k.id}">${k.typ === 'fil' ? 'Choose file' : APP && appSokvag(k) ? 'Choose another folder' : 'Choose folder'}</button>`;
  let val = '';
  if (k.typ === 'garmin') {
    val = APP ? `<p class="liten">The first sync opens Garmin Connect's own sign-in page in a window. The dashboard never sees your password. It fetches every night Garmin has the first time, then only new nights.</p>${await hamta('resultat:garmin') ? '<div class="valrad"><button type="button" class="knapp tyst" id="garminOm">Fetch all nights again</button></div>' : ''}`
      : `<p class="liten">Garmin can only be read by the Windows app${molnFinns() ? ', which syncs it here through Google Drive' : ''}.</p>`;
  } else if (k.typ === 'drive' && !molnFinns()) {
    val = '<p class="liten">Needs Google Drive, which this copy of the dashboard has no client ID for.</p>';
  } else if (k.id === 'lyssna') {
    val = '<p class="liten">On your phone, open Watching in the 旅の記録 Android app and allow it to read Listening Practice. Your Japanese listening then reaches the dashboard through your own Google Drive.</p>';
  } else if (k.id === 'webb') {
    val = `<p class="liten"><b>On a computer:</b> the Immersion Web extension in Vivaldi, Chrome or Edge, signed in with Google. It is not published yet.</p>
      <p class="liten"><b>On an Android phone:</b> open Watching in the 旅の記録 app and allow notification access.</p>
      <p class="liten">Only Japanese video counts, and only while it plays. It reaches the dashboard through your own Google Drive.</p>`;
  } else if (k.id === 'anki' && o.lage === 'connect') {
    val = APP ? '<p class="liten">Anki must be open when you sync. Reviews of cards you have deleted are not included.</p>'
      : `<p class="liten">In Anki, open Tools → Add-ons → AnkiConnect → Config and add <code>"${esc(location.origin)}"</code> to <code>webCorsOriginList</code>, then restart Anki. Anki must be open when you sync. Reviews of deleted cards are not included.</p>`;
    val += `<div class="falt"><label>AnkiConnect address<input type="url" data-k="anki.url" value="${esc(o.url)}"></label><label>API key (if you set one)<input type="text" data-k="anki.nyckel" value="${esc(o.nyckel)}"></label></div>`;
  } else if (!MAPPAR) {
    val = `<p class="liten">This browser cannot read folders. ${molnFinns() ? 'Turn on <b>Sync between devices</b> to see what your computer read.' : 'Import a file exported from your computer under Your data.'}</p>`;
  } else if (!APP && k.appdata && SPARRAD) {
    val = `<p class="liten">Browsers may not open <code>${esc(k.sokvag[SYS])}</code>. The <a href="${SLAPP}" target="_blank" rel="noopener">Windows app</a> reads it directly${molnFinns() ? ' and syncs to this browser through Google Drive' : ''}.${k.id === 'anki' ? ' Or tick <i>Always use AnkiConnect</i> here.' : ''}</p>`;
  } else {
    const p = APP ? appSokvag(k) : (await hamta('handtag:' + k.id))?.name;
    if (k.typ === 'fil') val = filHjalp(k);
    else if (k.hjalp && !p) val = `<p class="liten">${esc(k.hjalp)}</p>`;
    if (p) val += `<div class="sokvag">${k.typ === 'fil' ? 'File' : 'Folder'}: <code>${esc(p)}</code></div>`;
    else if (!APP && k.sokvag) val += sokvagRad(k.sokvag[SYS]);
    val += `<div class="valrad">${knapp}</div>`;
  }
  const f = falt(k);
  return val + (f ? `<div class="falt">${f}</div>` : '');
}

// Rows the user has opened or closed. A row with something left to do opens by itself.
const oppna = new Map();
async function kallKort(k) {
  if (medDrive(k)) {
    const r = await hamta('resultat:' + k.id), st = status[k.id];
    const [klass, text] = st?.fel && S.kallor[k.id].pa ? ['fel', st.fel] : r ? ['ok', `✓ Read ${klockslag(r.tid)}, comes with Google Drive`] : ['', `${k.text} Comes with Google Drive.`];
    const oppen = !!oppna.get(k.id);
    return `<div class="kalla pa"><div class="kallrad"><label><input type="checkbox" checked disabled><b>${esc(k.namn)}</b><span class="liten ${klass && 'status ' + klass}">${esc(text)}</span></label>
      <button type="button" class="fall" data-oppna="${k.id}" aria-expanded="${oppen}" aria-label="Set up ${esc(k.namn)}">Set up</button></div>${oppen ? `<div class="detalj">${await kallDetalj(k)}</div>` : ''}</div>`;
  }
  const pa = S.kallor[k.id].pa, [klass, text] = pa ? await kallStatus(k) : ['', ''];
  const oppen = pa && (oppna.get(k.id) ?? klass === 'gor');
  return `<div class="kalla ${pa ? 'pa' : ''}"><div class="kallrad"><label><input type="checkbox" data-pa="${k.id}" ${pa ? 'checked' : ''}><b>${esc(k.namn)}</b><span class="liten ${klass && 'status ' + klass}">${esc(text || k.text)}</span></label>
    ${pa ? `<button type="button" class="fall" data-oppna="${k.id}" aria-expanded="${oppen}" aria-label="Options for ${esc(k.namn)}">Options</button>` : ''}</div>${oppen ? `<div class="detalj">${await kallDetalj(k)}</div>` : ''}</div>`;
}

const GRUPPER = [['学ぶ', 'Study', ['anki', 'piyo']], ['読む', 'Reading and games', ['lasare', 'mokuro', 'gsm', 'rubi']], ['聴く', 'Watching and listening', ['webb', 'mpv', 'lyssna']], ['眠る', 'Sleep', ['garmin', 'somn']]];
async function kallLista() {
  let ut = '';
  for (const [j, n, ider] of GRUPPER) ut += `<h3>${j} <small>${n}</small></h3>${(await Promise.all(ider.map(id => kallKort(KALLOR.find(k => k.id === id))))).join('')}`;
  return ut;
}

// A phone reads no folders. It shows what came from the computer, and what the Android app itself counts.
async function telefonDel() {
  const rader = [];
  for (const k of KALLOR) {
    const r = await hamta('resultat:' + k.id);
    if (r) rader.push(`<li><span>${esc(k.namn)}</span><span class="liten">${klockslag(r.tid)}</span></li>`);
  }
  return `${ANDROID ? `<h3>この端末 <small>Counted on this phone</small></h3>
    <div class="kalla"><p class="liten">The 旅の記録 app counts Japanese video while it plays in YouTube, Netflix and Twitch. YouTube Shorts and your listening in Listening Practice can be turned on in Watching.</p>
    <div class="valrad">${appLank('watching', 'Open Watching')}<a class="liten" href="${SLAPP}" target="_blank" rel="noopener">Get the app</a></div></div>` : ''}
    ${rader.length ? `<details><summary>When each source was last read</summary><ul class="last">${rader.join('')}</ul><p class="liten">You choose sources in the Windows app.</p></details>` : ''}`;
}

// Absolute, so the links also work in the Windows and Android apps.
const SIDA = 'https://mattias.github.io/immersion-dashboard/', SLAPP = 'https://github.com/mattias/immersion-dashboard/releases/latest';
const SIDOR = ['about', 'privacy', 'terms'].map((s, i) => `<a href="${SIDA}${s}.html" target="_blank" rel="noopener">${['About', 'Privacy', 'Terms'][i]}</a>`).join(' · ');

async function molnKort() {
  if (!molnFinns()) return '';
  const inloggad = APP ? await invoke('google_inloggad') : moln.harToken();
  const text = APP ? 'Your phone shows what this computer read, and this computer fetches what your phone counted. Through a hidden app folder in your own Google Drive.'
    : 'Shows what your computer read, from a hidden app folder in your own Google Drive.';
  const [klass, rad] = !S.moln.pa ? ['', text] : status.moln?.fel ? ['fel', status.moln.fel] : S.moln.senast ? ['ok', `✓ Synced ${klockslag(S.moln.senast)}`] : ['', inloggad ? 'Signed in' : `${text} You sign in with Google at the first sync.`];
  return `<h3>同期 <small>Sync between devices</small></h3>
    <div class="kalla ${S.moln.pa ? 'pa' : ''}"><div class="kallrad"><label><input type="checkbox" data-moln ${S.moln.pa ? 'checked' : ''}><b>Google Drive</b><span class="liten ${klass && 'status ' + klass}">${esc(rad)}</span></label>
    ${APP && inloggad ? '<button type="button" class="fall" id="loggaUt">Sign out</button>' : ''}</div></div>`;
}

async function ritaDialog() {
  const d = $('dialog'), forsta = !S.valkommen, rull = d.scrollTop, fokus = d.contains(document.activeElement) && document.activeElement.dataset;
  const var_ = APP ? 'on this computer' : MOBIL ? 'on this phone' : 'in this browser';
  const kallDel = MOBIL ? await telefonDel() : await kallLista(), molnDel = await molnKort();
  const ingang = APP ? 'The apps found on this computer are already ticked. Untick any you do not want.'
    : MOBIL ? 'Your computer reads your apps, and this phone shows the result. First turn on Google Drive in the Windows app and sync there. Then sign in with the same Google account here.'
    : 'Tick the apps you use and show the dashboard where their data is.';
  d.innerHTML = `<form method="dialog" class="inre">
    <div class="korthuvud"><h2 id="dialogrubrik"><b>${forsta ? '旅の始まり' : '設定'}</b> ${forsta ? 'Welcome' : 'Settings'}</h2>${forsta ? '' : '<button class="pil" value="stang" aria-label="Close">×</button>'}</div>
    ${forsta ? `<p class="ingress">See all the Japanese you read, play, watch and study in one place. Everything stays ${var_}${molnFinns() ? ' and, if you turn it on, in your own Google Drive' : ''}.</p><p>${ingang}</p>` : ''}
    ${MOBIL ? molnDel + kallDel : kallDel + molnDel}
    <h3>目標 <small>Goal and background</small></h3>
    <div class="falt"><label>Daily immersion goal (minutes)<input type="number" min="5" step="5" data-k="mal" value="${S.mal}"></label></div>
    <div class="bildval"><div class="miniatyr" style="${bildUrl ? `background-image:url('${bildUrl}')` : ''}"></div>
      <div><p class="liten">Any picture you like. It stays on this device.</p>
      <div class="valrad"><button type="button" class="knapp tyst" id="valjBild">Choose image</button>${bildUrl ? '<button type="button" class="knapp tyst" id="taBortBild">Use the night scene</button>' : ''}</div></div></div>
    ${MOBIL ? '' : `<details><summary>How reading time is counted</summary><div class="falt">
      <label>Pauses longer than this do not count (seconds)<input type="number" min="30" data-k="paus" value="${S.paus}"></label>
      <label>Highest believable reading speed (characters per hour)<input type="number" min="1000" step="1000" data-k="maxFart" value="${S.maxFart}"></label>
    </div></details>`}
    <h3>記録 <small>Your data</small></h3>
    ${forsta ? '<div class="valrad"><button type="button" class="knapp tyst" id="importera">I have an export file</button></div>'
      : `<p class="liten">Export saves everything the dashboard has read as one file, for a backup or another device.</p>
    <div class="valrad"><button type="button" class="knapp tyst" id="exportera">Export</button><button type="button" class="knapp tyst" id="importera">Import</button><button type="button" class="knapp tyst fara" id="raderaAllt">Erase everything</button></div>`}
    <p class="liten sidor">${SIDOR}</p>
  </form>
  <div class="fot"><span class="liten">${forsta ? 'You can change this any time under the cog.' : 'Changes are saved as you make them.'}</span>
    <button type="button" class="knapp stor" id="klar">${forsta ? (MOBIL && S.moln.pa ? 'Sign in and start' : 'Start the journey') : 'Sync now'}</button></div>`;
  d.scrollTop = rull;
  // Drawing again must not lose the place for someone using the keyboard.
  const [namn, varde] = Object.entries(fokus || {})[0] || [];
  if (namn) [...d.querySelectorAll(`[data-${namn}]`)].find(e => e.dataset[namn] === varde)?.focus({ preventScroll: true });
}

async function oppnaDialog() {
  await ritaDialog();
  if (!$('dialog').open) $('dialog').showModal();
}

function valjFil(accept) {
  return new Promise(ok => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => ok(i.files[0] || null);
    i.click();
  });
}

function sattVarde(nyckel, v) {
  const [a, b] = nyckel.split('.');
  if (b) S.kallor[a][b] = v; else S[a] = v;
}

async function valjPlats(k) {
  if (APP) {
    const p = await invoke('valj', { fil: k.typ === 'fil' });
    if (p) S.kallor[k.id].sokvag = p;
    return !!p;
  }
  const id = 'immersion-' + k.id;
  const typer = k.id === 'somn' ? { 'text/csv': ['.csv'] } : { 'application/json': ['.json'] };
  const h = k.typ === 'fil' ? (await showOpenFilePicker({ id, types: [{ description: k.namn, accept: typer }] }))[0] : await showDirectoryPicker({ id, mode: 'read' });
  await spara('handtag:' + k.id, h);
  return true;
}

function kopplaDialog() {
  const d = $('dialog');
  // Enter in a field must not close the dialog; only the × button does.
  d.addEventListener('submit', e => { if (e.submitter?.value !== 'stang') e.preventDefault(); });
  d.addEventListener('change', async e => {
    const t = e.target;
    let omrita = false;
    if (t.dataset.pa) {
      S.kallor[t.dataset.pa].pa = t.checked;
      const kalla = KALLOR.find(k => k.id === t.dataset.pa);
      // Sources read from Google Drive need its sign-in script ready before the next click.
      if (t.checked && !APP && (kalla.drive || kalla.typ === 'drive')) moln.forbered();
      delete status[t.dataset.pa];
      oppna.delete(t.dataset.pa);
      omrita = true;
    } else if ('moln' in t.dataset) {
      S.moln.pa = t.checked;
      if (t.checked && !APP) moln.forbered();
      omrita = true;
    } else if (t.dataset.varde) {
      sattVarde(t.dataset.k, t.checked ? t.dataset.varde : 'fil');
      delete status.anki;
      omrita = true;
    } else if (t.dataset.k) {
      sattVarde(t.dataset.k, t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value);
    } else return;
    await spara('installningar', S);
    if (omrita) await ritaDialog();
    await ritaOm();
  });
  d.addEventListener('click', async e => {
    const t = e.target.closest('button');
    if (!t) return;
    try {
      if (t.dataset.oppna) {
        oppna.set(t.dataset.oppna, t.getAttribute('aria-expanded') !== 'true');
        await ritaDialog();
      } else if (t.dataset.kopiera) {
        await navigator.clipboard.writeText(t.dataset.kopiera);
        t.textContent = 'Copied';
      } else if (t.dataset.valj) {
        const k = KALLOR.find(x => x.id === t.dataset.valj);
        if (await valjPlats(k)) {
          S.kallor[k.id].pa = true;
          await spara('installningar', S);
          delete status[k.id];
          await ritaDialog();
        }
      } else if (t.id === 'garminOm') {
        await radera('resultat:garmin');
        await synka(true);
      } else if (t.id === 'loggaUt') {
        await invoke('google_logga_ut');
        await ritaDialog();
      } else if (t.id === 'valjBild') {
        const f = await valjFil('image/*');
        if (f) { await spara('bakgrund', f); await visaBakgrund(); await ritaDialog(); }
      } else if (t.id === 'taBortBild') {
        await radera('bakgrund');
        await visaBakgrund();
        await ritaDialog();
      } else if (t.id === 'exportera') {
        ladda(`immersion-dashboard-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportera()));
      } else if (t.id === 'importera') {
        const f = await valjFil('application/json,.json');
        if (f) { await importera(f); await ritaDialog(); meddela('Imported.'); }
      } else if (t.id === 'raderaAllt') {
        if (!confirm(`Erase all data, settings and the background image ${APP ? 'from this app' : 'from this browser'}?`)) return;
        if (APP) await invoke('google_logga_ut');
        indexedDB.deleteDatabase('immersion-dashboard');
        location.reload();
      } else if (t.id === 'klar') {
        S.valkommen = true;
        await spara('installningar', S);
        d.close();
        await synka(true);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') meddela(err?.message || String(err));
    }
  });
}

async function start() {
  S = await installningar();
  const sparade = (await hamta('installningar'))?.kallor || {};
  if (APP) {
    STD = await invoke('standard');
    // First start: tick the apps found in their usual places.
    // A source that came with an update is ticked the same way.
    for (const k of KALLOR) if (STD[k.id] && (!S.valkommen || !sparade[k.id])) S.kallor[k.id].pa = true;
  } else if (!S.valkommen && MOBIL && moln.finns) S.moln.pa = true; // Without it a phone has nothing to show.
  kopplaDialog();
  $('synk').onclick = () => synka(true);
  $('installningar').onclick = oppnaDialog;
  $('kommIgang').onclick = oppnaDialog;
  await visaBakgrund();
  await ritaOm();
  if (!APP && moln.finns && (S.moln.pa || S.kallor.webb.pa || S.kallor.lyssna.pa || S.kallor.rubi.pa)) moln.forbered();
  if (!S.valkommen) return oppnaDialog();
  // Reads again on every start, so most days need no click at all.
  await synka(false);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - senastSynk > 10 * 6e4) synka(false); });
}

if (!APP && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
start();
