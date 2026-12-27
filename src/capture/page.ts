// Gets a photo of a book page ready to read: evens out the light, straightens lines that slope or curve toward the
// spine, and keeps the page's own column of text. All of it is arithmetic on grey pixels, so it runs on the device.

export type Grey = { pixels: Uint8ClampedArray; width: number; height: number }

const clamp = (value: number, low: number, high: number) => value < low ? low : value > high ? high : value

// Divides each pixel by the brightness of the paper around it, so shadows and dim corners turn white and only the ink
// stays dark. The paper is the brightest tone in each small cell, or near it, smoothed between cells.
export function evenLight({ pixels, width, height }: Grey): Grey {
  const cell = Math.max(8, Math.round(Math.max(width, height) / 90))
  const columns = Math.ceil(width / cell), rows = Math.ceil(height / cell)
  let paper = new Float32Array(columns * rows)
  const histogram = new Uint32Array(256)
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    histogram.fill(0)
    let count = 0
    for (let y = row * cell; y < Math.min(height, (row + 1) * cell); y++) for (let x = column * cell; x < Math.min(width, (column + 1) * cell); x++) {
      histogram[pixels[y * width + x]]++
      count++
    }
    let value = 255
    for (let left = count * 0.1; value > 0 && (left -= histogram[value]) > 0;) value--
    paper[row * columns + column] = value
  }
  // A cell inside a large letter has no paper in it, so each takes the brightest nearby, then they're blended.
  const spread = (from: Float32Array, reach: number, pick: (near: number[]) => number) => {
    const to = new Float32Array(from.length)
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const near: number[] = []
      for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) for (let x = Math.max(0, column - reach); x <= Math.min(columns - 1, column + reach); x++) near.push(from[y * columns + x])
      to[row * columns + column] = pick(near)
    }
    return to
  }
  paper = spread(paper, 1, near => Math.max(...near))
  paper = spread(paper, 1, near => near.reduce((sum, value) => sum + value, 0) / near.length)

  const even = new Uint8ClampedArray(pixels.length)
  for (let y = 0; y < height; y++) {
    const v = clamp((y + 0.5) / cell - 0.5, 0, rows - 1), row = Math.min(rows - 1, Math.floor(v)), below = Math.min(rows - 1, row + 1), fy = v - row
    for (let x = 0; x < width; x++) {
      const u = clamp((x + 0.5) / cell - 0.5, 0, columns - 1), column = Math.floor(u), right = Math.min(columns - 1, column + 1), fx = u - column
      const light = (paper[row * columns + column] * (1 - fx) + paper[row * columns + right] * fx) * (1 - fy)
        + (paper[below * columns + column] * (1 - fx) + paper[below * columns + right] * fx) * fy
      // Paper grain and print showing through from the other side are within a tenth of the paper's tone.
      even[y * width + x] = clamp((pixels[y * width + x] / Math.max(8, light) - 0.25) / 0.65, 0, 1) * 255
    }
  }
  return { pixels: even, width, height }
}

// How the lines of text run: the slope at each point of a coarse grid, and how far apart lines are.
export type Lines = { slopes: Float32Array; strips: number; bands: number; pitch: number }

