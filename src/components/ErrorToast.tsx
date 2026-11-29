import { useEffect, useRef, useState } from 'react'
import { onError } from '../data/supabase'

/** 서버 작업이 실패했을 때 화면 아래에 잠깐 보이는 안내 */
export function ErrorToast() {
  const [message, setMessage] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () =>
      onError((m) => {
        setMessage(m)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setMessage(''), 4000)
      }),
    [],
  )

  if (!message) return null
  return (
    <div role="alert" className="error-toast">
      {message}
    </div>
  )
}
