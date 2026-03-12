import { useState, useEffect } from 'react'

const MAX_GENERATIONS = 20
const GENERATIONS_KEY_PREFIX = 'spark-generations'

/** Returns true for any per-provider generations storage key. */
function isGenerationsKey(key: string) {
  return key === GENERATIONS_KEY_PREFIX || key.startsWith(`${GENERATIONS_KEY_PREFIX}-`)
}

export function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = localStorage.getItem(key)
      return item ? (JSON.parse(item) as T) : initialValue
    } catch {
      return initialValue
    }
  })

  // Re-read from localStorage whenever the key changes (e.g. provider switch)
  useEffect(() => {
    try {
      const item = localStorage.getItem(key)
      setStoredValue(item ? (JSON.parse(item) as T) : initialValue)
    } catch {
      setStoredValue(initialValue)
    }
  // initialValue is intentionally excluded — it is a stable default, not a reactive dep.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const setValue = (value: T | ((prev: T) => T)) => {
    try {
      const next = value instanceof Function ? value(storedValue) : value
      // Limit generations array size to avoid exceeding localStorage quota
      const toStore =
        isGenerationsKey(key) && Array.isArray(next)
          ? (next as unknown[]).slice(0, MAX_GENERATIONS)
          : next
      setStoredValue(toStore as T)
      localStorage.setItem(key, JSON.stringify(toStore))
    } catch (error) {
      console.error(`useLocalStorage: failed to write key "${key}"`, error)
    }
  }

  return [storedValue, setValue]
}
