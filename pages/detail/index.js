Page({
  data: {
    projectId: '',
    orderIndex: null,
    loading: true,
    errorMsg: '',
    project: {},
    progressStyle: 'width: 0%;',
    images: []
  },

  onLoad(options) {
    const id = (options && options.id) || ''
    const hasIndex = options && options.orderIndex !== undefined && options.orderIndex !== ''
    const orderIndex = hasIndex ? Number(options.orderIndex) : null
    this.setData({ projectId: id, orderIndex })
    if (!id) {
      this.setData({
        loading: false,
        errorMsg: '缺少委托 ID，请从列表重新点开'
      })
      return
    }
    this.fetchDetail(id, orderIndex)
  },

  reload() {
    if (!this.data.projectId) return
    this.fetchDetail(this.data.projectId, this.data.orderIndex)
  },

  async fetchDetail(id, orderIndex) {
    this.setData({ loading: true, errorMsg: '' })
    try {
      const db = wx.cloud.database()
      const res = await db.collection('projects').doc(id).get()
      const doc = (res && res.data) || {}

      const ord =
        orderIndex !== null && !Number.isNaN(orderIndex) && Array.isArray(doc.orders)
          ? doc.orders[orderIndex]
          : null

      const target = ord ? { ...doc, ...ord, _id: doc._id } : doc

      let imgs = []
      if (Array.isArray(target.report_images) && target.report_images.length) imgs = target.report_images
      else if (Array.isArray(target.images)) imgs = target.images
      else if (Array.isArray(target.screenshots)) imgs = target.screenshots
      else if (typeof target.screenshot === 'string' && target.screenshot) imgs = [target.screenshot]

      const safeImgs = (Array.isArray(imgs) ? imgs : []).filter(
        (item) => typeof item === 'string' && item.trim().length > 0
      )

      const rawProgress = Number(
        target.progress !== undefined ? target.progress : doc.progress
      )
      const safeProgress = Number.isFinite(rawProgress)
        ? Math.max(0, Math.min(100, rawProgress))
        : 0

      const safeProject = {
        _id: String(target._id || id || ''),
        title: String(target.title || '未命名委托'),
        status: String(target.status || '进行中'),
        progress: safeProgress,
        current_step: String(target.current_step || '暂无阶段说明'),
        updated_at: String(target.updated_at || ''),
        notes: String(target.notes || '')
      }

      this.setData({
        loading: false,
        project: safeProject,
        progressStyle: `width: ${safeProgress}%;`,
        images: safeImgs
      })
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && (err.errMsg || err.message)) || '读取详情失败'
      })
    }
  },

  previewImg(e) {
    const current = e.currentTarget.dataset.src
    if (!current || !this.data.images.length) return
    wx.previewImage({
      current,
      urls: this.data.images
    })
  },

  goBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/orders/index' })
      }
    })
  }
})