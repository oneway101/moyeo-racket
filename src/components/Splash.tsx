/** 불러오는 동안 보이는 화면 */
export function Splash() {
  return (
    <div className="splash" role="status" aria-label="불러오는 중">
      <div className="spinner" />
      <span>불러오는 중…</span>
    </div>
  )
}
