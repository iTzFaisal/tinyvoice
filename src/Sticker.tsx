import { useLayoutEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import duck from './assets/update-duck.json?raw'
import gram from './assets/gram-logo.json?raw'

function prepare(data: string) {
  const host = document.createElement('div')
  const player = lottie.loadAnimation({
    container: host,
    renderer: 'svg',
    loop: true,
    autoplay: false,
    animationData: JSON.parse(data),
    rendererSettings: { focusable: false },
  })
  player.goToAndStop(0, true)
  return { host, player }
}

let stickers: Record<'duck' | 'gram', ReturnType<typeof prepare>>

export function prepareStickers() {
  stickers = { duck: prepare(duck), gram: prepare(gram) }
}

export function Sticker({ name }: { name: keyof typeof stickers }) {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { host, player } = stickers[name]
    const node = container.current!
    node.replaceChildren(host)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    function sync() {
      if (motion.matches) player.goToAndStop(0, true)
      else if (!visible || document.hidden) player.pause()
      else player.play()
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(node)
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      player.goToAndStop(0, true)
      host.remove()
    }
  }, [name])
  return <div ref={container} className={name} aria-hidden="true" />
}
