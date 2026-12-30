import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import {
  CaretDownIcon,
  CheckIcon,
  DownloadSimpleIcon,
  MagnifyingGlassIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import { languageFlag, type Strings } from './native'

type Option = {
  id: string
  label: string
  download?: boolean
  alias?: string
}

type Picker = {
  label: string
  value: string
  options: Option[]
  choose: (value: string) => void
  disabled?: boolean
  search?: Strings
  showFlag?: boolean
  children?: ReactNode
  caption?: string
  hint?: string
}

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

function position(anchor: HTMLElement, width: number) {
  const rect = (anchor.closest('.source') || anchor).getBoundingClientRect()
  const top = anchor.closest('main')?.querySelector('header')?.getBoundingClientRect().bottom ?? 12
  const above = rect.top - top > innerHeight - rect.bottom - 12
  const end = document.dir === 'rtl' ? rect.left : rect.right - width
  const left = Math.max(12, Math.min(innerWidth - width - 12, end))
  const offset = (above ? innerHeight - rect.top : rect.bottom) + 8
  const center = Math.min(width - 16, Math.max(16, rect.left + rect.width / 2 - left))
  return {
    width,
    left,
    [above ? 'bottom' : 'top']: offset,
    maxHeight: Math.min(innerHeight - offset - (above ? top : 12), 324),
    transformOrigin: center + 'px ' + (above ? 'bottom' : 'top'),
  }
}

export function Pick({
  label,
  value,
  options,
  choose,
  disabled,
  search,
  showFlag = Boolean(search),
  children,
  caption,
  hint,
}: Picker) {
  const button = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const [placement, setPlacement] = useState<ReturnType<typeof position>>()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const active = options.find((o) => o.id === value)
  const needle = normalize(query)
  const rows = needle
    ? options.filter((o) => normalize([o.label, o.id, o.alias].join(' ')).includes(needle))
    : options
  const cursor = Math.min(index, rows.length - 1)
  const [closing, setClosing] = useState(false)
  const open = !!placement && !disabled && !closing

  function close(focus = true) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlacement(undefined)
    else setClosing(true)
    if (focus) button.current?.focus({ preventScroll: true })
  }

  function show() {
    if (disabled || !button.current) return
    setIndex(
      Math.max(
        0,
        options.findIndex((o) => o.id === value),
      ),
    )
    setClosing(false)
    setQuery('')
    setPlacement(
      position(
        button.current,
        search ? 280 : Math.min(324, Math.max(212, button.current.offsetWidth + 36)),
      ),
    )
  }

  useLayoutEffect(() => {
    if (!open) return
    const target = input.current ?? list.current
    target?.focus({ preventScroll: true })
    function outside(event: Event) {
      if (
        !popup.current?.contains(event.target as Node) &&
        !button.current?.contains(event.target as Node)
      )
        close(false)
    }
    const dismiss = () => close(false)
    const page = button.current?.closest('.page')
    const initialScroll = page?.scrollTop
    const onScroll = () => {
      if (page?.scrollTop !== initialScroll) dismiss()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('blur', dismiss)
    window.addEventListener('resize', dismiss)
    page?.addEventListener('scroll', onScroll)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('resize', dismiss)
      page?.removeEventListener('scroll', onScroll)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setPlacement(undefined)
  }, [disabled])

  useLayoutEffect(() => {
    if (open && cursor >= 0) list.current?.children[cursor]?.scrollIntoView({ block: 'nearest' })
  }, [cursor, open, query])

  function select(option: Option) {
    close()
    if (option.id !== value) choose(option.id)
  }

  function keyboard(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    const key = event.key
    if (key === 'Tab') {
      close()
      return
    }
    if (key === 'Escape') close()
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      if (rows.length)
        setIndex((cursor + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
    } else if (key === 'Enter' || (key === ' ' && !search)) {
      if (rows[cursor]) select(rows[cursor])
    } else if (key === 'Home' && !search) setIndex(0)
    else if (key === 'End' && !search) setIndex(rows.length - 1)
    else if (!search && key.length === 1) {
      const next = rows.findIndex((item) => normalize(item.label).startsWith(normalize(key)))
      if (next >= 0) setIndex(next)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  const selected = cursor < 0 ? undefined : id + '-' + cursor
  return (
    <>
      <button
        ref={button}
        className="select"
        aria-label={label}
        title={hint ?? active?.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault()
            show()
          }
        }}
      >
        {showFlag && (
          <span className="flag" aria-hidden="true">
            {languageFlag(value)}
          </span>
        )}
        {children ?? <span dir="auto">{active?.label || value}</span>}
        <CaretDownIcon weight="bold" />
      </button>
      {placement &&
        createPortal(
          <div
            className="picker"
            data-closing={closing}
            style={placement}
            ref={popup}
            onKeyDown={keyboard}
            aria-hidden={closing}
            inert={closing}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && e.animationName === 'menu-out')
                setPlacement(undefined)
            }}
          >
            {caption && <div className="picker-caption">{caption}</div>}
            {search && (
              <div className="search">
                <MagnifyingGlassIcon weight="bold" />
                <input
                  ref={input}
                  role="combobox"
                  aria-label={search.search}
                  aria-expanded="true"
                  aria-autocomplete="list"
                  aria-controls={id}
                  aria-activedescendant={selected}
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  placeholder={search.search}
                  onChange={(e) => {
                    setQuery(e.currentTarget.value)
                    setIndex(0)
                  }}
                />
                {query && (
                  <button
                    aria-label={search.clear}
                    onClick={() => {
                      setQuery('')
                      setIndex(0)
                      input.current?.focus()
                    }}
                  >
                    <XCircleIcon weight="fill" />
                  </button>
                )}
              </div>
            )}
            <div
              id={id}
              ref={list}
              className="choices"
              role="listbox"
              tabIndex={-1}
              aria-label={label}
              aria-activedescendant={search ? undefined : selected}
            >
              {rows.map((item, i) => (
                <div
                  role="option"
                  id={id + '-' + i}
                  aria-selected={value === item.id}
                  key={item.id}
                  className={i === cursor ? 'highlighted' : ''}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(item)}
                >
                  {search && (
                    <span className="flag" aria-hidden="true">
                      {languageFlag(item.id)}
                    </span>
                  )}
                  <span dir="auto">{item.label}</span>
                  {value === item.id ? (
                    <CheckIcon weight="bold" />
                  ) : (
                    item.download && <DownloadSimpleIcon aria-label={search?.download} />
                  )}
                </div>
              ))}
            </div>
            {rows.length === 0 && (
              <div className="no-results" role="status">
                {search?.noResults}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
