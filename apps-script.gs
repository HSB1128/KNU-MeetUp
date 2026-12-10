// 초대장에서 보낸 참석 응답을 이 스프레드시트의 "응답" 시트에 한 줄씩 쌓는다.
// 스프레드시트의 [확장 프로그램] > [Apps Script] 에 전체를 붙여 넣고 웹 앱으로 배포한다.
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000); // 동시에 눌러도 줄이 섞이지 않게
  try {
    const d = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('응답') || ss.insertSheet('응답');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['받은 시각', '구분', '이름', '회사·아이템', '학번', 'TMI']);
    }
    // = + - @ 로 시작하는 입력이 수식으로 실행되지 않게 앞에 ' 를 붙인다
    const safe = v => {
      const s = String(v || '').slice(0, 100);
      return /^[=+\-@]/.test(s) ? "'" + s : s;
    };
    sheet.appendRow([
      new Date(),
      d.type === 'cancel' ? '취소' : '참석',
      safe(d.name),
      safe(d.co),
      d.yr ? "'" + String(d.yr).slice(0, 2) : '', // 05학번의 0이 사라지지 않게 글자로 저장
      safe(d.tmi)
    ]);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}
