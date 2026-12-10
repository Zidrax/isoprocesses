import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Process = 'isothermal' | 'isobaric' | 'isochoric' | 'adiabatic'
type GasId = 'helium' | 'nitrogen' | 'carbon_dioxide' | 'water_vapor'
type Gas = { id: GasId; name: string; symbol: string; a: number; b: number; cv: number; molarMass: number; color: string }
type State = { progress: number; temperature: number; volume: number; pressure: number; idealPressure: number; internalEnergy: number; work: number; heat: number; rmsSpeed: number }
type Result = { process: Process; gas: Gas; initial: State; final: State; states: State[]; target: number; explanation: string }
const R = 8.31446261815324

const gasFallback: Gas[] = [
  { id: 'helium', name: 'Гелий', symbol: 'He', a: 0.00346, b: 23.7e-6, cv: 1.5 * R, molarMass: 0.0040026, color: '#b795ff' },
  { id: 'nitrogen', name: 'Азот', symbol: 'N₂', a: 0.137, b: 38.7e-6, cv: 2.5 * R, molarMass: 0.0280134, color: '#73c7ff' },
  { id: 'carbon_dioxide', name: 'Углекислый газ', symbol: 'CO₂', a: 0.364, b: 42.7e-6, cv: 3.5 * R, molarMass: 0.0440095, color: '#ffa66c' },
  { id: 'water_vapor', name: 'Водяной пар', symbol: 'H₂O', a: 0.5531, b: 30.5e-6, cv: 3 * R, molarMass: 0.01801528, color: '#e4786d' },
]

const processes: Record<Process, { title: string; symbol: string; targetLabel: string; targetUnit: string }> = {
  isothermal: { title: 'Изотермический', symbol: 'T = const', targetLabel: 'Конечный объём', targetUnit: 'л' },
  isobaric: { title: 'Изобарный', symbol: 'P = const', targetLabel: 'Конечная температура', targetUnit: 'К' },
  isochoric: { title: 'Изохорный', symbol: 'V = const', targetLabel: 'Конечная температура', targetUnit: 'К' },
  adiabatic: { title: 'Адиабатический', symbol: 'Q = 0', targetLabel: 'Конечный объём', targetUnit: 'л' },
}

const order: Process[] = ['isothermal', 'isobaric', 'isochoric', 'adiabatic']
const format = (value: number, digits = 1) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value)
const signed = (value: number, digits = 1) => `${value > 0 ? '+' : ''}${format(value, digits)}`
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    play: <path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none" />,
    pause: <><path d="M8 5v14M16 5v14" strokeWidth="3" /></>,
    reset: <><path d="M3 11a9 9 0 1 1 2.5 6.2" /><path d="M3 4v7h7" /></>,
    thermometer: <><path d="M14 14.8V5a3 3 0 0 0-6 0v9.8a5 5 0 1 0 6 0Z" /><path d="M11 10v8" /></>,
    cube: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h16M9 4v16" /></>,
    gauge: <><path d="M4 18a9 9 0 1 1 16 0H4Z" /><path d="m12 15 4-5" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Slider({ label, value, min, max, step, unit, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (value: number) => void; hint?: string }) {
  const percentage = ((value - min) / (max - min)) * 100
  return <div className="slider-field">
    <div className="slider-heading"><label>{label}</label><span className="slider-value">{format(value, step < 1 ? 2 : 0)} <small>{unit}</small></span></div>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} style={{ '--percent': `${percentage}%` } as React.CSSProperties} aria-label={label} />
    <div className="slider-ends"><span>{format(min, step < 1 ? 1 : 0)} {unit}</span><span>{hint || `${format(max, step < 1 ? 1 : 0)} ${unit}`}</span></div>
  </div>
}

type Particle = { x: number; y: number; vx: number; vy: number; angle: number; speedFactor: number }

