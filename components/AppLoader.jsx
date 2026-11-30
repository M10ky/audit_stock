'use client'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

const MIN_VISIBLE_MS = 520 // anti-flash : laisse le loader respirer même si les données sont instantanées
const EXIT_MS = 260

export default function AppLoader({
  label = 'Initialisation…',
  progress,
  fullscreen = true,
  ready = true,
  onExited,
}) {
  const onExitedRef = useRef(onExited) // garde le timer de sortie stable si le parent re-render
  const exitStartedRef = useRef(false) // évite que setExiting annule son propre timer
  const [minElapsed, setMinElapsed] = useState(false)
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    onExitedRef.current = onExited
  }, [onExited])

  useEffect(() => {
    const timer = setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!ready || !minElapsed || exitStartedRef.current) return
    exitStartedRef.current = true
    setExiting(true)
    const timer = setTimeout(() => onExitedRef.current?.(), EXIT_MS)
    return () => clearTimeout(timer)
  }, [ready, minElapsed])

  const pct = Number.isFinite(progress)
    ? Math.max(0, Math.min(100, Math.round(progress)))
    : null
  const shellClass = [
    'argos-loader',
    fullscreen ? 'argos-loader--fullscreen' : '',
    exiting ? 'is-exiting' : '',
  ].filter(Boolean).join(' ')

  return (
    <div
      className={shellClass}
      role="status"
      aria-live="polite"
      aria-atomic={true}
      aria-busy={true}
      aria-label={`Chargement ARGOS : ${label}`}
    >
      <div className="argos-loader__backdrop" aria-hidden="true" />

      <div className="argos-loader__content">
        <div className="argos-loader__mark">
          {/* même asset que le login ; Image évite le warning <img>, unoptimized garde le build léger */}
          <Image
            src="/connecteo-logo.png"
            alt="Connecteo"
            width={669}
            height={373}
            priority
            unoptimized
            sizes="(max-width: 480px) 120px, 168px"
          />
        </div>

        <div className="argos-loader__brand" aria-hidden="true">ARGOS</div>
        <div className="argos-loader__label">{label}</div>

        <div
          className={`argos-loader__progress ${pct == null ? 'is-indeterminate' : ''}`}
          role="progressbar"
          aria-label="Progression du chargement"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          aria-valuetext={pct == null ? 'Progression en cours' : `${pct} %`}
        >
          <span style={pct == null ? undefined : { transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  )
}
