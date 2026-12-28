// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { rememberScroll, showDialog } from '../../ui/position'

it.each(['second', 'new'])('anchors a partially visible offer after replacement with %s', id => {
  const body = document.createElement('div')
  body.getBoundingClientRect = () => new DOMRect(0, 100, 300, 150)
  function render(item: string, shift: number) {
    body.innerHTML = `<div class="offers"><button data-buy="first"></button><button data-buy="${item}"></button></div>`
    body.querySelectorAll('button').forEach((el, i) => {
      el.getBoundingClientRect = () => new DOMRect(0, 120 + i * 80 + shift - body.scrollTop, 100, 70)
    })
  }
  render('second', 0)
  body.scrollTop = 110
  const restore = rememberScroll(body)
  render(id, 42)
  body.scrollTop = 0
  restore(body)
  expect(body.scrollTop).toBe(152)
})

it('returns focus to the replacement opener within its original panel', async () => {
  const button = '<button data-action="account">登录</button>'
  document.body.innerHTML = `${button}<div id="overlay">${button}</div><dialog></dialog>`
  const panel = document.querySelector('#overlay')!
  const dialog = document.querySelector('dialog')!
  panel.querySelector('button')!.focus()
  showDialog(dialog)
  panel.innerHTML = button
  dialog.close()
  await Promise.resolve()
  expect(document.activeElement).toBe(panel.querySelector('button'))
})
