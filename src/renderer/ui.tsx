import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  down: 'M7 10l5 5 5-5',
  back: 'M19 12H5M11 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 13l4 4L19 7',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0zM15.5 15.5L20 20',
  deck: 'M6 4h12v16H6zM6 16h12M10 8h4',
  review: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5',
  fresh: 'M12 4v3M12 17v3M4 12h3M17 12h3M6.5 6.5l2 2M15.5 15.5l2 2M17.5 6.5l-2 2M8.5 15.5l-2 2',
  template: 'M4 5h16v14H4zM4 10h16M10 10v9',
  none: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM6.5 6.5l11 11',
  import: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  export: 'M12 15V4M7 9l5-5 5 5M5 20h14',
  update: 'M19 12a7 7 0 1 1-2.05-4.95L19 9M19 5v4h-4',
  archive: 'M4 5h16v4H4zM6 9v10h12V9M10 13h4',
  edit: 'M5 19l1-4L16 5l3 3L9 18z',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13'
}
export type IconName = keyof typeof ICONS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
)

/** A button that opens a list of actions below it. */
export function Menu({ label, icon, className, children }: { label: string; icon: IconName; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <>
      <button className={className} popoverTarget={id} aria-label={label} title={label}><Icon name={icon} /></button>
      <div id={id} popover="auto" className="menu" onClick={(e) => e.currentTarget.hidePopover()}>{children}</div>
    </>
  )
}

export type Point = { x: number; y: number }

/** A list of actions, opened at the pointer each time `at` changes. */
export function ContextMenu({ at, onKeyDown, children }: { at: Point; onKeyDown?: (e: KeyboardEvent) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current!
    menu.showPopover()
    menu.focus()
    const left = Math.min(at.x, innerWidth - menu.offsetWidth - 10)
    const top = Math.min(at.y, innerHeight - menu.offsetHeight - 10)
    menu.style.cssText = `position-area: none; inset: ${top}px auto auto ${left}px`
  }, [at])
  return (
    <div ref={ref} popover="auto" className="menu" tabIndex={-1} onClick={(e) => e.currentTarget.hidePopover()} onKeyDown={onKeyDown}>{children}</div>
  )
}
