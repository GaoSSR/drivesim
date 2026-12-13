// Coordinates in metres. Heading is measured clockwise from north (-Z).
export const mod = (x, n) => ((x % n) + n) % n
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
export const signalOn = (t, start=0) => mod(t-start, .72) < .38

export function local(p, lateral = 0, forward = 0) {
  const c = Math.cos(p.h), s = Math.sin(p.h)
  return { x: p.x + c * lateral + s * forward, z: p.z + s * lateral - c * forward, h: p.h }
}

export function rotate(p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return { x: p.x * c - p.z * s, z: p.x * s + p.z * c, h: p.h + angle }
}

// Four straights joined tangentially by circular arcs. Offset lanes share the same station.
export function loop(half, radius, turn) {
  const straight = 2 * half
  const quarter = straight + Math.PI * radius / 2
  function at(distance, offset = 0) {
    const side = Math.floor(distance / quarter)
    const along = mod(distance, quarter)
    const a = Math.max(0, along - straight) / radius
    return rotate(local({
      x: -turn * (half + radius * Math.cos(a)),
      z: half - Math.min(along, straight) - radius * Math.sin(a),
      h: turn * a
    }, offset), side * turn * Math.PI / 2)
  }
  function convert(distance, offset, inverse) {
    const factor=1-turn*offset/radius
    const sourceQuarter=inverse ? straight+(quarter-straight)*factor : quarter
    const destQuarter=inverse ? quarter : straight+(quarter-straight)*factor
    const along=mod(distance,sourceQuarter)
    return Math.floor(distance/sourceQuarter)*destQuarter + Math.min(straight,along)
      + Math.max(0,along-straight)*(inverse?1/factor:factor)
  }
  return { at, half, radius, straight, quarter, length: quarter * 4,
    laneDistance:(s,x)=>convert(s,x,false),station:(d,x)=>convert(d,x,true) }
}

export const express = loop(30, 57, 1)
export const city = loop(31, 14, -1)
export const block = city.half + city.radius - 2

// Rear axle path with zero slope at both ends and zero curvature at the
// destination. Non-zero initial curvature lets steering build at low speed.
export function launchPath(move,s){
  const length=20
  const u=clamp((s-move.startS)/length,0,1)
  const delta=move.to-move.from
  const x=move.from+delta*u*u*(6-8*u+3*u*u)
  const slope=delta*12*u*(1-u)**2/length
  const curvature=delta*12*(1-u)*(1-3*u)/(length**2*(1+slope*slope)**1.5)
  return {x,heading:Math.atan(slope),curvature}
}
