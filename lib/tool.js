/**
 * skyport_summary：给 Agent 一张"今天怎么样"。
 * 与面板同一份数据，避免"面板说 A、Agent 说 B"。
 */
export function createSkyportTool({ collect }) {
  return {
    name: 'skyport_summary',
    description:
      '查看空港总览：今天会话花了多少、本周期预算用了多少、机库有几份备份。'
      + '数据来自黑匣子/航油/机库三个插件的只读服务，未安装的模块会明确标注。',
    parameters: {
      detail: { type: 'boolean', description: '是否带上逐模块明细（默认只给结论与提醒）' },
    },
    output: {
      schema: { type: 'string' },
      render(_args, value) {
        return [{ type: 'text', text: String(value) }]
      },
    },
    async execute(args) {
      const summary = collect(Date.now())
      const lines = [summary.headline]
      if (summary.tips.length > 0) {
        lines.push('')
        for (const tip of summary.tips) lines.push(`· ${tip.text}（${tip.action}）`)
      }
      if (args?.detail === true) {
        const { recorder, fuel, hangar } = summary.modules
        lines.push('')
        lines.push(`黑匣子：${recorder.ok ? `${recorder.sessions} 个会话，今天 ${recorder.todaySessions} 个` : '未安装'}`)
        lines.push(`航油：${fuel.ok ? (fuel.limit === null ? '预算未设置' : `已用 ${fuel.amount} / ${fuel.limit}`) : '未安装'}`)
        lines.push(`机库：${hangar.ok ? `${hangar.count} 份备份` : '未安装'}`)
      }
      return lines.join('\n')
    },
  }
}

/**
 * skyport_license：让 Agent 能回答"这套买到哪一档、还能用到哪天"。
 * 与面板同一份验签结果，避免客服口径和界面口径打架。
 */
export function createSuiteLicenseTool({ license }) {
  return {
    name: 'skyport_license',
    description:
      '查看灵搭套件授权状态：套餐、席位、到期日与本机安装号。'
      + '未激活时明确说未激活，不把单包模式说成已授权。',
    parameters: {},
    output: {
      schema: { type: 'string' },
      render(_args, value) {
        return [{ type: 'text', text: String(value) }]
      },
    },
    async execute() {
      const status = license()
      const where = status.installId ? `；本机安装号 ${status.installId}` : ''
      if (status.ok) {
        const until = status.validUntil ? `，至 ${status.validUntil}` : ''
        const left = status.daysLeft === null ? '' : `（剩 ${status.daysLeft} 天）`
        const seats = status.seats === null ? '' : `，${status.seats} 台`
        return `套件授权有效：${status.plan}${seats}${until}${left}。`
      }
      if (status.state === 'missing') {
        return `套件授权未激活，当前按单包模式运行${where}。`
      }
      if (status.state === 'expired') {
        return `套件授权已过期（${status.validUntil}），请续期${where}。`
      }
      if (status.state === 'unbound') {
        return `授权不属于这台机器${where}。`
      }
      return `授权无效：${status.reason || '签名校验失败'}${where}。`
    },
  }
}
