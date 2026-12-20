const ADMIN_OPENID = 'oz_VexpiO0bdL9NJM6Oum-7Xz4j0'
const STORAGE_BUCKET = 'default'

const ALLOWED_PATCH_FIELDS = new Set([
  'title',
  'status',
  'progress',
  'current_step',
  'notes',
  'inspector_id'
])

function formatDateDot(date = new Date()) {
  const d = String(date.getDate()).padStart(2, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const y = date.getFullYear()
  return `${d}.${m}.${y}`
}

Page({
  data: {
    docId: '管理员',
    docName: '管理员',
    docSearch: '',
    docList: [],
    filteredDocs: [],
    orders: [],
    filteredOrders: [],
    orderSearch: '',
    orderIndex: 0,
    orderId: '',
    isAdmin: false,
    myOpenid: '',
    loadingDocs: false,
    uploading: false,
    submitting: false,
    showNewProject: false,
    creatingProject: false,
    newProject: {
      name: '',
      customerOpenid: ADMIN_OPENID
    },
    showNewOrder: false,
    addingOrder: false,
    newOrder: {
      order_id: '',
      title: '',
      status: '待处理',
      current_step: '',
      inspector_id: '',
      notes: ''
    },
    form: {
      title: '',
      status: '',
      progress: 0,
      current_step: '',
      notes: '',
      inspector_id: ''
    },
    reportImages: []
  },

  async onLoad(options = {}) {
    const docId = options.docId || '管理员'
    const orderId = options.orderId ? String(options.orderId) : ''
    const orderIndex = Number.isFinite(Number(options.orderIndex))
      ? Math.max(0, Number(options.orderIndex))
      : 0

    this.setData({ docId, docName: docId, orderId, orderIndex })

    const openid = await this.getCurrentOpenid()
    const isAdmin = openid === ADMIN_OPENID
    this.setData({ myOpenid: openid, isAdmin })

    if (!isAdmin) return
    await this.loadDocList(orderId, orderIndex)
  },

  async getCurrentOpenid() {
    const cached = wx.getStorageSync('openid')
    if (cached) return cached

    try {
      const res = await wx.cloud.callFunction({ name: 'login' })
      const openid = res?.result?.openid || res?.result?.OPENID || ''
      if (openid) wx.setStorageSync('openid', openid)
      return openid
    } catch (err) {
      console.error('getCurrentOpenid fail:', err)
      return ''
    }
  },

  async loadDocList(targetOrderId = '', fallbackIndex = 0) {
    this.setData({ loadingDocs: true })
    try {
      const db = wx.cloud.database()
      const res = await db.collection('projects').limit(100).get()
      console.log(
        'projects raw docs:',
        (res?.data || []).map((d) => ({
          _id: d._id,
          name: d.name,
          _openid: d._openid,
          customer_openid: d.customer_openid
        }))
      )

      const docs = (res?.data || []).map((d) => ({
        _id: d._id,
        name: d.name || '',
        customer_openid: d.customer_openid || '',
        orderCount: Array.isArray(d.orders) ? d.orders.length : 0,
        orders: Array.isArray(d.orders) ? d.orders : []
      }))

      if (!docs.length) {
        this.setData({ docList: [], filteredDocs: [], orders: [], filteredOrders: [] })
        return
      }

      const activeDoc = docs.find((d) => d._id === this.data.docId) || docs[0]
      this.setData({
        docList: docs,
        docId: activeDoc._id,
        docName: activeDoc.name || activeDoc._id
      })
      this.applyDocFilter()
      this.setOrdersFromDoc(activeDoc, targetOrderId || this.data.orderId, fallbackIndex)
    } catch (err) {
      console.error('loadDocList fail:', err)
      wx.showToast({ title: '读取 projects 失败', icon: 'none' })
    } finally {
      this.setData({ loadingDocs: false })
    }
  },

  toggleNewProjectPanel() {
    this.setData({
      showNewProject: !this.data.showNewProject,
      'newProject.customerOpenid': this.data.newProject.customerOpenid || ADMIN_OPENID
    })
  },

  onNewProjectInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`newProject.${field}`]: e.detail.value })
  },

  async onCreateProject() {
    if (!this.data.isAdmin || this.data.creatingProject) return
    const docId = String(this.data.newProject.name || '').trim()
    if (!docId) {
      wx.showToast({ title: '请填写项目 _id / 名称', icon: 'none' })
      return
    }

    this.setData({ creatingProject: true })
    try {
      const db = wx.cloud.database()
      const customerOpenid = String(this.data.newProject.customerOpenid || ADMIN_OPENID).trim()

      try {
        await db.collection('projects').doc(docId).get()
        wx.showToast({ title: '该 _id 已存在', icon: 'none' })
        return
      } catch (_) {}

      await db.collection('projects').add({
        data: {
          _id: docId,
          name: docId,
          customer_openid: customerOpenid,
          orders: []
        }
      })

      wx.showToast({ title: 'project 已创建', icon: 'success' })
      this.setData({
        docId,
        docName: docId,
        showNewProject: false,
        newProject: { name: '', customerOpenid: ADMIN_OPENID }
      })
      await this.loadDocList('', 0)
    } catch (err) {
      console.error('onCreateProject fail:', err?.errCode, err?.errMsg, err)
      wx.showToast({
        title: err?.errCode ? `创建失败(${err.errCode})` : '创建失败，看控制台',
        icon: 'none'
      })
    } finally {
      this.setData({ creatingProject: false })
    }
  },

  toggleNewOrderPanel() {
    const nextOrderId = String((this.data.orders?.length || 0) + 1)
    this.setData({
      showNewOrder: !this.data.showNewOrder,
      newOrder: {
        order_id: nextOrderId,
        title: '',
        status: '待处理',
        current_step: '',
        inspector_id: '',
        notes: ''
      }
    })
  },

  onNewOrderInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`newOrder.${field}`]: e.detail.value })
  },

  async onAddOrder() {
    if (!this.data.isAdmin || !this.data.docId || this.data.addingOrder) return
    const title = String(this.data.newOrder.title || '').trim()
    if (!title) {
      wx.showToast({ title: '请填写委托标题', icon: 'none' })
      return
    }

    this.setData({ addingOrder: true })
    try {
      const db = wx.cloud.database()
      const _ = db.command
      const nextIndex = this.data.orders.length
      const orderId = String(this.data.newOrder.order_id || nextIndex + 1).trim()

      const payload = {
        order_id: orderId,
        title,
        status: String(this.data.newOrder.status || '待处理').trim(),
        progress: 0,
        current_step: String(this.data.newOrder.current_step || '').trim(),
        inspector_id: String(this.data.newOrder.inspector_id || '').trim(),
        notes: String(this.data.newOrder.notes || ''),
        report_images: [],
        updated_at: formatDateDot()
      }

      const res = await db.collection('projects').doc(this.data.docId).update({
        data: { orders: _.push([payload]) }
      })

      if (!res?.stats || res.stats.updated === 0) {
        wx.showToast({ title: '写入失败或无权限', icon: 'none' })
        return
      }

      wx.showToast({ title: '已添加委托', icon: 'success' })
      this.setData({ showNewOrder: false, orderId, orderIndex: nextIndex })
      await this.loadDocList(orderId, nextIndex)
    } catch (err) {
      console.error('onAddOrder fail:', err)
      wx.showToast({ title: '添加委托失败', icon: 'none' })
    } finally {
      this.setData({ addingOrder: false })
    }
  },

  onDocSearchInput(e) {
    this.setData({ docSearch: e.detail.value })
    this.applyDocFilter()
  },

  applyDocFilter() {
    const q = String(this.data.docSearch || '').trim().toLowerCase()
    const filteredDocs = !q
      ? this.data.docList
      : this.data.docList.filter(
          (d) =>
            String(d._id).toLowerCase().includes(q) ||
            String(d.name).toLowerCase().includes(q) ||
            String(d.customer_openid).toLowerCase().includes(q)
        )
    this.setData({ filteredDocs })
  },

  onSelectDoc(e) {
    const id = e.currentTarget.dataset.id
    const doc = this.data.docList.find((d) => d._id === id)
    if (!doc) return
    this.setData({
      docId: doc._id,
      docName: doc.name || doc._id,
      orderSearch: '',
      showNewOrder: false
    })
    this.setOrdersFromDoc(doc, '', 0)
  },

  setOrdersFromDoc(doc, targetOrderId = '', fallbackIndex = 0) {
    const orders = Array.isArray(doc?.orders) ? doc.orders : []
    let idx = 0
    if (targetOrderId) {
      const found = orders.findIndex((o) => String(o?.order_id) === String(targetOrderId))
      if (found !== -1) idx = found
    } else if (orders[fallbackIndex]) {
      idx = fallbackIndex
    }

    this.setData({ orders })
    this.applyOrderFilter()
    this.applyOrderToForm(orders, idx)
  },

  onOrderSearchInput(e) {
    this.setData({ orderSearch: e.detail.value })
    this.applyOrderFilter()
  },

  applyOrderFilter() {
    const q = String(this.data.orderSearch || '').trim().toLowerCase()
    const indexed = this.data.orders.map((item, idx) => ({ ...item, _index: idx }))
    const filteredOrders = !q
      ? indexed
      : indexed.filter(
          (o) =>
            String(o.order_id || '').toLowerCase().includes(q) ||
            String(o.title || '').toLowerCase().includes(q) ||
            String(o.status || '').toLowerCase().includes(q)
        )
    this.setData({ filteredOrders })
  },

  onSelectOrder(e) {
    const idx = Number(e.currentTarget.dataset.index)
    if (!Number.isFinite(idx) || !this.data.orders[idx]) return
    this.applyOrderToForm(this.data.orders, idx)
  },

  applyOrderToForm(orders, idx) {
    const order = orders[idx] || {}
    this.setData({
      orderIndex: idx,
      orderId: String(order.order_id ?? idx + 1),
      form: {
        title: order.title || '',
        status: order.status || '',
        progress: Number(order.progress) || 0,
        current_step: order.current_step || '',
        notes: order.notes || '',
        inspector_id: order.inspector_id || ''
      },
      reportImages: Array.isArray(order.report_images) ? order.report_images : []
    })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    if (!ALLOWED_PATCH_FIELDS.has(field)) return
    this.setData({ [`form.${field}`]: e.detail.value })
  },

  onPreviewImage(e) {
    wx.previewImage({
      current: e.currentTarget.dataset.url,
      urls: this.data.reportImages
    })
  },

  onRemoveImage(e) {
    const index = e.currentTarget.dataset.index
    this.setData({
      reportImages: this.data.reportImages.filter((_, i) => i !== index)
    })
  },

  async onChooseImages() {
    if (this.data.uploading) return
    try {
      const chooseRes = await wx.chooseMedia({
        count: 9,
        mediaType: ['image'],
        sizeType: ['compressed']
      })
      const files = chooseRes.tempFiles || []
      if (!files.length) return

      this.setData({ uploading: true })
      const uploadedIds = []
      let failCount = 0

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const ext = (file.tempFilePath.match(/\.[a-zA-Z0-9]+$/) || ['.jpg'])[0]
        const safeDoc = String(this.data.docId || 'doc').replace(/[^a-zA-Z0-9_-]/g, '_')
        const safeOrder = String(this.data.orderId || '0').replace(/[^a-zA-Z0-9_-]/g, '_')
        const cloudPath = `${STORAGE_BUCKET}/reports/${safeDoc}/${safeOrder}/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}${ext}`

        try {
          const upRes = await wx.cloud.uploadFile({
            cloudPath,
            filePath: file.tempFilePath
          })
          if (upRes.fileID) uploadedIds.push(upRes.fileID)
        } catch (err) {
          failCount++
          console.error('uploadFile fail:', err?.errCode, err?.errMsg, err)
        }
      }

      if (uploadedIds.length) {
        this.setData({
          reportImages: Array.from(new Set([...this.data.reportImages, ...uploadedIds]))
        })
      }

      if (failCount === 0) {
        wx.showToast({ title: `已添加 ${uploadedIds.length} 张`, icon: 'success' })
      } else {
        wx.showToast({
          title: `成功 ${uploadedIds.length}，失败 ${failCount}（看控制台）`,
          icon: 'none'
        })
      }
    } catch (err) {
      if (err?.errMsg && err.errMsg.includes('cancel')) return
      console.error('onChooseImages fail:', err?.errCode, err?.errMsg, err)
      wx.showToast({ title: '选图失败', icon: 'none' })
    } finally {
      this.setData({ uploading: false })
    }
  },

  async onSaveOrder() {
    if (!this.data.isAdmin || !this.data.docId) return
    if (this.data.submitting || this.data.uploading) return

    this.setData({ submitting: true })
    try {
      const { docId, orderId, orderIndex, form, reportImages } = this.data
      const db = wx.cloud.database()

      const docRes = await db.collection('projects').doc(docId).get()
      const orders = Array.isArray(docRes?.data?.orders) ? docRes.data.orders : []
      let targetIndex = orderIndex
      if (orderId) {
        const found = orders.findIndex((o) => String(o?.order_id) === String(orderId))
        if (found !== -1) targetIndex = found
      }
      if (!orders[targetIndex]) {
        wx.showToast({ title: '未找到对应订单', icon: 'none' })
        return
      }

      const prefix = `orders.${targetIndex}`
      const progressNum = Math.max(0, Math.min(100, Number(form.progress) || 0))
      const data = {
        [`${prefix}.title`]: String(form.title || '').trim(),
        [`${prefix}.status`]: String(form.status || '').trim(),
        [`${prefix}.progress`]: progressNum,
        [`${prefix}.current_step`]: String(form.current_step || '').trim(),
        [`${prefix}.notes`]: String(form.notes || ''),
        [`${prefix}.inspector_id`]: String(form.inspector_id || '').trim(),
        [`${prefix}.report_images`]: Array.from(new Set(reportImages)),
        [`${prefix}.updated_at`]: formatDateDot()
      }

      const res = await db.collection('projects').doc(docId).update({ data })
      console.log('update stats:', res.stats)
      if (!res?.stats || res.stats.updated === 0) {
        wx.showToast({ title: '未匹配到记录或无权限', icon: 'none' })
        return
      }

      wx.showToast({ title: '保存成功', icon: 'success' })
      await this.loadDocList(orderId, targetIndex)
    } catch (err) {
      console.error('onSaveOrder fail:', err)
      wx.showToast({ title: '保存失败，请检查权限', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  }
})