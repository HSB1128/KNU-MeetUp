# KNU-MeetUp

경북대학교 MZ 동문창업가 밋업 초대장(`index.html`)과, 참석 응답을 Google 스프레드시트에 쌓는 서버(`server.js`)입니다.

- Node 20 이상, 설치할 패키지 없음
- `GET /` 초대장, `POST /api/rsvp` 참석·취소 접수, `GET /api/rsvp` 설정 상태 확인(`configured` 또는 빠진 항목)
- 서버가 서비스 계정으로 Google Sheets API(`spreadsheets.values.append`)를 호출합니다

## 1. Google 설정 (최초 1회)

1. Google Cloud 프로젝트에서 **Google Sheets API**를 사용 설정합니다.
2. **IAM 및 관리자 > 서비스 계정**에서 계정을 만들고, **키 > 키 추가 > 새 키 만들기 > JSON**으로 키 파일을 받습니다.
3. 응답을 받을 스프레드시트의 **공유**에 서비스 계정 이메일(`...@...iam.gserviceaccount.com`)을 **편집자**로 추가합니다. 시트 소유자가 해야 합니다.

키 파일은 저장소 밖에 두세요. 이 저장소는 공개 상태입니다.

## 2. 환경 변수

| 이름 | 값 |
|---|---|
| `SHEET_ID` | 시트 주소 `.../spreadsheets/d/<여기>/edit` 의 값 (필수) |
| `GOOGLE_APPLICATION_CREDENTIALS` | 키 JSON 파일 경로 |
| `GOOGLE_CREDENTIALS_JSON` | 파일을 둘 수 없는 호스팅이면 키 JSON 내용 전체 (위 항목 대신) |
| `SHEET_TAB` | 쓸 탭 이름. 비우면 첫 번째 탭 |
| `PORT` | 기본 8080 |

## 3. 실행

```bash
SHEET_ID=... GOOGLE_APPLICATION_CREDENTIALS=/secure/key.json npm start
```

`http://localhost:8080` 에서 응답을 한 번 보내고, 시트에 머리글과 한 줄이 생기는지 확인하세요.

## Vercel 에 배포

`index.html` 은 정적 파일로, `api/rsvp.js` 는 함수로 배포됩니다(`vercel.json`). 프로젝트의 **Settings > Environment Variables** 에 `SHEET_ID` 와 `GOOGLE_CREDENTIALS_JSON`(키 파일 내용 전체)을 넣고 **다시 배포**해야 적용됩니다.

## 배포할 때 알아 둘 것

- 앞단에서 HTTPS 를 적용해 주세요.
- `/api/rsvp` 는 로그인 없이 열려 있고 요청 횟수 제한이 없습니다. 필요하면 프록시에서 제한해 주세요.
- 시트 저장에 실패해도 참석자 화면에는 "참석 확정"이 뜹니다. 서버 로그의 `[rsvp] 시트 저장 실패` 줄에 입력 내용이 남으니 확인해 주세요(로그에 이름 등 개인정보가 포함됩니다).
- "정보 수정"은 줄이 하나 더 생기고 "참석 취소"는 `취소` 줄로 추가됩니다. 같은 이름은 마지막 줄이 기준입니다.
- 일시·장소·편성표는 아직 예시 값입니다. `index.html` 위쪽 `CONFIG` 를 고치고 `isDraft` 를 `false` 로 바꾸세요.

`apps-script.gs` 는 서버 없이 Apps Script 로 받는 대안이며, 이 서버를 쓰면 필요 없습니다.
