import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { appIconPath } from './icons'

const root = resolve(__dirname, '../..')
const resource = (name: string) => readFileSync(join(root, 'resources', name))

function pngInfo(png: Buffer) {
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  const idat: Buffer[] = []
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at)
    if (png.toString('ascii', at + 4, at + 8) === 'IDAT') {
      idat.push(png.subarray(at + 8, at + 8 + length))
    }
    at += length + 12
  }
  // Every PNG row filter leaves the very first pixel unchanged, after one filter byte.
  const firstPixel = inflateSync(Buffer.concat(idat)).subarray(1, 5)
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    rgba: png[24] === 8 && png[25] === 6,
    cornerAlpha: firstPixel[3]
  }
}

describe('app icons', () => {
  it('ships a 512px app icon with transparent corners', () => {
    expect(pngInfo(resource('icon.png'))).toEqual({
      width: 512,
      height: 512,
      rgba: true,
      cornerAlpha: 0
    })
  })

  it('ships a Windows icon with every size, all with transparent corners', () => {
    const ico = resource('icon.ico')
    const sizes: number[] = []
    for (let i = 0; i < ico.readUInt16LE(4); i++) {
      const entry = 6 + i * 16
      const offset = ico.readUInt32LE(entry + 12)
      const info = pngInfo(ico.subarray(offset, offset + ico.readUInt32LE(entry + 8)))
      expect(info).toMatchObject({ rgba: true, cornerAlpha: 0 })
      sizes.push(info.width)
    }
    expect(sizes.sort((a, b) => a - b)).toEqual([16, 24, 32, 48, 64, 128, 256])
  })

  it('ships tray icons at 16px and 32px', () => {
    expect(pngInfo(resource('trayTemplate.png'))).toMatchObject({ width: 16, height: 16 })
    expect(pngInfo(resource('trayTemplate@2x.png'))).toMatchObject({ width: 32, height: 32 })
  })

  it('uses the .ico on Windows and the .png elsewhere', () => {
    expect(appIconPath('res', 'win32')).toBe(join('res', 'icon.ico'))
    expect(appIconPath('res', 'darwin')).toBe(join('res', 'icon.png'))
    expect(appIconPath('res', 'linux')).toBe(join('res', 'icon.png'))
    expect(readFileSync(join(root, 'electron-builder.yml'), 'utf8')).toMatch(
      /^win:\r?\n\s+icon: resources\/icon\.ico/m
    )
  })
})
