// One long press must not also run the browser's trailing click.
export function createPressGesture({ click, hold, delay = 650 }) {
  let timer
  let origin
  let consumed = false
  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
    origin = undefined
  }
  return {
    start(event) {
      if (event.button !== 0 || event.isPrimary === false) return
      cancel()
      consumed = false
      origin = [event.clientX, event.clientY]
      timer = setTimeout(() => {
        consumed = true
        cancel()
        hold()
      }, delay)
    },
    move(event) {
      if (origin && Math.hypot(event.clientX - origin[0], event.clientY - origin[1]) > 10) {
        consumed = true
        cancel()
      }
    },
    cancel,
    abort() {
      if (origin) consumed = true
      cancel()
    },
    click(event) {
      cancel()
      const suppress = consumed && event.detail !== 0
      consumed = false
      if (suppress) {
        event.preventDefault()
        return
      }
      if (event.shiftKey) hold()
      else click()
    }
  }
}
