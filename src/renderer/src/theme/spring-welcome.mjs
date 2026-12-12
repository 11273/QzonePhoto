// 首次体验按春节记住。退出账号时页面会重载，窗口内的标记要保留到真正关闭。
export function claimDesktopWelcome(campaign, page, justLoggedIn) {
  if (!/^spring-festival-20\d{2}$/.test(campaign || '')) return
  if (page !== '/login' && page !== '/index') return
  const key = 'qzonephoto:welcome-fireworks:' + campaign
  try {
    if (sessionStorage.getItem(key)) return
    const firstVisit = !localStorage.getItem(key)
    if (firstVisit) localStorage.setItem(key, '1')

    // 恢复已有账号时保持安静。随后退出回到登录页，也要等主动登录成功。
    const firstOpen = firstVisit && page === '/login'
    if (!firstOpen && !(justLoggedIn && page === '/index')) return
    sessionStorage.setItem(key, '1')
    return firstOpen ? 'fireworks_auto' : 'fireworks_login'
  } catch {
    // 无法记住状态时只保留手动玩法。
  }
}