// Cuts the page into upright strips and finds how far the lines step up or down from one strip to the next, by sliding
// the pattern of dark and light rows until it matches. The steps are then smoothed into one gentle surface.
export function findLines(page: Grey): Lines {
  const scale = Math.max(1, Math.max(page.width, page.height) / 1200)
  const width = Math.floor(page.width / scale), height = Math.floor(page.height / scale)
  const strips = 32, bands = 14, strip = width / strips
  const ink = Array.from({ length: strips }, () => new Float32Array(height))
  for (let y = 0; y < page.height; y++) {
    const row = Math.min(height - 1, Math.floor(y / scale))
    for (let x = 0; x < page.width; x++) ink[Math.min(strips - 1, Math.floor(x / scale / strip))][row] += 255 - page.pixels[y * page.width + x]
  }
  const pitch = linePitch(ink, height, letterHeight(page) / scale)
  // Only the lines' rhythm matters, so what's darker than its surroundings over several rows is taken out.
  const rhythm = ink.map(profile => lessMean(profile, Math.round(pitch)))

  const half = Math.round(Math.max(pitch * 2.2, height / bands)), limit = Math.ceil(strip * 0.4)
  const measured = new Float32Array(strips * bands), trust = new Float32Array(strips * bands)
  const power = rhythm.map(profile => profile.reduce((sum, value) => sum + value * value, 0) / height).sort((a, b) => a - b)[Math.floor(strips / 2)] || 1
  for (let i = 0; i < strips - 1; i++) for (let band = 0; band < bands; band++) {
    const middle = (band + 0.5) * height / bands
    let best = -1, at = 0, energy = 0
    const scores: number[] = []
    for (let step = -limit; step <= limit; step++) {
      let cross = 0, a = 0, b = 0
      for (let y = Math.max(limit, Math.round(middle - half)); y < Math.min(height - limit, middle + half); y++) {
        const p = rhythm[i][y], q = rhythm[i + 1][y + step]
        cross += p * q; a += p * p; b += q * q
      }
      const score = cross / (Math.sqrt(a * b) || 1)
      scores.push(score)
      if (score > best) { best = score; at = step; energy = Math.sqrt(a * b) / (2 * half) }
    }
    const before = scores[at + limit - 1], after = scores[at + limit + 1]
    const part = before !== undefined && after !== undefined && before + after < 2 * best ? (before - after) / (2 * (before + after - 2 * best)) : 0
    const place = band * strips + i
    measured[place] = (at + part) / strip
    trust[place] = Math.max(0, best - 0.45) * Math.min(1, energy / power) * (Math.abs(at) === limit ? 0 : 1)
  }

  let slopes = new Float32Array(strips * bands)
  const weight = trust.reduce((sum, value) => sum + value, 0)
  if (weight < 0.5) return { slopes, strips, bands, pitch: pitch * scale }
  slopes.fill(measured.reduce((sum, value, i) => sum + value * trust[i], 0) / weight)
  // Two rounds: the second trusts steps that disagree with the surface less, such as those across a picture.
  for (const doubt of [false, true]) {
    const sure = trust.map((value, i) => doubt ? value / (1 + ((measured[i] - slopes[i]) / 0.03) ** 2) : value)
    for (let round = 0; round < 300; round++) {
      const next = new Float32Array(slopes.length)
      for (let band = 0; band < bands; band++) for (let i = 0; i < strips; i++) {
        const place = band * strips + i
        let sum = sure[place] * measured[place], total = sure[place]
        const pull = (x: number, y: number, by: number) => {
          if (x >= 0 && x < strips && y >= 0 && y < bands) { sum += slopes[y * strips + x] * by; total += by }
        }
        pull(i - 1, band, 0.15); pull(i + 1, band, 0.15); pull(i, band - 1, 0.15); pull(i, band + 1, 0.15)
        next[place] = sum / total
      }
      slopes = next
    }
  }
  return { slopes, strips, bands, pitch: pitch * scale }
}

function lessMean(profile: Float32Array, reach: number) {
  const sums = new Float64Array(profile.length + 1)
  profile.forEach((value, i) => { sums[i + 1] = sums[i] + value })
  return profile.map((value, i) => {
    const from = Math.max(0, i - reach), to = Math.min(profile.length, i + reach + 1)
    return value - (sums[to] - sums[from]) / (to - from)
  })
}

// The usual height of a mark on the page, which is that of a small letter such as an e.
function letterHeight(page: Grey) {
  const dark = page.pixels.reduce((set, value, i) => { if (value < 128) set[i] = 1; return set }, new Uint8Array(page.pixels.length))
  const heights = groupsOf(dark, page.width, page.height).groups.map(group => group.bottom - group.top + 1).filter(size => size > 5).sort((a, b) => a - b)
  return heights[heights.length >> 1] ?? 0
}

// The distance between lines: the shift at which most strips' rows match themselves again. A line is roughly three small
// letters high, which settles it when there are too few lines to compare.
function linePitch(ink: Float32Array[], height: number, letter: number) {
  const expected = letter ? letter * 2.9 : height / 30
  const least = Math.max(4, Math.floor(expected * 0.6)), most = Math.min(Math.floor(height / 2), Math.ceil(expected * 2.2))
  const totals = new Float32Array(Math.max(0, most + 1))
  for (const profile of ink) {
    const rows = lessMean(profile, Math.round(expected * 1.5))
    const self = rows.reduce((sum, value) => sum + value * value, 0) || 1
    for (let shift = least; shift <= most; shift++) {
      let sum = 0
      for (let y = 0; y + shift < height; y++) sum += rows[y] * rows[y + shift]
      totals[shift] += sum / self * height / (height - shift)
    }
  }
  const top = Math.max(0, ...totals.subarray(least))
  // The first clear peak; later ones are two lines apart, three, and so on.
  for (let shift = least + 1; shift < most; shift++) if (totals[shift] > top * 0.4 && totals[shift] >= totals[shift - 1] && totals[shift] >= totals[shift + 1]) return shift
  return expected
}