function MolecularChamber({ state, gas, volumeRange, moles }: { state: State | null; gas: Gas; volumeRange: [number, number]; moles: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const stateRef = useRef(state)
  const gasRef = useRef(gas)
  const molesRef = useRef(moles)
  const volumeRangeRef = useRef(volumeRange)
  stateRef.current = state
  gasRef.current = gas
  molesRef.current = moles
  volumeRangeRef.current = volumeRange

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    let width = 0
    let height = 0
    let id = 0
    let previousRight = 0
    const makeParticle = (): Particle => {
      const angle = Math.random() * Math.PI * 2
      return {
        x: 30 + Math.random() * Math.max(100, width * .54),
        y: 30 + Math.random() * Math.max(100, height - 60),
        vx: Math.cos(angle),
        vy: Math.sin(angle),
        angle,
        speedFactor: .75 + Math.random() * .5,
      }
    }
    const seed = () => {
      particlesRef.current = Array.from({ length: Math.round(20 + 60 * molesRef.current) }, makeParticle)
    }
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = rect.width
      height = rect.height
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!particlesRef.current.length) seed()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    const draw = () => {
      const current = stateRef.current
      const species = gasRef.current.id
      const volume = current?.volume || 10
      const rmsSpeed = current?.rmsSpeed ?? Math.sqrt(3 * R * 300 / gasRef.current.molarMass)
      const pixelSpeed = clamp(rmsSpeed / 300, .8, 6.5)
      const [minVolume, maxVolume] = volumeRangeRef.current
      const span = maxVolume - minVolume
      const gasWidth = width * (span < .01 ? .62 : .38 + clamp((volume - minVolume) / span, 0, 1) * .46)
      const left = 20
      const top = 23
      const bottom = height - 22
      const right = gasWidth
      if (previousRight > left + 22 && Math.abs(right - previousRight) > .01) {
        const scale = (right - left - 20) / (previousRight - left - 20)
        for (const particle of particlesRef.current) particle.x = left + 10 + (particle.x - left - 10) * scale
      }
      previousRight = right
      context.clearRect(0, 0, width, height)
      const chamber = context.createLinearGradient(0, top, right, bottom)
      chamber.addColorStop(0, '#19233c')
      chamber.addColorStop(1, '#121b30')
      context.fillStyle = chamber
      context.fillRect(left, top, right - left, bottom - top)
      context.strokeStyle = '#455573'
      context.lineWidth = 2
      context.strokeRect(left, top, right - left, bottom - top)
      context.fillStyle = 'rgba(255,255,255,.025)'
      for (let x = left + 24; x < right; x += 26) context.fillRect(x, top + 1, 1, bottom - top - 2)
      for (let y = top + 24; y < bottom; y += 26) context.fillRect(left + 1, y, right - left - 2, 1)

      const particles = particlesRef.current
      const desiredCount = Math.round(20 + 60 * molesRef.current)
      while (particles.length < desiredCount) particles.push(makeParticle())
      if (particles.length > desiredCount) particles.length = desiredCount
      for (let i = 0; i < particles.length; i++) {
          const p = particles[i]
          for (let j = i + 1; j < particles.length; j++) {
            const q = particles[j]
            const dx = q.x - p.x
            const dy = q.y - p.y
            const r2 = dx * dx + dy * dy
            if (r2 > 1 && r2 < 900) {
              const r = Math.sqrt(r2)
              const force = r < 15 ? -.021 * (15 - r) : .0006 * (r - 15)
              const fx = force * dx / r
              const fy = force * dy / r
              p.vx += fx; p.vy += fy; q.vx -= fx; q.vy -= fy
            }
          }
          p.vx += (Math.random() - .5) * .025
          p.vy += (Math.random() - .5) * .025
          const magnitude = Math.hypot(p.vx, p.vy) || 1
          const desired = pixelSpeed * p.speedFactor
          p.vx = p.vx / magnitude * desired
          p.vy = p.vy / magnitude * desired
          p.x += p.vx
          p.y += p.vy
          p.angle = Math.atan2(p.vy, p.vx)
          if (p.x < left + 10) { p.x = left + 10; p.vx = Math.abs(p.vx) }
          if (p.x > right - 11) { p.x = right - 11; p.vx = -Math.abs(p.vx) }
          if (p.y < top + 10) { p.y = top + 10; p.vy = Math.abs(p.vy) }
          if (p.y > bottom - 10) { p.y = bottom - 10; p.vy = -Math.abs(p.vy) }
      }

      for (const p of particles) {
        context.save()
        context.translate(p.x, p.y)
        context.rotate(p.angle)
        const color = gasRef.current.color
        context.shadowBlur = 13
        context.shadowColor = color
        if (species === 'helium') {
          context.fillStyle = color
          context.beginPath(); context.arc(0, 0, 4.1, 0, Math.PI * 2); context.fill()
        } else if (species === 'nitrogen') {
          context.fillStyle = '#73d9f0'
          context.beginPath(); context.arc(-3.2, 0, 3.5, 0, Math.PI * 2); context.arc(3.2, 0, 3.5, 0, Math.PI * 2); context.fill()
        } else if (species === 'carbon_dioxide') {
          context.fillStyle = '#ffb879'
          context.beginPath(); context.arc(0, 0, 3.6, 0, Math.PI * 2); context.fill()
          context.fillStyle = '#e7e7f8'
          context.beginPath(); context.arc(-5.4, 0, 2.8, 0, Math.PI * 2); context.arc(5.4, 0, 2.8, 0, Math.PI * 2); context.fill()
        } else {
          context.strokeStyle = '#d7e3ed'
          context.lineWidth = 1.5
          context.beginPath(); context.moveTo(0, 0); context.lineTo(-4.2, -3.3); context.moveTo(0, 0); context.lineTo(4.2, -3.3); context.stroke()
          context.fillStyle = '#edf2f7'
          context.beginPath(); context.arc(-4.2, -3.3, 2.5, 0, Math.PI * 2); context.arc(4.2, -3.3, 2.5, 0, Math.PI * 2); context.fill()
          context.fillStyle = color
          context.beginPath(); context.arc(0, 0, 3.9, 0, Math.PI * 2); context.fill()
        }
        context.restore()
      }
      context.fillStyle = '#8897b3'
      context.fillRect(right + 1, top - 7, 11, bottom - top + 14)
      context.fillStyle = '#b7c8e7'
      context.fillRect(right + 1, top - 7, 3, bottom - top + 14)
      context.fillStyle = '#3a4760'
      context.fillRect(right + 12, height / 2 - 7, Math.max(0, width - right - 18), 14)
      context.fillStyle = '#657591'
      context.fillRect(width - 9, height / 2 - 15, 5, 30)
      id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(id); observer.disconnect() }
  }, [])

  return <canvas ref={canvasRef} className="chamber-canvas" aria-label="Анимированная камера с молекулами и подвижным поршнем" role="img" />
}

