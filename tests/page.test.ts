import { describe, expect, it } from 'vitest'
import { darkOnLight, evenLight, findLines, keepPage, straighten, type Grey } from '../src/capture/page'

const width = 900, height = 700, pitch = 40

// A made-up page: rows of letter-sized marks, 40 pixels apart, with `drop` moving each column of pixels up or down.
function page({ drop = () => 0, light = () => 1, left = 80, right = 820 }: { drop?: (x: number) => number; light?: (x: number, y: number) => number; left?: number; right?: number } = {}): Grey {
  const pixels = new Uint8ClampedArray(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const row = y - drop(x), at = ((row % pitch) + pitch) % pitch, line = Math.floor(row / pitch)
    const ink = line >= 1 && line <= 14 && at < 14 && x >= left && x < right && x % 12 < 7 && (x + line * 31) % 90 > 14
    pixels[y * width + x] = (ink ? 40 : 230) * light(x, y)
  }
  return { pixels, width, height }
}
const at = ({ pixels, width }: Grey, x: number, y: number) => pixels[Math.round(y) * width + Math.round(x)]
// How sharply rows alternate between ink and paper across the page: high only when lines are level.
function contrast({ pixels, width, height }: Grey) {
  const rows = Array.from({ length: height }, (_, y) => {
    let sum = 0
    for (let x = 0; x < width; x++) sum += 255 - pixels[y * width + x]
    return sum / width
  })
  const mean = rows.reduce((sum, value) => sum + value, 0) / height
  return Math.sqrt(rows.reduce((sum, value) => sum + (value - mean) ** 2, 0) / height) / mean
}

describe('photo of a page', () => {
  it('turns shaded paper white and keeps the ink dark', () => {
    const even = evenLight(page({ light: x => 0.35 + 0.65 * x / width }))
    expect(at(even, 40, 20)).toBeGreaterThan(240)
    expect(at(even, 860, 20)).toBeGreaterThan(240)
    expect(at(even, 98, 45)).toBeLessThan(60)
    expect(at(even, 794, 45)).toBeLessThan(60)
  })

  it('levels lines that slope and curve', () => {
    const curved = evenLight(page({ drop: x => 60 * Math.exp(-x / 250) - 0.03 * x }))
    const lines = findLines(curved)
    expect(lines.pitch).toBeGreaterThan(pitch * 0.9)
    expect(lines.pitch).toBeLessThan(pitch * 1.1)
    const level = contrast(evenLight(page()))
    expect(contrast(curved)).toBeLessThan(level * 0.75)
    expect(contrast(straighten(curved, lines))).toBeGreaterThan(level * 0.8)
  })

  it('leaves level lines level, and a blank photo blank', () => {
    const flat = evenLight(page()), { slopes } = findLines(flat)
    expect(Math.max(...slopes.map(Math.abs))).toBeLessThan(0.005)
    const blank = evenLight({ pixels: new Uint8ClampedArray(width * height).fill(120), width, height })
    expect(straighten(blank, findLines(blank)).pixels.every(value => value > 250)).toBe(true)
  })

  it('marks where a straightened row leaves the photo', () => {
    const sloped = evenLight(page({ drop: x => x * 0.08 }))
    const { inside, width: wide, height: tall } = straighten(sloped, findLines(sloped))
    const rows = Array.from({ length: tall }, (_, y) => [inside[y * wide], inside[y * wide + wide - 2]])
    expect(rows.some(([start, end]) => start !== end)).toBe(true)
    expect(rows.some(([start, end]) => start && end)).toBe(true)
  })

  it('drops the facing page and the desk but keeps the page', () => {
    const photo = page({ left: 200 })
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (x < 60 && y % pitch < 14 && x % 12 < 7) photo.pixels[y * width + x] = 40
      if (x > 870) photo.pixels[y * width + x] = 20
    }
    expect(keepPage(photo, pitch)).toBe(false)
    const ink = (from: number, to: number) => photo.pixels.filter((value, i) => i % width >= from && i % width < to && value < 128).length
    expect(ink(0, 100)).toBe(0)
    expect(ink(850, width)).toBe(0)
    expect(ink(200, 820)).toBeGreaterThan(10_000)
  })

  it('keeps two whole pages side by side and says so', () => {
    const photo = page()
    for (let y = 0; y < height; y++) for (let x = 410; x < 490; x++) photo.pixels[y * width + x] = 230
    expect(keepPage(photo, pitch)).toBe(true)
  })

  it('turns light text on a dark screen the other way round, and only that', () => {
    const paper = page()
    expect(darkOnLight(paper)).toBe(paper)
    const screen = { ...paper, pixels: paper.pixels.map(value => 255 - value) }
    expect(darkOnLight(screen).pixels).toEqual(paper.pixels)
  })
})