// The height lines should have for the reader: its letters are clearest at about this many pixels from line to line.
const readingPitch = 52

// Redraws the page with its lines level and at a size that reads well. `inside` marks, for each row, where the row
// leaves the photo, so a line cut off by the photo's edge can be told apart from a whole one.
export function straighten(page: Grey, { slopes, strips, bands, pitch }: Lines, maxPixels = 9_000_000): Grey & { inside: Uint8Array } {
  let scale = clamp(readingPitch / pitch, 0.5, 2.5)
  scale = Math.min(scale, Math.sqrt(maxPixels / (page.width * page.height)))
  const slopeAt = (x: number, y: number) => {
    const u = clamp(x / page.width * strips - 1, 0, strips - 1), v = clamp(y / page.height * bands - 0.5, 0, bands - 1)
    const i = Math.min(strips - 2, Math.floor(u)), j = Math.min(bands - 2, Math.floor(v)), fx = u - i, fy = v - j
    return (slopes[j * strips + i] * (1 - fx) + slopes[j * strips + i + 1] * fx) * (1 - fy) + (slopes[(j + 1) * strips + i] * (1 - fx) + slopes[(j + 1) * strips + i + 1] * fx) * fy
  }
  // Follows a line from the middle of the page out to both sides, a small step at a time.
  const steps = 64, step = page.width / steps, middle = steps / 2
  const follow = (start: number) => {
    const line = new Float32Array(steps + 1)
    line[middle] = start
    for (let i = middle; i < steps; i++) line[i + 1] = line[i] + step * slopeAt((i + 0.5) * step, line[i])
    for (let i = middle; i > 0; i--) line[i - 1] = line[i] - step * slopeAt((i - 0.5) * step, line[i])
    return line
  }
  // Starts high enough, and ends low enough, to take in lines that slope into the photo from above or below.
  let first = 0, last = page.height
  while (first > -page.height / 3 && Math.max(...follow(first)) > 0) first -= pitch / 2
  while (last < page.height * 4 / 3 && Math.min(...follow(last)) < page.height) last += pitch / 2

  const width = Math.round(page.width * scale), height = Math.round((last - first) * scale)
  const pixels = new Uint8ClampedArray(width * height).fill(255), inside = new Uint8Array(width * height)
  // Lines are followed every few rows and blended between, since neighbouring rows run alike.
  const every = 8
  let above = follow(first), below = above
  for (let row = 0; row < height; row++) {
    if (row % every === 0) { above = row ? below : above; below = follow(first + (row + every) / scale) }
    const mix = row % every / every
    for (let column = 0; column < width; column++) {
      const x = Math.min(page.width - 1.001, column / scale), u = x / step, i = Math.min(steps - 1, Math.floor(u)), f = u - i
      const y = (above[i] * (1 - f) + above[i + 1] * f) * (1 - mix) + (below[i] * (1 - f) + below[i + 1] * f) * mix
      if (y < 0 || y >= page.height - 1) continue
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, at = y0 * page.width + x0
      const place = row * width + column
      pixels[place] = (page.pixels[at] * (1 - fx) + page.pixels[at + 1] * fx) * (1 - fy) + (page.pixels[at + page.width] * (1 - fx) + page.pixels[at + page.width + 1] * fx) * fy
      inside[place] = 1
    }
  }
  return { pixels, width, height, inside }
}

// Marks each connected group of set cells with a number from 1, and measures it.
type Group = { left: number; right: number; top: number; bottom: number; size: number }
function groupsOf(set: Uint8Array, width: number, height: number) {
  const labels = new Int32Array(set.length), groups: Group[] = [], stack: number[] = []
  for (let start = 0; start < set.length; start++) {
    if (!set[start] || labels[start]) continue
    const group: Group = { left: width, right: 0, top: height, bottom: 0, size: 0 }
    groups.push(group)
    labels[start] = groups.length
    stack.push(start)
    while (stack.length) {
      const at = stack.pop()!, x = at % width, y = (at - x) / width
      group.size++
      if (x < group.left) group.left = x
      if (x > group.right) group.right = x
      if (y < group.top) group.top = y
      if (y > group.bottom) group.bottom = y
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, y > 0 ? at - width : -1, y < height - 1 ? at + width : -1]) {
        if (next >= 0 && set[next] && !labels[next]) { labels[next] = groups.length; stack.push(next) }
      }
    }
  }
  return { labels, groups }
}

