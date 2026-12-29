(() => {
  'use strict'

  function tissue(canvas, g, tones, paths) {
    const { width, height, centers } = g
    canvas.width = Math.round(width * 2)
    canvas.height = Math.round(height * 2)
    const ctx = canvas.getContext('2d')
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    const unit = Math.min(width, height)
    const pitch = Math.max(14, Math.round(unit / 21))
    const gap = Math.min(3.4, Math.max(2, unit / 165))
    ctx.fillStyle = '#060d19'
    ctx.fillRect(0, 0, width, height)
    const tau = Math.PI * 2
    const stroke = (color, width) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
    function ring(r, color, width, from = 0, to = tau) {
      ctx.beginPath()
      ctx.arc(0, 0, r, from, to)
      stroke(color, width)
    }
    function disk(x, y, r, color) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, tau)
      ctx.fillStyle = color
      ctx.fill()
    }
    function dial(r, master, tone) {
      const steel = ctx.createLinearGradient(-r * .6, -r, r * .6, r)
      ;['#243950', '#bfd3df', '#617d94', '#1b3048', '#88a2b8', '#32465f']
        .forEach((color, i) => steel.addColorStop(i / 5, color))
      disk(0, 0, r * 1.24, '#050d19')
      ring(r * 1.23, '#36516c', .7)
      ring(r * .91, steel, r * .13)
      ring(r * .82, '#081524', r * .04)
      ring(r * .78, '#64849e', .75)
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * .66)
      glow.addColorStop(0, tone + '80')
      glow.addColorStop(.5, tone + '22')
      glow.addColorStop(1, tone + '00')
      disk(0, 0, r * .66, glow)
      ring(r * .445, tone + '62', .62)
      disk(0, 0, r * .096, tone)
      disk(0, 0, r * .043, '#f7fcff')
      for (let k = 0; k < 4; k++) {
        const t = k * Math.PI / 2
        ctx.beginPath()
        ctx.moveTo(Math.cos(t) * r * .26, Math.sin(t) * r * .26)
        ctx.lineTo(Math.cos(t) * r * .52, Math.sin(t) * r * .52)
        stroke(tone, .8)
      }
      const n = master ? 80 : 40
      for (let i = 0; i < n; i++) {
        const a = i * tau / n
        const x = Math.cos(a), y = Math.sin(a)
        const major = i % 5 === 0
        const inner = r * (major ? 1 : 1.075)
        ctx.beginPath()
        ctx.moveTo(x * inner, y * inner)
        ctx.lineTo(x * r * 1.15, y * r * 1.15)
        stroke(major ? '#aec9dd' : '#57738b', major ? 1 : .6)
      }
      for (let i = 0; i < 4; i++) {
        const a = i * tau / 4
        ring(r * .67, tone, 1.3, a + .09, a + 1.48)
        const x = r * .91 * Math.cos(a + tau / 8)
        const y = r * .91 * Math.sin(a + tau / 8)
        disk(x, y, r * .055, '#101b29')
        disk(x, y, r * .026, '#8196ab')
      }
    }

    ctx.save()
    ctx.translate(g.cx, g.cy)
    const grid = ctx.createRadialGradient(0, 0, 0, 0, 0, unit * .75)
    grid.addColorStop(0, '#142e45')
    grid.addColorStop(1, '#060d19')
    ctx.fillStyle = grid
    ctx.fillRect(-g.cx, -g.cy, width, height)
    for (let i = -Math.ceil(Math.max(width, height) / pitch); i * pitch <= Math.max(width, height); i++) {
      const d = i * pitch
      ctx.beginPath()
      ctx.moveTo(d, -g.cy)
      ctx.lineTo(d, height - g.cy)
      ctx.moveTo(-g.cx, d)
      ctx.lineTo(width - g.cx, d)
      stroke(i % 4 ? '#5c8fa021' : '#7da8be38', .6)
    }
    ctx.setLineDash([3, 5])
    for (const radius of [.25, .42]) ring(unit * radius, '#7ba8c14a', .65)
    ctx.restore()

    // Offset the sampled quadratic along its normal to keep all traces parallel.
    for (const { p, c, q } of paths) {
      const count = Math.max(12, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 5))
      const samples = []
      for (let i = 0; i <= count; i++) {
        const t = i / count, u = 1 - t
        const dx = u * (c.x - p.x) + t * (q.x - c.x)
        const dy = u * (c.y - p.y) + t * (q.y - c.y)
        const scale = gap / (Math.hypot(dx, dy) || 1)
        samples.push({
          x: u * u * p.x + 2 * u * t * c.x + t * t * q.x,
          y: u * u * p.y + 2 * u * t * c.y + t * t * q.y,
          nx: -dy * scale, ny: dx * scale
        })
      }
      for (const lane of [-1, 0, 1]) {
        ctx.beginPath()
        samples.forEach(({ x, y, nx, ny }, i) => {
          if (i) ctx.lineTo(x + nx * lane, y + ny * lane)
          else ctx.moveTo(x + nx * lane, y + ny * lane)
        })
        stroke(lane ? '#59809c9e' : '#91b6c9b0', lane ? .75 : 1)
      }
      const port = samples[Math.round(count * .65)]
      for (const k of [-1, 1]) {
        const x = port.x + k * port.nx, y = port.y + k * port.ny
        disk(x, y, gap * .64, '#759ab1')
        disk(x, y, gap * .36, '#06101c')
      }
    }

    centers.forEach(({ x, y }, i) => {
      ctx.save()
      ctx.translate(x, y)
      dial(Math.min(33, Math.max(18, unit * .078), g.size * .41) * (i ? .64 : 1), !i, tones[i] || '#81c2dc')
      ctx.restore()
    })
  }

  window.SwarmInstrument = Object.freeze({ tissue })
})();
