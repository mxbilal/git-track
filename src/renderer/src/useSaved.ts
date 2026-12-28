import { useState } from 'react'

/** A choice about how lists look, remembered on this computer. */
export function useSaved<T extends string>(name: string, first: T, allowed?: readonly T[]): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(name) as T | null
    return saved !== null && (!allowed || allowed.includes(saved)) ? saved : first
  })
  return [value, (next) => {
    localStorage.setItem(name, next)
    setValue(next)
  }]
}
