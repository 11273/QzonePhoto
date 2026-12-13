// 在不挂载的模板中读字段，避免解析过程加载图片和框架。
export function inertFragment(source) {
  const template = document.createElement('template')
  template.innerHTML = String(source ?? '')
  const fragment = template.content
  fragment.querySelectorAll('script,style,link,base,meta').forEach((node) => node.remove())
  return fragment
}
