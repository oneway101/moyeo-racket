/**
 * Supabase 연결 정보.
 * 공개용 키(publishable)라 앱에 넣어도 되는 값이다. 누가 무엇을 읽고 쓸 수 있는지는
 * 서버의 행 단위 보안(RLS)과 쓰기 함수가 정한다. 비밀 키(secret, service_role)는 절대 여기에 넣지 않는다.
 */
export const SUPABASE_URL = 'https://smxozbxvylyxdatfcorb.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_djevKpt3TPCa6qM1r55c-w_XQG-VKwQ'

/** 웹 푸시 공개 키(VAPID). 공개해도 되는 값이다. 짝이 되는 비밀 키는 Supabase 비밀 저장소에만 있다 */
export const VAPID_PUBLIC_KEY = 'BOnU_WA-RKM_eTw4SpZCBc2RsbmgaKwOqUaQGaVfht9z6Pcdt5h4q_zU5a_ARWcx1DDfU7Uqu5FhaqzdXvGwmfc'
