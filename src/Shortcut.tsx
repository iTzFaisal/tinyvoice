import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { KeyboardIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import { keys, native, useEvent, type Strings } from './native'

function shortcutError(error: unknown) {
  switch (error) {
    case 'fnSystemConflict':
    case 'fnPermission':
    case 'saveError':
      return error
    default:
      return 'shortcutError'
  }
}

type ShortcutError = ReturnType<typeof shortcutError>

const modifiers = ['Control', 'Alt', 'Shift', 'Super']
const named =
  /^(?:F(?:[1-9]|1\d|2[0-4])|Arrow(?:Up|Down|Left|Right)|Page(?:Up|Down)|Numpad(?:\d|Add|Subtract|Multiply|Divide|Equal|Decimal|Enter)|Space|Enter|Backspace|Delete|Home|End|Insert|Pause|BracketLeft|BracketRight|Backslash|Backquote|Minus|Equal|Semicolon|Quote|Comma|Period|Slash)$/

function chord(event: KeyboardEvent) {
  const parts = modifiers.filter(
    (_, i) => [event.ctrlKey, event.altKey, event.shiftKey, event.metaKey][i],
  )
  if (/^(Control|Alt|Shift|Meta|OS)(Left|Right)$/.test(event.code)) {
    return { preview: parts.join('+'), complete: false }
  }
  const code = event.code.replace(/^(Key(?=[A-Z]$)|Digit(?=\d$))/, '')
  if (!/^[A-Z0-9]$/.test(code) && !named.test(code)) return
  return { preview: [...parts, code].join('+'), complete: true }
}

type Props = {
  t: Strings
  mac: boolean
  value: string
  presets: string[]
  disabled: boolean
  save: (value: string) => Promise<void>
}

export function Shortcut({ t, mac, value, presets, disabled, save }: Props) {
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState('')
  const [partial, setPartial] = useState('')
  const [error, setError] = useState<ShortcutError>()
  const [fnStatus, setFnStatus] = useState<ShortcutError | 'available'>()
  const dialog = useRef<HTMLDialogElement>(null)
  const surface = useRef<HTMLButtonElement>(null)
  const preview = partial || choice || value
  const problem = error ?? (choice === 'Fn' && fnStatus !== 'available' ? fnStatus : undefined)
  const options = mac ? [...presets, 'Fn'] : presets

  useEffect(() => {
    if (!open || choice !== 'Fn') return
    let current = true
    void native.checkFnShortcut().then(
      () => {
        if (current) setFnStatus('available')
      },
      (error) => {
        if (current) setFnStatus(shortcutError(error))
      },
    )
    return () => {
      current = false
    }
  }, [open, choice])

  function pick(key: string) {
    if (key === 'Fn' && choice !== key) setFnStatus(undefined)
    setChoice(key)
    setPartial('')
    setError(undefined)
    surface.current?.focus()
  }

  useEvent('current-shortcut', () => {
    if (open) pick(value)
  })

  useLayoutEffect(() => {
    if (!open) return
    const panel = dialog.current!
    panel.showModal()
    void native.editing(true).catch(() => setOpen(false))
    const close = () => setOpen(false)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('blur', close)
      panel.close()
      void native.editing(false)
    }
  }, [open])

  function capture(e: KeyboardEvent) {
    e.stopPropagation()
    if (e.key === 'Tab') return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!disabled) setOpen(false)
      return
    }
    if (
      e.target instanceof HTMLButtonElement &&
      e.target !== surface.current &&
      (e.key === 'Enter' || e.key === ' ')
    )
      return
    e.preventDefault()
    if (e.repeat || disabled) return
    if (
      mac &&
      (e.key === 'Fn' || e.code === 'Fn') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.shiftKey
    ) {
      pick('Fn')
      return
    }
    const result = chord(e)
    if (!result) {
      setPartial('')
      setChoice('')
      setError('shortcutError')
    } else if (!result.complete) {
      setPartial(result.preview)
      setError(undefined)
    } else pick(result.preview)
  }

  async function apply() {
    if (!choice || disabled || (choice === 'Fn' && fnStatus !== 'available')) return
    surface.current?.focus()
    try {
      await save(choice)
      setOpen(false)
    } catch (err) {
      setError(shortcutError(err))
    }
  }

  return (
    <>
      <button
        className="shortcut-edit"
        tabIndex={0}
        disabled={disabled}
        aria-label={t.shortcut}
        aria-haspopup="dialog"
        onClick={() => {
          setChoice('')
          setPartial('')
          setError(undefined)
          setOpen(true)
        }}
      >
        <span dir="ltr">
          {keys(value, mac).map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
        </span>
        <PencilSimpleIcon weight="bold" />
      </button>
      <dialog
        ref={dialog}
        className="shortcut-dialog"
        aria-labelledby="shortcut-title"
        aria-describedby="shortcut-guide"
        onCancel={(e) => {
          e.preventDefault()
          if (!disabled) setOpen(false)
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !disabled) setOpen(false)
        }}
        onKeyDown={capture}
        onKeyUp={() => setPartial('')}
      >
        <div>
          <h1 id="shortcut-title" tabIndex={-1}>
            {t.shortcut}
          </h1>
          <p id="shortcut-guide">{t.pressKeys}</p>
          <button className="capture" tabIndex={0} aria-label={t.pressKeys} ref={surface} dir="ltr">
            <span key={preview} aria-live="polite">
              {keys(preview, mac).map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </button>
          <div className="presets" dir="ltr">
            {options.map((id) => (
              <button
                key={id}
                tabIndex={0}
                disabled={disabled}
                aria-pressed={id === preview}
                onClick={() => pick(id)}
              >
                {keys(id, mac).join(' ')}
              </button>
            ))}
          </div>
          {problem ? (
            <p role="alert">
              {problem === 'fnPermission' ? (
                <button className="link" onClick={() => void native.access(true)}>
                  {t.access}
                </button>
              ) : problem === 'saveError' ? (
                t.saveError
              ) : (
                t.shortcutError
              )}
              {problem === 'fnSystemConflict' && (
                <>
                  {' '}
                  <bdi>(macOS)</bdi>
                </>
              )}
            </p>
          ) : (
            choice &&
            !choice.includes('+') && (
              <p className="reserved">
                <KeyboardIcon />
                {choice === 'Fn' ? t.hold : t.reserved}
              </p>
            )
          )}
          <div className="actions">
            <button tabIndex={0} disabled={disabled} onClick={() => setOpen(false)}>
              {t.cancel}
            </button>
            <button
              className="primary"
              tabIndex={0}
              disabled={
                disabled ||
                !choice ||
                !!partial ||
                !!problem ||
                (choice === 'Fn' && fnStatus !== 'available')
              }
              onClick={apply}
            >
              {t.save}
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
