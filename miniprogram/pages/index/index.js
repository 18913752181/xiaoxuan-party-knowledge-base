const education = require("../../utils/education");
const { withBaseVisual } = require("../../config/education-base-visuals");

const EDUCATION_API_URL = "https://xiaoxuanvip.com/api/education-bases";
const REMOTE_CACHE_KEY = "xiaoxuan_education_remote_bases_v1";
const FEATURED_BASE_ID = 30;
const REMOTE_SYNC_INTERVAL = 30000;

function displayBase(base) {
  if (!base) return null;
  const visualBase = withBaseVisual(base);
  return {
    ...visualBase,
    displayIntro: visualBase.intro && visualBase.intro !== "示范点信息待补充" ? visualBase.intro : ""
  };
}

Page({
  data: {
    keyword: "",
    cities: [],
    districts: [],
    types: [],
    cityIndex: 0,
    districtIndex: 0,
    typeIndex: 0,
    activeCity: "全部城市",
    activeDistrict: "全部区县",
    activeType: "全部",
    featuredBase: null,
    bases: [],
    loadError: ""
  },

  onLoad() {
    const cachedBases = wx.getStorageSync(REMOTE_CACHE_KEY);
    if (Array.isArray(cachedBases) && cachedBases.length) education.replaceBases(cachedBases);
    this.initFilters();
  },

  onShow() {
    this.loadRemoteBases();
  },

  onPullDownRefresh() {
    this.loadRemoteBases(true);
  },

  initFilters() {
    const cities = ["全部城市", ...education.getCities()];
    const preferredCityIndex = cities.indexOf("苏州市");
    const cityIndex = preferredCityIndex >= 0 ? preferredCityIndex : 0;
    const activeCity = cities[cityIndex];
    const districts = ["全部区县", ...(activeCity === "全部城市" ? [] : education.getDistricts(activeCity))];
    this.setData({
      cities,
      cityIndex,
      activeCity,
      districts,
      types: ["全部", ...education.getTypes()]
    }, () => this.refreshBases());
  },

  loadRemoteBases(fromPullDown = false) {
    if (this._remoteRequestRunning || Date.now() - (this._lastRemoteSync || 0) < REMOTE_SYNC_INTERVAL) {
      if (fromPullDown) wx.stopPullDownRefresh();
      return;
    }
    this._remoteRequestRunning = true;
    wx.request({
      url: `${EDUCATION_API_URL}?_=${Date.now()}`,
      method: "GET",
      header: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      timeout: 10000,
      success: (response) => {
        const bases = response && response.data && response.data.bases;
        if (!education.replaceBases(bases)) return;
        wx.setStorageSync(REMOTE_CACHE_KEY, bases);
        const cities = ["全部城市", ...education.getCities()];
        const cityIndex = cities.includes(this.data.activeCity) ? cities.indexOf(this.data.activeCity) : 0;
        const activeCity = cities[cityIndex];
        const districts = ["全部区县", ...(activeCity === "全部城市" ? [] : education.getDistricts(activeCity))];
        const districtIndex = districts.includes(this.data.activeDistrict) ? districts.indexOf(this.data.activeDistrict) : 0;
        const types = ["全部", ...education.getTypes()];
        const typeIndex = types.includes(this.data.activeType) ? types.indexOf(this.data.activeType) : 0;
        this.setData({ cities, cityIndex, activeCity, districts, districtIndex, types, typeIndex, loadError: "" }, () => this.refreshBases());
      },
      fail: () => {
        // Keep the bundled or cached directory available when the site cannot be reached.
      },
      complete: () => {
        this._remoteRequestRunning = false;
        this._lastRemoteSync = Date.now();
        if (fromPullDown) wx.stopPullDownRefresh();
      }
    });
  },

  refreshBases() {
    const allBases = education.getBases();
    const preferredFeatured = education.getBaseById(FEATURED_BASE_ID) || allBases.find((base) => base.featureImage) || null;
    const filtered = education.searchBases({
      keyword: this.data.keyword,
      type: this.data.activeType,
      city: this.data.activeCity,
      district: this.data.activeDistrict
    });
    const featured = preferredFeatured && filtered.some((base) => String(base.id) === String(preferredFeatured.id)) ? preferredFeatured : null;
    const previewBases = filtered
      .filter((base) => !featured || String(base.id) !== String(featured.id))
      .sort((left, right) => Number(Boolean(withBaseVisual(right).featureImage)) - Number(Boolean(withBaseVisual(left).featureImage)));
    this.setData({
      featuredBase: displayBase(featured),
      bases: previewBases.slice(0, 4).map(displayBase)
    });
  },

  inputKeyword(event) {
    this.setData({ keyword: event.detail.value }, () => this.refreshBases());
  },

  confirmSearch() {
    this.openFullDirectory();
  },

  selectCity(event) {
    const cityIndex = Number(event.detail.value) || 0;
    const activeCity = this.data.cities[cityIndex] || "全部城市";
    const districts = ["全部区县", ...(activeCity === "全部城市" ? [] : education.getDistricts(activeCity))];
    this.setData({ cityIndex, activeCity, districts, districtIndex: 0, activeDistrict: "全部区县" }, () => this.refreshBases());
  },

  selectDistrict(event) {
    const districtIndex = Number(event.detail.value) || 0;
    this.setData({ districtIndex, activeDistrict: this.data.districts[districtIndex] || "全部区县" }, () => this.refreshBases());
  },

  selectType(event) {
    const typeIndex = Number(event.detail.value) || 0;
    this.setData({ typeIndex, activeType: this.data.types[typeIndex] || "全部" }, () => this.refreshBases());
  },

  openBase(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (!Number.isInteger(id) || id <= 0) return;
    wx.navigateTo({ url: `/pages/bases-detail/bases-detail?id=${id}` });
  },

  openFavorites() {
    wx.navigateTo({ url: "/pages/favorites/favorites" });
  },

  openFullDirectory(event) {
    const mode = event && event.currentTarget && event.currentTarget.dataset.mode === "map" ? "map" : "list";
    const query = [
      `mode=${mode}`,
      `keyword=${encodeURIComponent(this.data.keyword)}`,
      `city=${encodeURIComponent(this.data.activeCity)}`,
      `district=${encodeURIComponent(this.data.activeDistrict)}`,
      `type=${encodeURIComponent(this.data.activeType)}`
    ].join("&");
    wx.navigateTo({ url: `/pages/bases/bases?${query}` });
  },

  startCalculation() {
    wx.navigateTo({ url: "/pages/flow/flow" });
  },

  openDashboard() {
    wx.navigateTo({ url: "/pages/dashboard/dashboard" });
  },

  openMaterials() {
    const url = encodeURIComponent("https://xiaoxuanvip.com/library");
    wx.navigateTo({ url: `/pages/webview/webview?title=${encodeURIComponent("资料库")}&url=${url}` });
  }
});
