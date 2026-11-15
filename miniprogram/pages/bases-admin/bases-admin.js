const API = "https://xiaoxuanvip.com/api/miniprogram/admin/education-bases";
const SEND_CODE_API = "https://xiaoxuanvip.com/api/auth/send-code";
const GUIDE_OPTIONS = ["待核实", "有讲解", "无讲解"];

function withLoginCode(executor) {
  return new Promise((resolve, reject) => wx.login({
    success(result) {
      if (!result.code) return reject(new Error("微信登录失败，请重试。"));
      executor(result.code, resolve, reject);
    },
    fail: reject
  }));
}

function apiRequest(method, data) {
  return withLoginCode((code, resolve, reject) => wx.request({
    url: API,
    method,
    data,
    header: { "X-WX-Code": code, "Content-Type": "application/json" },
    timeout: 15000,
    success(response) {
      if (response.statusCode >= 200 && response.statusCode < 300) return resolve(response.data || {});
      const error = new Error(response.data && response.data.error || "请求失败，请稍后重试。");
      error.statusCode = response.statusCode;
      error.needsBinding = Boolean(response.data && response.data.needsBinding);
      reject(error);
    },
    fail: reject
  }));
}

function emptyDraft() {
  return {
    intro: "", contact: "", source_url: "", address: "", opening_info: "", reservation_info: "",
    has_guided_tour: null, guide_fee: "", guide_service_note: "", guide_source_url: "", guide_verified_at: "",
    image_url: "", image_storage_path: "", image_alt: "", image_source_url: "", image_rights_status: "unknown", is_published: false
  };
}

function draftFrom(base) {
  return {
    intro: base.intro || "", contact: base.contact || "", source_url: base.source_url || "", address: base.address || "",
    opening_info: base.opening_info || "", reservation_info: base.reservation_info || "", has_guided_tour: base.has_guided_tour,
    guide_fee: base.guide_fee || "", guide_service_note: base.guide_service_note || "", guide_source_url: base.guide_source_url || "",
    guide_verified_at: base.guide_verified_at || "", image_url: base.image_url || "", image_storage_path: base.image_storage_path || "",
    image_alt: base.image_alt || "", image_source_url: base.image_source_url || "", image_rights_status: base.image_rights_status || "unknown",
    is_published: Boolean(base.is_published)
  };
}

function guideIndex(value) { return value === true ? 1 : value === false ? 2 : 0; }

