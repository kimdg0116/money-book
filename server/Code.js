/**
 * 가계부 연동 서버 - 맥 앱과 폰이 같은 기록을 쓰게 하고, 주식 시세를 받아 준다.
 * 기록은 이 구글 계정 드라이브의 파일 하나(gzip, 「가계부 기록 (연동용)」)에, 시세는 시트 「가계부 시세 (자동)」의 GOOGLEFINANCE 로.
 *
 * 앱 -> fetch POST
 *   {code, fn:'sync', base, state?}  base = 그 기기가 마지막으로 맞춘 rev. 서버 rev 와 같으면 state 를 저장하고 새 rev 를 준다.
 *                                    다르면 저장하지 않고 서버 기록을 준다 -> 앱이 합쳐서(Core.merge) 그 rev 로 다시 보낸다
 *   {code, fn:'prices', tickers}     -> {q: {'KRX:005930': {p, cur}}, fx: 달러 환율}
 * 연결 코드는 Secret.js 의 CODE (git 제외, clasp 로만 올라감)
 */
const props_ = () => PropertiesService.getScriptProperties();

function doPost(e) {
  let q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return out_({ err: 'bad' }); }
  if (q.code !== CODE) return out_({ err: 'code' });
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (q.fn === 'prices') return out_(prices_(q.tickers || []));
    const rev = props_().getProperty('rev') || '';
    if (q.base !== rev) return out_({ rev, state: rev ? load_() : null });
    if (!q.state) return out_({ rev });
    save_(q.state);
    const r = String(Date.now());
    props_().setProperty('rev', r);
    return out_({ rev: r });
  } finally { lock.releaseLock(); }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function file_() {
  const id = props_().getProperty('file');
  if (id) return DriveApp.getFileById(id);
  const f = DriveApp.createFile('가계부 기록 (연동용).txt', '', 'text/plain');
  props_().setProperty('file', f.getId());
  return f;
}
function save_(st) { file_().setContent(Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(st))).getBytes())); }
function load_() {
  const b = Utilities.base64Decode(file_().getBlob().getDataAsString());
  return JSON.parse(Utilities.ungzip(Utilities.newBlob(b, 'application/x-gzip')).getDataAsString());
}

// 시세: 시트에 GOOGLEFINANCE 식을 적고 계산되면 읽는다 (구글 금융 기준 약 20분 늦음)
function prices_(tickers) {
  const ts = tickers.filter(t => /^[A-Z0-9.:\-]{1,20}$/.test(t)).slice(0, 80);   // 식에 들어가므로 글자를 막는다
  const sh = sheet_();
  sh.clear();
  const f = ts.map(t => [`=GOOGLEFINANCE("${t}","price")`, `=GOOGLEFINANCE("${t}","currency")`]);
  f.push(['=GOOGLEFINANCE("CURRENCY:USDKRW")', '']);
  const rg = sh.getRange(1, 1, f.length, 2);
  rg.setFormulas(f);
  let v = [];
  for (let i = 0; i < 10; i++) {
    SpreadsheetApp.flush();
    v = rg.getValues();
    if (!v.some(r => r[0] === '' || /loading/i.test(String(r[0])))) break;
    Utilities.sleep(1000);
  }
  const q = {};
  ts.forEach((t, i) => { const p = Number(v[i][0]); if (p > 0) q[t] = { p, cur: String(v[i][1] || '') }; });
  return { q, fx: Number(v[ts.length][0]) || 0 };
}
function sheet_() {
  let id = props_().getProperty('sheet');
  if (!id) { id = SpreadsheetApp.create('가계부 시세 (자동)').getId(); props_().setProperty('sheet', id); }
  return SpreadsheetApp.openById(id).getSheets()[0];
}

// 편집기에서 한 번 실행: 드라이브·시트 권한 허락 + 시세가 받아지는지 확인
function testPrices() { Logger.log(JSON.stringify(prices_(['KRX:005930', 'VOO']))); }
