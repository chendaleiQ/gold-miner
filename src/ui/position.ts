// Prefer the same item after a purchase, or its grid slot if a reroll replaced it.
export function rememberScroll(body: Element) {
  const scroll = body.scrollTop
  const bounds = body.getBoundingClientRect()
  const cards = [...body.querySelectorAll<HTMLButtonElement>('.offers > [data-buy]')]
  const index = cards.findIndex(card => {
    const rect = card.getBoundingClientRect()
    return rect.bottom > bounds.top && rect.top < bounds.bottom
  })
  const id = cards[index]?.dataset.buy
  const offset = cards[index]?.getBoundingClientRect().top - bounds.top
  return (next: Element) => {
    next.scrollTop = scroll
    if (index < 0) return
    const offers = [...next.querySelectorAll<HTMLButtonElement>('.offers > [data-buy]')]
    const card = offers.find(item => item.dataset.buy === id) ?? offers[index]
    if (card) next.scrollTop += card.getBoundingClientRect().top - next.getBoundingClientRect().top - offset
  }
}

export function showDialog(dialog: HTMLDialogElement, opener = document.activeElement) {
  if (dialog.open) return
  const scope = opener?.closest('dialog, #overlay, #cover')
  const action = opener instanceof HTMLButtonElement && opener.dataset.action
  dialog.showModal()
  if (!action) return
  dialog.addEventListener('close', () => {
    // Miner selection replaces its own button just after close().
    queueMicrotask(() => {
      if (dialog.open || (document.querySelector('dialog[open]') && !scope?.matches('dialog[open]'))) return
      const target = opener.isConnected ? opener :
        scope?.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)
      target?.focus({ preventScroll: true })
    })
  }, { once: true })
}
