import { useState } from 'react'

const MAX_GENERATIONS = 20

export function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = localStorage.getItem(key)
      return item ? (JSON.parse(item) as T) : initialValue
    } catch {
      return initialValue
    }
  })

  const setValue = (value: T | ((prev: T) => T)) => {
    try {
      const next = value instanceof Function ? value(storedValue) : value
      // Limit generations array size to avoid exceeding localStorage quota
      const toStore =
        key === 'spark-generations' && Array.isArray(next)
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
