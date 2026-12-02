import type { UiLanguage } from '../shared/types'
import en from './i18n.en.json'

let current: UiLanguage = 'ru'

/** Вызывается из App при изменении настройки языка. */
export function setLanguage(lang: UiLanguage): void {
  current = lang === 'en' ? 'en' : 'ru'
  if (typeof document !== 'undefined') document.documentElement.lang = current
}

export function getLanguage(): UiLanguage {
  return current
}

/**
 * Переводит статичную строку интерфейса. Для русского языка возвращает оригинал,
 * для английского — значение из словаря. Неизвестные строки остаются как есть.
 */
export function t(text: string): string {
  if (current === 'ru') return text
  return (en as Record<string, string>)[text] ?? text
}

/** Тег для шаблонных строк с подстановками: переводитстатичные части. */
export function tf(strings: TemplateStringsArray, ...values: unknown[]): string {
  let out = ''
  for (let i = 0; i < strings.length; i++) {
    out += t(strings[i])
    if (i < values.length) out += String(values[i])
  }
  return out
}
