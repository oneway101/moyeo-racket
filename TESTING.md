# 시험

| 명령 | 무엇을 | 걸리는 시간 | 필요한 것 |
| --- | --- | --- | --- |
| `npm test` | 순번·대기·게스트 규칙(35개)과 정기 모임 반복 날짜(13개) | 몇 초 | 없음 |
| `npm run test:db` | 실제 데이터베이스의 권한과 쓰기 함수 30가지. 끝나면 모두 되돌림 | 몇 초 | Supabase 접근 토큰 |
| `npm run e2e` | 운영진 한 명과 회원 두 명이 실제 서버에서 쓰는 화면 흐름 19가지 | 2분쯤 | Supabase 접근 토큰 |

- GitHub에 코드를 올리면 `npm run lint`, `npm test`, `npm run build`가 자동으로 돌아갑니다(`.github/workflows/ci.yml`).
- 토큰은 `SUPABASE_ACCESS_TOKEN` 환경 변수로 넘깁니다. 화면 시험은 `e2e/README.md`를 보세요.
- 카카오 로그인 화면 자체는 자동으로 시험할 수 없어서, 실제 휴대폰에서 확인합니다.