Page({
  data: {
    loading: true, authorized: false, needsBinding: false, busy: false, sendingCode: false, errorText: "", statusText: "",
    email: "", token: "", items: [], filteredItems: [], keyword: "", selectedId: null, selectedName: "", draft: emptyDraft(),
    guideOptions: GUIDE_OPTIONS, guideIndex: 0
  },

  onLoad() { this.loadBases(); },
  async onPullDownRefresh() { await this.loadBases(); wx.stopPullDownRefresh(); },

  async loadBases() {
    this.setData({ loading: true, errorText: "", statusText: "" });
    try {
      const payload = await apiRequest("GET");
      const items = Array.isArray(payload.bases) ? payload.bases : [];
      const selected = items.find((item) => item.id === this.data.selectedId) || null;
      this.setData({
        authorized: true, needsBinding: false, items,
        filteredItems: this.filterItems(items, this.data.keyword),
        selectedId: selected ? selected.id : null,
        selectedName: selected ? selected.name : "",
        draft: selected ? draftFrom(selected) : emptyDraft(),
        guideIndex: selected ? guideIndex(selected.has_guided_tour) : 0
      });
    } catch (error) {
      const needsBinding = error.needsBinding || error.statusCode === 401 || error.statusCode === 403;
      this.setData({ authorized: false, needsBinding, errorText: error.message || "读取失败" });
    } finally { this.setData({ loading: false }); }
  },

  filterItems(items, keyword) {
    const value = String(keyword || "").trim().toLowerCase();
    return !value ? items : items.filter((item) => [item.name, item.city, item.district].join(" ").toLowerCase().includes(value));
  },
  onEmailInput(event) { this.setData({ email: String(event.detail.value || "").trim() }); },
  onTokenInput(event) { this.setData({ token: String(event.detail.value || "").replace(/\D/g, "").slice(0, 6) }); },
  onSearchInput(event) { const keyword = event.detail.value || ""; this.setData({ keyword, filteredItems: this.filterItems(this.data.items, keyword) }); },
  setField(event) {
    const field = event.currentTarget.dataset.field;
    if (!field || !Object.prototype.hasOwnProperty.call(this.data.draft, field)) return;
    this.setData({ [`draft.${field}`]: event.detail.value || "" });
  },
  setGuide(event) {
    const index = Number(event.detail.value) || 0;
    this.setData({ guideIndex: index, "draft.has_guided_tour": index === 0 ? null : index === 1 });
  },
  setPublished(event) { this.setData({ "draft.is_published": Boolean(event.detail.value) }); },
  selectBase(event) {
    const base = this.data.items.find((item) => Number(item.id) === Number(event.currentTarget.dataset.id));
    if (!base) return;
    this.setData({ selectedId: base.id, selectedName: base.name, draft: draftFrom(base), guideIndex: guideIndex(base.has_guided_tour), statusText: "" });
  },

  async sendCode() {
    const email = this.data.email.trim().toLowerCase();
    if (!email) return wx.showToast({ title: "先填写管理员邮箱", icon: "none" });
    this.setData({ sendingCode: true, errorText: "" });
    try {
      const result = await new Promise((resolve, reject) => wx.request({
        url: SEND_CODE_API, method: "POST", data: { email }, header: { "Content-Type": "application/json" }, timeout: 20000,
        success(response) { response.statusCode >= 200 && response.statusCode < 300 ? resolve(response.data) : reject(new Error(response.data && response.data.error || "验证码发送失败")); },
        fail: reject
      }));
      void result;
      wx.showToast({ title: "验证码已发送", icon: "success" });
    } catch (error) { this.setData({ errorText: error.message || "验证码发送失败" }); }
    finally { this.setData({ sendingCode: false }); }
  },

  async bindAdmin() {
    if (this.data.busy) return;
    const email = this.data.email.trim().toLowerCase();
    const token = this.data.token.trim();
    if (!email || !/^\d{6}$/.test(token)) return wx.showToast({ title: "请填写邮箱和6位验证码", icon: "none" });
    this.setData({ busy: true, errorText: "" });
    try {
      await apiRequest("POST", { email, token });
      wx.showToast({ title: "管理员身份已绑定", icon: "success" });
      this.setData({ token: "" });
      await this.loadBases();
    } catch (error) { this.setData({ errorText: error.message || "绑定失败" }); }
    finally { this.setData({ busy: false }); }
  },

  chooseImage() {
    if (!this.data.selectedId) return;
    wx.chooseMedia({ count: 1, mediaType: ["image"], sourceType: ["album"], sizeType: ["compressed"], success: (result) => {
      const file = result.tempFiles && result.tempFiles[0];
      if (!file || !file.tempFilePath) return;
      if (file.size > 6 * 1024 * 1024) return wx.showToast({ title: "图片不能超过6MB", icon: "none" });
      this.uploadImage(file.tempFilePath);
    } });
  },
  uploadImage(filePath) {
    this.setData({ busy: true, errorText: "" });
    withLoginCode((code, resolve, reject) => wx.uploadFile({
      url: `${API}/upload`, filePath, name: "file", formData: { baseId: String(this.data.selectedId) },
      header: { "X-WX-Code": code }, timeout: 30000,
      success(response) {
        let payload = {};
        try { payload = JSON.parse(response.data || "{}"); } catch {}
        response.statusCode >= 200 && response.statusCode < 300 ? resolve(payload) : reject(new Error(payload.error || "图片上传失败"));
      }, fail: reject
    })).then((payload) => {
      this.setData({ "draft.image_url": payload.imageUrl || "", "draft.image_storage_path": payload.storagePath || "" });
      wx.showToast({ title: "图片已上传，保存后生效", icon: "none" });
    }).catch((error) => this.setData({ errorText: error.message || "图片上传失败" })).finally(() => this.setData({ busy: false }));
  },

  async save() {
    if (!this.data.selectedId || this.data.busy) return;
    const draft = this.data.draft;
    const wasPublished = Boolean(this.data.items.find((item) => item.id === this.data.selectedId)?.is_published);
    const isPublishing = Boolean(draft.is_published) && !wasPublished;
    const isUnpublishing = !draft.is_published && wasPublished;
    const title = isPublishing ? "确认发布到小程序？" : isUnpublishing ? "确认下架？" : wasPublished ? "确认更新线上资料？" : "保存为草稿？";
    const content = isPublishing ? "发布后，所有用户都可以看到这条基地资料。" : isUnpublishing ? "下架后，用户将暂时看不到这条基地。" : wasPublished ? "确认后，当前内容会更新到小程序前台。" : "资料会保存为草稿，不会出现在小程序前台。";
    const confirmed = await new Promise((resolve) => wx.showModal({ title, content, confirmText: "确认保存", cancelText: "再检查下", success: (result) => resolve(Boolean(result.confirm)) }));
    if (!confirmed) return;

    this.setData({ busy: true, errorText: "", statusText: "" });
    try {
      const saved = await apiRequest("PUT", { id: this.data.selectedId, ...draft });
      const updated = saved.item;
      const items = this.data.items.map((item) => item.id === updated.id ? updated : item);
      this.setData({ items, filteredItems: this.filterItems(items, this.data.keyword), draft: draftFrom(updated), guideIndex: guideIndex(updated.has_guided_tour), statusText: updated.is_published ? "已更新，小程序前台可见。" : "已保存为草稿，尚未发布。" });
      wx.showToast({ title: "保存成功", icon: "success" });
    } catch (error) { this.setData({ errorText: error.message || "保存失败" }); }
    finally { this.setData({ busy: false }); }
  }
});
