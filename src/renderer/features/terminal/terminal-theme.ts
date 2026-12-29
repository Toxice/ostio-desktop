import type { ITheme } from '@xterm/xterm'

// Exact terminal palette from Design 1.4.
// This file and tokens.css are the only two files allowed to contain hex colors.
const DARK_THEME: ITheme = {
  background: '#101211',
  foreground: '#EDF0EE',
  cursor: '#EDF0EE',
  cursorAccent: '#101211',
  selectionBackground: '#2D3230',
  black: '#2D3230',
  brightBlack: '#8B948F',
  red: '#FF7F5C',
  brightRed: '#FF9E82',
  green: '#62C08A',
  brightGreen: '#86D6A6',
  yellow: '#D6C565',
  brightYellow: '#E8DA88',
  blue: '#7FA8EE',
  brightBlue: '#A3C1F5',
  magenta: '#C79BE0',
  brightMagenta: '#DAB8EC',
  cyan: '#62C3C0',
  brightCyan: '#8ADAD7',
  white: '#D3D9D5',
  brightWhite: '#EDF0EE'
}

const LIGHT_THEME: ITheme = {
  background: '#FAFBFA',
  foreground: '#171B19',
  cursor: '#171B19',
  cursorAccent: '#FAFBFA',
  selectionBackground: '#D9E0DB',
  black: '#171B19',
  brightBlack: '#434B47',
  red: '#AB3411',
  brightRed: '#BF3F18',
  green: '#1D7044',
  brightGreen: '#22784B',
  yellow: '#6B5D00',
  brightYellow: '#746500',
  blue: '#2F55A8',
  brightBlue: '#3A63BC',
  magenta: '#7D3C98',
  brightMagenta: '#8C4BA8',
  cyan: '#0F696B',
  brightCyan: '#14726F',
  white: '#59625D',
  brightWhite: '#2A312D'
}

export function terminalTheme(theme: 'dark' | 'light'): ITheme {
  return theme === 'light' ? { ...LIGHT_THEME } : { ...DARK_THEME }
}
