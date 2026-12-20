App({
  globalData: {
    openid: ''
  },

  onLaunch() {
    if (wx.cloud) {
      wx.cloud.init({
        env: 'faint-meerkat-d9gvqtdag5d8c4aa5',
        traceUser: true
      })
    }
    const cached = wx.getStorageSync('customer_openid')
    if (cached) {
      this.globalData.openid = cached
    }
  },

  async getUserOpenId() {
    if (this.globalData.openid) {
      return this.globalData.openid
    }

    const cached = wx.getStorageSync('customer_openid')
    if (cached) {
      this.globalData.openid = cached
      return cached
    }

    if (!wx.cloud || !wx.cloud.callFunction) {
      return ''
    }

    try {
      const res = await wx.cloud.callFunction({ name: 'login' })
      const openid = (res && res.result && res.result.openid) || ''
      if (openid) {
        this.globalData.openid = openid
        wx.setStorageSync('customer_openid', openid)
      }
      return openid
    } catch (err) {
      console.error('微信登录获取 openid 失败:', err)
      return ''
    }
  }
})
