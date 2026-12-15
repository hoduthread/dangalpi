import { useEffect, useState } from 'react'

export function useNow(running: boolean) {
  const [, tick] = useState(0)
  useEffect(() => {
    const interval = window.setInterval(() => tick((n) => n + 1), running ? 1000 : 30000)
    return () => window.clearInterval(interval)
  }, [running])
  return Date.now()
}