// Whites out what isn't this page's text: the desk, the shadow in the spine, and the sliver of the facing page that the
// photo's edge cuts through. A facing page that's wholly in the photo stays, and
// then the answer is true: there are columns to read one after the other. `pitch` is the distance between lines.
export function keepPage(page: Grey, pitch: number) {
  const { width, height, pixels } = page
  // Anything joined up and much taller than a line is a shadow, an edge or a picture, not letters.
  const half = 2, w = Math.ceil(width / half), h = Math.ceil(height / half), dark = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dark[y * w + x] = pixels[y * half * width + x * half] < 150 ? 1 : 0
  const marks = groupsOf(dark, w, h)
  const tall = marks.groups.map(group => (group.bottom - group.top) * half > pitch * 3.5)
  const erase = (cells: Uint8Array, columns: number, size: number) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (cells[Math.floor(y / size) * columns + Math.floor(x / size)]) pixels[y * width + x] = 255
  }
  const notText = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const label = marks.labels[y * w + x]
    if (!label) continue
    if (!tall[label - 1]) continue
    dark[y * w + x] = 0
    // Its soft edge goes too.
    for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) notText[v * w + u] = 1
  }
  erase(notText, w, half)

  // Joins letters into words, lines and columns by filling gaps smaller than the space between columns.
  const cell = Math.max(2, Math.round(pitch / 8)), columns = Math.ceil(width / cell), rows = Math.ceil(height / cell)
  const joined = new Uint8Array(columns * rows)
  const ink = new Uint8Array(columns * rows)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dark[y * w + x]) ink[Math.floor(y * half / cell) * columns + Math.floor(x * half / cell)] = 1
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) if (ink[y * columns + x]) {
    for (let v = Math.max(0, y - 5); v <= Math.min(rows - 1, y + 5); v++) for (let u = Math.max(0, x - 3); u <= Math.min(columns - 1, x + 3); u++) joined[v * columns + u] = 1
  }
  const areas = groupsOf(joined, columns, rows)
  if (!areas.groups.length) return false
  const main = areas.groups.reduce((best, group) => group.size > best.size ? group : best)
  const drop = areas.groups.map(group => {
    const middle = (group.left + group.right) / 2, atEdge = group.left < 8 || group.right > columns - 9
    const beside = middle < main.left || middle > main.right, narrow = group.right - group.left < (main.right - main.left) * 0.35
    return group !== main && (atEdge ? beside || narrow : beside && group.size < main.size * 0.1)
  })
  // Grey remains of shadows, the desk and print from the other side aren't near any real ink, so they go as well.
  erase(joined.map((_, i) => areas.labels[i] && !drop[areas.labels[i] - 1] ? 0 : 1), columns, cell)
  return areas.groups.some((group, i) => !drop[i] && group.size > main.size * 0.3 && (group.left > main.right || group.right < main.left))
}

// Light text on a dark screen is turned into dark text on white, which the steps above expect.
export function darkOnLight(page: Grey): Grey {
  const { pixels, width, height } = page, cell = 48
  let light = 0, inverted = 0
  for (let top = 0; top + cell <= height; top += cell) for (let left = 0; left + cell <= width; left += cell) {
    const seen: number[] = []
    for (let y = top; y < top + cell; y += 3) for (let x = left; x < left + cell; x += 3) seen.push(pixels[y * width + x])
    seen.sort((a, b) => a - b)
    const low = seen[4], middle = seen[seen.length >> 1], high = seen[seen.length - 5]
    if (high - low < 60) continue
    if (middle - low > high - middle) light++; else inverted++
  }
  return inverted > light * 2 ? { ...page, pixels: pixels.map(value => 255 - value) } : page
}

// Lets the screen update between steps, so the progress bar doesn't freeze on a slower phone.
const breathe = () => new Promise(resolve => setTimeout(resolve))

// Everything above in order. `cut` tells whether part of a box lies outside the photo, so its text is incomplete.
export async function preparePage(photo: Grey) {
  const even = evenLight(darkOnLight(photo))
  await breathe()
  const lines = findLines(even)
  await breathe()
  const page = straighten(even, lines)
  await breathe()
  const columns = keepPage(page, lines.pitch * page.width / photo.width)
  const cut = (box: { x0: number; y0: number; x1: number; y1: number }) => {
    const top = Math.max(0, Math.floor(box.y0) - 2), bottom = Math.min(page.height - 1, Math.ceil(box.y1) + 2)
    for (let x = Math.max(0, box.x0); x <= Math.min(page.width - 1, box.x1); x += 2) if (!page.inside[top * page.width + x] || !page.inside[bottom * page.width + x]) return true
    return false
  }
  return { ...page, cut, columns }
}
