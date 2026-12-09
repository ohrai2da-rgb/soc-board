# 나만 안 되는 거야? — SECURITY OPERATIONS CENTER

SKT ALEPH 과제 T04 「오늘의 진짜 정보판 — 데이터가 안 올 때」 결과물 소스입니다.

- 결과물: https://soc-board.vercel.app
- 실제 값: Cloudflare 공식 상태 API의 **미해결 장애 수** (`incidents.length`, 단위 `건`, 기준 시간대 `Asia/Seoul`)
  - 원천: https://www.cloudflarestatus.com/api/v2/incidents/unresolved.json (공개, 인증키 없음, 개인정보 없음)
- 서비스 상태 6곳: GitHub · Vercel · Discord · Cloudflare · Epic Games 공식 `status.json` + 카카오 공식 API 상태(`api-status.kakao.com/api/health/current`, 카카오톡 앱 자체가 아니라 카카오 로그인·메시지 등 API 기능 상태)

## 구조

| 경로 | 역할 |
|---|---|
| `public/index.html`, `public/style.css`, `public/app.js` | 화면 (최종 디자인 1672×941 비율, PC 한 화면 고정) |
| `public/room-v4.webp` | 중앙 서버실 그림(학생이 고른 새 배경의 가운데 띠, 1774×529). 캐릭터 5명 + 센터장 클릭 영역은 `app.js`의 `CHARS` 좌표 |
| `public/t04-core.js` | **live와 replay가 함께 쓰는** 정규화·검증·일별 upsert·전일 대비·오류 분류 |
| `public/official-fixtures/` | 공식 공개 시험 자료 원본(계약 v2.0.0 / fixture 1.1.0). 수정 없음, `asset-manifest.json` SHA-256 17/17 일치 |
| `api/live.js` | 실제 조회 → 정규화 → 공용 저장소 upsert (`signal_id + record_date` 당 객체 1개) |
| `api/records.js` | 공용 일별 기록 조회, 기존 브라우저 원본(2026-12-08·09) 1회 복사·잠금 |
| `api/status.js` | 기존 v1.5 서비스 상태 프록시 (변경 없음) |
| `api/_store.js` | Vercel Blob(private) 저장. 토큰은 서버 환경변수에만 있음 |
| `tests/` | `node --test tests/*.test.js` — fixture 재생·저장 규칙 시험, `dev-server.js` 로컬 확인 서버 |

## 상단 카드에 쓰는 실제 값

| 카드 | 값 |
|---|---|
| 신규 이벤트 | Cloudflare 미해결 장애 수 (`incidents.length`) |
| 위험 이벤트 | 6곳 중 공식 상태가 지연·점검·장애인 서비스 수 |
| 고위험 알림 | 6곳 중 일부·중대 장애 서비스 수 |
| 조치 완료 | 미해결 장애 중 `monitoring`(조치 후 모니터링) 단계 건수 |
| 가용성 | 6곳 중 정상 서비스 비율 |
| 서비스 현황 | 정상 / 주의 서비스 수 |
| 운영자 | 실제 조회 신선도 (정상 운영 = fresh, 오래된 값 = stale) |

어제 대비는 하단 「데이터 출처 및 확인 근거」에 표시합니다.

## 저장 규칙

- 같은 `signal_id + record_date`(KST 날짜)에 여러 번 성공 → 같은 행 갱신(같은 record ID). 다음 날짜 성공 → 새 행.
- 실패(timeout · auth · rate_limit · offline · schema_error)는 저장값을 바꾸지 않고 `stale / error_code`만 표시.
- 화면의 어제 대비는 저장된 두 일별 값으로 다시 계산.
- 2026-12-08, 2026-12-09 기록은 v1.5 시절 브라우저(localStorage `soc-real-v1`)에 남은 실제 조회 원본만 값 그대로 복사해 잠근다. 실시간 조회는 이 두 날짜에 쓰지 않는다. 새 화면은 `soc-real-v1`을 읽기만 한다.
- 실험실(장애 시뮬레이션)은 공식 fixture 합성 값만 메모리에서 재생하며 실제 기록에 쓰지 않는다.

## 확인 방법

1. **어디로 가나요** — https://soc-board.vercel.app (새 시크릿 창, 로그인 없음)
2. **무엇을 하나요** — ① 위 「신규 이벤트」 카드(Cloudflare 미해결 장애 수) 값과 아래 「데이터 출처 및 확인 근거」를 본다 ② 실험실의 「느림」을 누른다 ③ 팝업의 「다시 시도」를 누른다
3. **통과 모습** — ① 값·단위(건)·출처·출처 시각·조회 시각·Asia/Seoul이 보이고 「▶ 수신 응답·정규화 값·화면값 대조」에서 세 값이 일치 ② `stale / timeout`, 마지막 정상값 105 + 오래된 값 표시, 행 1건 ③ `fresh / none`, 행 2건, 2026-08-25 새 행 1건, 120
4. **안 될 때** — 상단 「운영자 · 센터장」 카드가 「오래된 값」, 하단 상태에 `stale · 오류코드 — 마지막 정상값 유지`와 안내 문구가 보이고 값은 지워지지 않는다

## 로컬 실행

```
node --test tests/*.test.js
node tests/dev-server.js 4173   # 가짜 원천·가짜 저장소로 화면 확인
```