function PVChart({ states, currentIndex }: { states: State[]; currentIndex: number }) {
  if (!states.length) return <div className="chart-placeholder">График появится после расчёта</div>
  const width = 630, height = 230, left = 52, right = 18, top = 17, bottom = 39
  const xValues = states.map(s => s.volume)
  const yValues = states.flatMap(s => [s.pressure, s.idealPressure])
  const minX = Math.min(...xValues), maxX = Math.max(...xValues)
  const minY = Math.min(...yValues), maxY = Math.max(...yValues)
  const padX = Math.max((maxX - minX) * .13, .8)
  const padY = Math.max((maxY - minY) * .18, maxY * .12, 1)
  const x = (v: number) => left + (v - (minX - padX)) / (maxX - minX + 2 * padX) * (width - left - right)
  const y = (v: number) => height - bottom - (v - (minY - padY)) / (maxY - minY + 2 * padY) * (height - top - bottom)
  const path = (key: 'pressure' | 'idealPressure') => states.map((state, index) => `${index ? 'L' : 'M'} ${x(state.volume).toFixed(2)} ${y(state[key]).toFixed(2)}`).join(' ')
  const current = states[clamp(currentIndex, 0, states.length - 1)]
  return <svg className="pv-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="График давления от объёма для реального и идеального газа">
    {[0, 1, 2, 3, 4].map(i => {
      const yy = top + i * (height - top - bottom) / 4
      const label = minY - padY + (4 - i) * (maxY - minY + 2 * padY) / 4
      return <g key={i}><line x1={left} y1={yy} x2={width - right} y2={yy} stroke="#e1e8e4" strokeDasharray="4 5" /><text x={left - 10} y={yy + 4} textAnchor="end" className="chart-axis">{format(label, 0)}</text></g>
    })}
    {[0, 1, 2, 3, 4].map(i => {
      const xx = left + i * (width - left - right) / 4
      const label = minX - padX + i * (maxX - minX + 2 * padX) / 4
      return <g key={i}><line x1={xx} y1={top} x2={xx} y2={height - bottom} stroke="#e1e8e4" strokeDasharray="4 5" /><text x={xx} y={height - bottom + 20} textAnchor="middle" className="chart-axis">{format(label, 1)}</text></g>
    })}
    <path d={path('idealPressure')} fill="none" stroke="#71829d" strokeWidth="2" strokeDasharray="5 5" />
    <path d={path('pressure')} fill="none" stroke="#26747a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={x(states[0].volume)} cy={y(states[0].pressure)} r="5" fill="#fff" stroke="#26747a" strokeWidth="2" />
    <circle cx={x(states[states.length - 1].volume)} cy={y(states[states.length - 1].pressure)} r="5" fill="#26747a" stroke="#fff" strokeWidth="2" />
    <circle cx={x(current.volume)} cy={y(current.pressure)} r="9" fill="#26747a" opacity=".22" />
    <circle cx={x(current.volume)} cy={y(current.pressure)} r="4" fill="#174e53" />
    <text x="14" y="15" className="chart-unit">P, кПа</text>
    <text x={width - right} y={height - 5} textAnchor="end" className="chart-unit">V, л</text>
  </svg>
}

