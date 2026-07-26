'use client'

import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  radius: number
  vx: number
  vy: number
  opacity: number
  color: string
}

export function SkyParticles({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrameId: number
    let particles: Particle[] = []
    
    // The colors can be subtle white and a touch of gold/blush for a premium boutique feel
    const colors = ['rgba(255, 255, 255,', 'rgba(243, 212, 217,', 'rgba(201, 162, 75,']

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
      initParticles()
    }

    const initParticles = () => {
      particles = []
      const particleCount = Math.min(Math.floor(window.innerWidth / 15), 100) // responsive particle count
      for (let i = 0; i < particleCount; i++) {
        particles.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          radius: Math.random() * 1.5 + 0.5, // 0.5 to 2.0
          vx: (Math.random() - 0.5) * 0.3, // slow horizontal movement
          vy: (Math.random() - 0.5) * 0.3 - 0.1, // slow upward bias
          opacity: Math.random() * 0.5 + 0.1, // 0.1 to 0.6
          color: colors[Math.floor(Math.random() * colors.length)]
        })
      }
    }

    const drawParticles = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      particles.forEach((p) => {
        p.x += p.vx
        p.y += p.vy

        // Wrap around
        if (p.x < 0) p.x = canvas.width
        if (p.x > canvas.width) p.x = 0
        if (p.y < 0) p.y = canvas.height
        if (p.y > canvas.height) p.y = 0

        // Gentle twinkle effect (randomly adjust opacity slightly)
        p.opacity += (Math.random() - 0.5) * 0.02
        if (p.opacity < 0.1) p.opacity = 0.1
        if (p.opacity > 0.8) p.opacity = 0.8

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
        ctx.fillStyle = `${p.color}${p.opacity})`
        ctx.fill()
      })
      animationFrameId = requestAnimationFrame(drawParticles)
    }

    window.addEventListener('resize', resize)
    resize()
    drawParticles()

    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(animationFrameId)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 z-0 h-full w-full ${className || ''}`}
      aria-hidden="true"
    />
  )
}
