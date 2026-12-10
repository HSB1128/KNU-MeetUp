// 초대장에서 보낸 참석 응답을 Google Sheets API 로 이 스프레드시트의 "응답" 시트에 한 줄씩 쌓는다.
// 준비: 스프레드시트 [확장 프로그램] > [Apps Script] 에 전체를 붙여 넣고,
//       왼쪽 [서비스 +] 에서 "Google Sheets API"(식별자 Sheets)를 추가한 뒤 웹 앱으로 배포한다.
const SHEET_NAME = '응답';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000); // 동시에 눌러도 줄이 섞이지 않게
  try {
    const d = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sheet.getLastRow() === 0) {
      SpreadsheetApp.flush(); // 방금 만든 시트가 API 에서 보이게
      append(ss.getId(), ['받은 시각', '구분', '이름', '회사·아이템', '학번', 'TMI']);
    }
    const text = v => String(v || '').slice(0, 100);
    append(ss.getId(), [
      Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
      d.type === 'cancel' ? '취소' : '참석',
      text(d.name),
      text(d.co),
      text(d.yr),
      text(d.tmi)
    ]);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

// spreadsheets.values.append. RAW 라서 입력값이 수식이나 숫자로 바뀌지 않고 글자 그대로 저장된다.
function append(spreadsheetId, row) {
  Sheets.Spreadsheets.Values.append(
    { values: [row] },
    spreadsheetId,
    SHEET_NAME + '!A1',
    { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' }
  );
}