function App() {
  const [process, setProcess] = useState<Process>('isothermal')
  const [gas, setGas] = useState<GasId>('nitrogen')
  const [gases, setGases] = useState<Gas[]>(gasFallback)
  const [temperature, setTemperature] = useState(300)
  const [volume, setVolume] = useState(10)
  const [moles, setMoles] = useState(.3)
  const [targetVolume, setTargetVolume] = useState(6)
  const [targetTemperature, setTargetTemperature] = useState(450)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const progressRef = useRef(0)
  const requestId = useRef(0)
  const config = processes[process]
  const selectedGas = gases.find(item => item.id === gas) || gasFallback.find(item => item.id === gas)!
  const isVolumeTarget = process === 'isothermal' || process === 'adiabatic'
  const excludedVolume = moles * selectedGas.b * 1000
  const adiabaticExponent = selectedGas.cv / R
  const adiabaticMin = Math.max(3, Math.ceil((excludedVolume + (volume - excludedVolume) * (temperature / 1200) ** adiabaticExponent) * 4) / 4)
  const adiabaticMax = Math.min(20, Math.floor((excludedVolume + (volume - excludedVolume) * (temperature / 150) ** adiabaticExponent) * 4) / 4)
  const volumeMin = process === 'adiabatic' ? adiabaticMin : 3
  const volumeMax = process === 'adiabatic' ? adiabaticMax : 20
  const target = isVolumeTarget ? clamp(targetVolume, volumeMin, volumeMax) : targetTemperature

  useEffect(() => {
    if (process === 'adiabatic') setTargetVolume(value => clamp(value, volumeMin, volumeMax))
  }, [process, volumeMin, volumeMax])

  useEffect(() => {
    fetch('/api/gases').then(async response => {
      if (!response.ok) return
      const data = await response.json()
      if (Array.isArray(data.gases)) setGases(data.gases)
    }).catch(() => undefined)
  }, [])

  useEffect(() => {
    const thisRequest = ++requestId.current
    const controller = new AbortController()
    setLoading(true)
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ process, gas, initial: { temperature, volume, moles }, target }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error?.message || 'Не удалось рассчитать процесс')
        if (thisRequest !== requestId.current) return
        setResult(data)
        setError('')
        setPlaying(false)
        setProgress(0)
        progressRef.current = 0
      } catch (reason) {
        if (thisRequest !== requestId.current || controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'Сервер расчёта недоступен')
        setResult(null)
        setPlaying(false)
      } finally {
        if (thisRequest === requestId.current) setLoading(false)
      }
    }, 140)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [process, gas, temperature, volume, moles, target])

  useEffect(() => {
    if (!playing || !result) return
    let id = 0
    let previous = 0
    const tick = (time: number) => {
      if (previous) {
        progressRef.current = clamp(progressRef.current + (time - previous) / 5200, 0, 1)
        setProgress(progressRef.current)
        if (progressRef.current >= 1) { setPlaying(false); return }
      }
      previous = time
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, result])

  const currentIndex = result ? Math.round(progress * (result.states.length - 1)) : 0
  const current = result?.states[currentIndex] || null
  const volumeRange: [number, number] = result ? [Math.min(...result.states.map(s => s.volume)), Math.max(...result.states.map(s => s.volume))] : [Math.min(volume, targetVolume), Math.max(volume, targetVolume)]
  const changed = useCallback((value: number) => { setProgress(value); progressRef.current = value; setPlaying(false) }, [])
  const stateMetrics = useMemo(() => [
    { label: 'Температура', value: current ? format(current.temperature, 0) : '—', unit: 'К', icon: 'thermometer', tone: 'orange', fixed: process === 'isothermal' },
    { label: 'Давление', value: current ? format(current.pressure, 1) : '—', unit: 'кПа', icon: 'gauge', tone: 'purple', fixed: process === 'isobaric' },
    { label: 'Объём', value: current ? format(current.volume, 2) : '—', unit: 'л', icon: 'cube', tone: 'cyan', fixed: process === 'isochoric' },
  ], [current, process])

  return <div className="app-shell">
    <main>
      <section className="intro">
        <h1>Изопроцессы реального газа</h1>
      </section>

      <section className="process-section" aria-labelledby="process-title">
        <div className="section-title"><h2 id="process-title">Процесс</h2></div>
        <div className="process-grid">
          {order.map(item => <button key={item} className={`process-card ${process === item ? 'active' : ''}`} onClick={() => setProcess(item)} type="button" aria-pressed={process === item}>
            <div className="process-card-top"><span className="process-symbol">{processes[item].symbol}</span></div>
            <strong>{processes[item].title}</strong>
          </button>)}
        </div>
      </section>

      <div className="workspace">
        <aside className="control-panel">
          <div className="panel-heading"><div className="section-title compact"><h2>Параметры</h2></div></div>
          <div className="control-content">
            <div className="control-group"><div className="control-label">ГАЗ</div><div className="gas-options">{gases.map(item => <button key={item.id} className={`gas-button ${gas === item.id ? 'selected' : ''}`} onClick={() => setGas(item.id)} type="button" aria-pressed={gas === item.id}><span className="gas-dot" style={{ background: item.color }} />{item.name}<small>{item.symbol}</small></button>)}</div></div>
            <div className="control-group"><div className="control-label">НАЧАЛЬНОЕ СОСТОЯНИЕ</div>
              <Slider label="Температура" value={temperature} min={200} max={600} step={5} unit="К" onChange={setTemperature} />
              <Slider label="Объём" value={volume} min={4} max={18} step={.25} unit="л" onChange={setVolume} />
              <Slider label="Количество вещества" value={moles} min={.1} max={1} step={.05} unit="моль" onChange={setMoles} />
            </div>
            <div className="control-group target-group"><div className="control-label">КОНЕЧНОЕ СОСТОЯНИЕ</div>
              <Slider label={config.targetLabel} value={target} min={isVolumeTarget ? volumeMin : 200} max={isVolumeTarget ? volumeMax : 650} step={isVolumeTarget ? .25 : 5} unit={config.targetUnit} onChange={isVolumeTarget ? setTargetVolume : setTargetTemperature} />
            </div>
          </div>
        </aside>

        <div className="results-column">
          <section className="simulation-card">
            <div className="card-header"><h2>Камера с газом</h2></div>
            <div className="simulation-screen"><MolecularChamber state={current} gas={selectedGas} volumeRange={volumeRange} moles={moles} /><div className="screen-caption"><span>n/V = {format(moles / (current?.volume ?? volume), 3)} моль/л</span><span>vср.кв. = {current ? format(current.rmsSpeed, 0) : '—'} м/с</span></div></div>
            <div className="playback"><button className="play-button" type="button" onClick={() => { if (progress >= 1) changed(0); setPlaying(!playing) }} disabled={!result || loading} aria-label={playing ? 'Приостановить процесс' : 'Запустить процесс'}><Icon name={playing ? 'pause' : 'play'} size={18} /></button><div className="timeline"><div className="timeline-labels"><span>Начало</span><span>{Math.round(progress * 100)}% процесса</span><span>Результат</span></div><input type="range" min="0" max="1" step="0.001" value={progress} onChange={(e) => changed(Number(e.target.value))} disabled={!result} aria-label="Ход процесса" style={{ '--percent': `${progress * 100}%` } as React.CSSProperties} /></div><button className="reset-button" type="button" onClick={() => changed(0)} disabled={!result} aria-label="Вернуться к началу"><Icon name="reset" size={18} /></button></div>
            {error && <div className="error-message" role="alert">{error}</div>}
          </section>

          <section className="metrics-section"><div className="section-title compact"><h2>Состояние газа</h2></div><div className="metrics-grid">{stateMetrics.map(item => <div className={`metric-card ${item.tone}`} key={item.label}><div className="metric-head"><span className="metric-icon"><Icon name={item.icon} size={19} /></span>{item.fixed && <span className="constant-badge">ПОСТОЯННО</span>}</div><span className="metric-label">{item.label}</span><div className="metric-value">{item.value} <small>{item.unit}</small></div></div>)}</div></section>

          <div className="lower-grid"><section className="chart-card"><div className="card-header"><h2>Давление — объём</h2></div><PVChart states={result?.states || []} currentIndex={currentIndex} /><div className="chart-legend"><span><i className="real-line" /> Реальный газ</span><span><i className="ideal-line" /> Идеальный газ</span></div></section>
          <section className="energy-card"><div className="card-header"><h2>Энергетический баланс</h2></div><div className="energy-equation">ΔU = Q − A</div><div className="energy-values"><div><span>Теплота Q</span><strong>{current ? signed(current.heat, 0) : '—'} <small>Дж</small></strong></div><div><span>Работа газа A</span><strong>{current ? signed(current.work, 0) : '—'} <small>Дж</small></strong></div><div><span>Изменение ΔU</span><strong>{current ? signed(current.internalEnergy, 0) : '—'} <small>Дж</small></strong></div></div><p>Положительная работа: газ расширяется. Положительная теплота: газ получает энергию извне.</p></section></div>

          {result && <section className="explain-card"><p>{result.explanation}</p></section>}
        </div>
      </div>
    </main>
  </div>
}

export default App
