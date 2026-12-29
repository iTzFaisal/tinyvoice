export function support(t) {
  const dialog = document.querySelector('#gram-dialog')
  const host = document.querySelector('.gram')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const placeholder = document.createElement('div')
  placeholder.className = 'gram-placeholder'
  const gem = dialog.querySelector('.qr-gem')
  document.querySelector('#show-qr').onclick = () => {
    host.replaceWith(placeholder)
    gem.append(host)
    dialog.showModal()
    dialog.querySelector('h2').focus({ preventScroll: true })
  }
  dialog.addEventListener('close', () => placeholder.replaceWith(host))
  dialog.querySelector('.dismiss').onclick = () => dialog.close()
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close()
  })
  for (const button of document.querySelectorAll('.copy-address')) {
    const code = button.parentElement.parentElement.querySelector('.account')
    const feedback = button.querySelector('[role=status]')
    const symbol = button.querySelector('use')
    let timeout
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(code.textContent)
      } catch {
        const range = document.createRange()
        range.selectNodeContents(code)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        return
      }
      clearTimeout(timeout)
      feedback.textContent = t.copied
      symbol.setAttribute('href', '/assets/icons/ui.svg#Check')
      button.classList.add('copied')
      timeout = setTimeout(() => {
        button.classList.remove('copied')
        feedback.textContent = t.copyAddress
        symbol.setAttribute('href', '/assets/icons/ui.svg#Copy')
      }, 1750)
    }
  }
  let player
  let visible = false
  function sync() {
    if (!player) return
    if (motion.matches) player.goToAndStop(0, true)
    else if (visible && !document.hidden) player.play()
    else player.pause()
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }).observe(host)
  motion.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  Promise.all([
    import('./assets/lottie.mjs'),
    fetch(new URL('./assets/gram-logo.json', import.meta.url)).then((response) => response.json()),
  ])
    .then(([{ default: lottie }, animationData]) => {
      const container = document.createElement('div')
      player = lottie.loadAnimation({
        container,
        animationData,
        renderer: 'svg',
        loop: true,
        autoplay: false,
        rendererSettings: { focusable: false },
      })
      player.goToAndStop(0, true)
      host.replaceChildren(container)
      sync()
    })
    .catch(() => {})
}
