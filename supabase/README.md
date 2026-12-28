# Supabase

모여라켓의 서버 쪽 코드입니다.

- `migrations/`: 데이터베이스 구조. 번호 순서대로 한 번씩 적용합니다.
  - `0001_init.sql`: 테이블, 가입 때 프로필 만들기, 읽기 권한(RLS)
  - `0002_functions.sql`: 쓰기 함수. 화면은 테이블을 직접 바꾸지 않고 이 함수들만 부릅니다
  - `0003_recurring.sql`: 정기 모임과 1분마다 도는 예약 작업
  - `0004_push.sql`: 알림. 알림 받을 기기, 보낼 알림 모으기(투표 시작, 마감 임박, 대기자 승급, 모임 전날, 모임 취소)
  - `0006_meeting_moved.sql`: 투표가 열린 모임의 일시를 바꾸면 회원에게 알리기
  - `0007_notes_comments.sql`: 모임의 공지와 댓글
  - `0008_share.sql`: 공유 미리보기. 로그인하지 않은 사람이 읽을 수 있는 모임 정보
  - `0009_recurring_rules.sql`: 정기 모임의 여러 요일, 3·4주마다, 매월 여러 주. 투표 시작을 모임 28일 전까지
  - `0010_canceled_played.sql`: 운영진의 모임 취소, 취소된 모임에서 그래도 쳤는지 답하기
- `functions/send-push/`: 모은 알림을 휴대폰으로 보내는 함수. 1분마다 도는 예약 작업이 보낼 알림이 있을 때 부른다.
  비밀 키(VAPID_PRIVATE_KEY)와 확인용 비밀 값(DISPATCH_SECRET)은 Supabase 비밀 저장소에만 있고, 확인용 비밀 값은 데이터베이스 vault에도 같은 값이 있다.
- `tests/push_test.sql`: 알림이 언제 누구에게 쌓이는지 시험한다.
- `tests/moved_test.sql`: 모임 일시를 바꿀 때 투표가 남는지, 누구에게 알림이 쌓이는지 시험한다.
- `tests/notes_test.sql`: 공지와 댓글을 누가 쓰고 지울 수 있는지 시험한다.
- `tests/canceled_test.sql`: 모임 취소와 되돌리기, 누가 언제 쳤는지 답할 수 있는지 시험한다.
- `tests/rules_test.sql`: 가짜 사용자 넷으로 규칙을 시험하고 끝에 모두 되돌립니다. 결과는 오류 메시지의 `RESULT`에 나옵니다.

순번과 대기, 게스트 자리 계산은 화면의 `src/data/roster.ts`와 같은 규칙을 따릅니다.
