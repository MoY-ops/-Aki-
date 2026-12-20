const ADMIN_OPENID = 'oz_VexpiO0bdL9NJM6Oum-7Xz4j0'
const SECRET_TAP_TARGET = 8
const SECRET_TAP_WINDOW_MS = 2500

const STATUS_MAP = {
  pending: '待开始',
  doing: '进行中',
  paused: '已暂停',
  done: '已完成'
}

Page({
  data: {
    list: [],
    loading: false,
    openid: '',
    projectId: '',
    message: ''
  },

  _secretTapCount: 0,
  _secretTapTimer: null,

  onHide() {
    this.resetSecretTap()
  },

  onUnload() {
    this.resetSecretTap()
  },

  resetSecretTap() {
    this._secretTapCount = 0
    if (this._secretTapTimer) {
      clearTimeout(this._secretTapTimer)
      this._secretTapTimer = null
    }
  },

  onSecretTap() {
    this._secretTapCount += 1
    console.log('[secretTap] count:', this._secretTapCount)

    if (this._secretTapTimer) {
      clearTimeout(this._secretTapTimer)
    }

    if (this._secretTapCount >= SECRET_TAP_TARGET) {
      this.resetSecretTap()
      if (typeof wx.vibrateShort === 'function') {
        wx.vibrateShort({ type: 'light', fail: () => {} })
      }

      const targetUrl = '/pages/editOrder/editOrder'
      const pages = getCurrentPages()

      if (pages.length && pages[pages.length - 1].route === 'pages/editOrder/editOrder') {
        wx.showToast({ title: '已在编辑页', icon: 'none' })
        return
      }

      const jumpFn = pages.length >= 9 ? wx.redirectTo : wx.navigateTo
      jumpFn({
        url: targetUrl,
        fail: (err) => {
          console.error('[secretTap] jump fail:', err)
          wx.switchTab({
            url: targetUrl,
            fail: (tabErr) => {
              console.error('[secretTap] switchTab fail:', tabErr)
              wx.reLaunch({
                url: targetUrl,
                fail: (reErr) => {
                  console.error('[secretTap] reLaunch fail:', reErr)
                  wx.showToast({
                    title: (err && err.errMsg) || '跳转失败',
                    icon: 'none'
                  })
                }
              })
            }
          })
        }
      })
      return
    }

    this._secretTapTimer = setTimeout(() => {
      this.resetSecretTap()
    }, SECRET_TAP_WINDOW_MS)
  },

  async onShow() {
    const app = getApp()
    let openid =
      (app && app.globalData && app.globalData.openid) ||
      wx.getStorageSync('openid') ||
      ''

    this.setData({ openid, loading: true, message: '' })

    if (!openid && wx.cloud && typeof wx.cloud.callFunction === 'function') {
      try {
        const loginRes = await wx.cloud.callFunction({ name: 'login' })
        const resObj = (loginRes && loginRes.result) || {}
        openid = resObj.openid || resObj.OPENID || ''
        if (openid) {
          wx.setStorageSync('openid', openid)
          if (app && app.globalData) app.globalData.openid = openid
          this.setData({ openid })
        }
      } catch (err) {
        console.error('[onShow] login callFunction fail:', err)
      }
    }

    if (!openid) {
      this.setData({
        list: [],
        projectId: '',
        loading: false,
        message: '未获取到当前账号 openid'
      })
      return
    }

    try {
      const db = wx.cloud.database()
      const _ = db.command
      const isAdmin = openid === ADMIN_OPENID

      const query = isAdmin
        ? db.collection('projects').limit(50)
        : db
            .collection('projects')
            .where(_.or([{ customer_openid: openid }, { _openid: openid }]))
            .limit(50)

      const res = await query.get()
      const docs = (res.data || []).filter(
        (d) => isAdmin || d.customer_openid === openid || d._openid === openid
      )

      if (!docs.length) {
        this.setData({
          list: [],
          projectId: '',
          loading: false,
          message: '暂无匹配你账号的委托'
        })
        return
      }

      const matchedDoc = docs[0]
      const projectId = matchedDoc._id || matchedDoc.project_id || ''
      const mapStatus = (s) => STATUS_MAP[s] || s || '进行中'

      const rows = []
      docs.forEach((doc) => {
        if (Array.isArray(doc.orders) && doc.orders.length) {
          doc.orders.forEach((ord, idx) => {
            rows.push({
              ...ord,
              _id: doc._id,
              parentId: doc._id,
              orderIndex: idx,
              rowKey: `${doc._id}_${idx}`,
              title: ord.title || doc.title || `委托 ${idx + 1}`,
              current_step: ord.current_step || doc.current_step || '',
              status: mapStatus(ord.status)
            })
          })
        } else {
          rows.push({
            ...doc,
            parentId: doc._id,
            rowKey: `${doc._id}_0`,
            status: mapStatus(doc.status)
          })
        }
      })

      this.setData({ list: rows, projectId, loading: false, message: '' })
    } catch (err) {
      console.error('[onShow] load projects fail:', err)
      this.setData({
        list: [],
        projectId: '',
        loading: false,
        message: (err && err.errMsg) || '读取失败'
      })
    }
  },

  refreshProjects() {
    this.onShow()
  },

  goDetail(e) {
    const { id, index } = e.currentTarget.dataset
    const idxParam = index !== undefined && index !== '' ? `&orderIndex=${index}` : ''
    wx.navigateTo({ url: `/pages/detail/index?id=${id}${idxParam}` })
  }
})