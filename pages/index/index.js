Page({
  data: {
    inspectorId: '未填写',
    openid: '',
    openidShort: '点击复制编号',
    isLoggedIn: false,
    statusText: '检测中...',
    errorDetail: '',
    catTip: '喵~ 今天有新委托吗？'
  },

  onShow() {
    this.checkInspectorLogin()
  },

  formatError(err) {
    if (!err) return '未知错误'
    if (typeof err === 'string') return err
    return err.errMsg || err.message || JSON.stringify(err)
  },

  async checkInspectorLogin() {
    this.setData({
      isLoggedIn: false,
      statusText: '检测中...',
      errorDetail: ''
    })

    // 1. 获取 openid
    let openid = ''
    try {
      const app = getApp()
      if (app && typeof app.getUserOpenId === 'function') {
        openid = await app.getUserOpenId()
      }
      if (!openid) {
        const res = await wx.cloud.callFunction({ name: 'login' })
        openid = (res && res.result && res.result.openid) || ''
      }
    } catch (err) {
      this.setData({
        statusText: '未登录',
        errorDetail: '获取 openid 失败：' + this.formatError(err)
      })
      return
    }

    if (!openid) {
      this.setData({
        statusText: '未登录',
        errorDetail: 'login 云函数返回为空，未拿到 openid'
      })
      return
    }

    const short = openid.length > 14 ? openid.slice(0, 8) + '...' + openid.slice(-4) : openid
    this.setData({
      openid,
      openidShort: short
    })

    // 2. 查询 projects 集合里的客户
    try {
      const db = wx.cloud.database()
      const queryRes = await db
        .collection('projects')
        .where({ customer_openid: openid })
        .limit(1)
        .get()

      const doc = queryRes && queryRes.data && queryRes.data[0]
      if (!doc) {
        this.setData({
          isLoggedIn: false,
          inspectorId: '未登记',
          statusText: '无委托记录',
          errorDetail: `已拿到 openid，但 projects 里还没有匹配记录`
        })
        return
      }

      this.setData({
        inspectorId: doc.inspector_id || '未填写',
        isLoggedIn: true,
        statusText: '已登录 · 正常',
        errorDetail: ''
      })
    } catch (err) {
      this.setData({
        isLoggedIn: false,
        statusText: '查询失败',
        errorDetail: this.formatError(err)
      })
    }
  },

  copyOpenId() {
    if (!this.data.openid) return
    wx.setClipboardData({
      data: this.data.openid,
      success: () => wx.showToast({ title: '已复制编号', icon: 'success' })
    })
  },

  onMenuTap(e) {
    const name = e.currentTarget.dataset.name
    wx.showToast({
      title: `${name} 建设中`,
      icon: 'none'
    })
  },

  //猫猫
  petCat() {
    const tips = ['喵~ 别摸头', '正在盯紧委托进度...', '记得看告示板哦', '呼噜呼噜~']
    const randomTip = tips[Math.floor(Math.random() * tips.length)]
    this.setData({ catTip: randomTip })
  }
})
