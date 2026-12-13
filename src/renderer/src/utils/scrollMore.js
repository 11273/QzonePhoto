// 标记只在列表可继续读取且空闲时挂载，新一页不足一屏时也能继续。
const observers = new WeakMap()
export const vScrollMore = {
  mounted(el, { value }) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && observers.get(el) === observer) {
          observer.disconnect()
          value()
        }
      },
      { root: el.closest('.history-body, .el-scrollbar__wrap'), rootMargin: '0px 0px 70px 0px' }
    )
    observers.set(el, observer)
    observer.observe(el)
  },
  unmounted(el) {
    observers.get(el)?.disconnect()
    observers.delete(el)
  }
}
