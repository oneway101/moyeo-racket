import { useEffect, useState } from 'react'

/** 경기장 전광판처럼 넘어가는 숫자. 값이 바뀔 때만 움직인다 */
export function FlapCount({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const [ticking, setTicking] = useState(false)

  useEffect(() => {
    if (value === shown) return
    setTicking(true)
    // 판이 옆으로 누워 보이지 않는 순간에 숫자를 바꾼다
    const swap = setTimeout(() => setShown(value), 200)
    return () => clearTimeout(swap)
  }, [value, shown])

  useEffect(() => {
    if (!ticking) return
    const stop = setTimeout(() => setTicking(false), 430)
    return () => clearTimeout(stop)
  }, [ticking])

  return (
    <>
      {[...String(shown)].map((digit, i) => (
        <span key={i} className={ticking ? 'flap flap--tick' : 'flap'}>{digit}</span>
      ))}
    </>
  )
}
