'use strict';
// 2026-12-08, 2026-12-09 KST 일별 기록은 기존 브라우저(localStorage soc-real-v1)에 있던 실제 조회 원본만 들어갈 자리다.
// 실시간 조회는 이 두 날짜에 아무것도 쓰지 않는다(조작 방지). 원본 복사본은 잠금(locked) 상태로 저장되어 이후 덮어쓰지 않는다.
const RESERVED_DATES = Object.freeze(['2026-12-08', '2026-12-09']);
// 원본 가져오기는 새 버전 공개 이전에 기록된 행만, 정해진 기간 안에서만 받는다.
const IMPORT_FETCHED_BEFORE = '2026-12-09T06:00:00+09:00';
const IMPORT_OPEN_UNTIL = '2026-12-16T00:00:00+09:00';
const WRITE_THROTTLE_MS = 10 * 60 * 1000;
module.exports = { RESERVED_DATES, IMPORT_FETCHED_BEFORE, IMPORT_OPEN_UNTIL, WRITE_THROTTLE_MS };
