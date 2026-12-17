function operator(proxies, targetPlatform, context) {
  // ================= 配置区 =================
  const FILTER_KEYS = [
    "套餐", "到期", "有效期", "剩余", "已用", "过期", "失联", "测试",
    "官方", "网址", "客服", "网站", "获取订阅", "流量", "下次", "官址",
    "联系", "邮箱", "工单"
  ];

  const MANUAL_AIRPORT_NAME = ""; // 留空自动读取订阅名，填 "昆仑" 可强制覆盖

  const REGIONS = [
    { code: "HK", flag: "🇭🇰", zh: "香港", regex: /HK|HKG|Hong\s*Kong|Hongkong|香港/i, index: 1 },
    { code: "TW", flag: "🇨🇳", zh: "台湾", regex: /TW|台湾|台灣|Taiwan/i, index: 2 },
    { code: "JP", flag: "🇯🇵", zh: "日本", regex: /JP|日本|Japan/i, index: 3 },
    { code: "SG", flag: "🇸🇬", zh: "新加坡", regex: /SG|新加坡|Singapore|狮城/i, index: 4 },
    { code: "US", flag: "🇺🇸", zh: "美国", regex: /US|美国|United\s*States|USA/i, index: 5 },
    { code: "KR", flag: "🇰🇷", zh: "韩国", regex: /KR|韩国|Korea/i, index: 6 },
    { code: "GB", flag: "🇬🇧", zh: "英国", regex: /UK|GB|英国|United\s*Kingdom/i, index: 7 },
    { code: "DE", flag: "🇩🇪", zh: "德国", regex: /DE|德国|Germany/i, index: 8 }
  ];
  // =========================================

  function cleanAirport(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(?:「([^」]+)」|『([^』]+)』|【([^】]+)】|\[([^\]]+)\])$/);
    return match ? match.slice(1).find(Boolean).trim() : text;
  }

  function formatAirport(value) {
    const a = cleanAirport(value);
    return a ? "「" + a + "」" : "";
  }

  function getContextAirport() {
    if (MANUAL_AIRPORT_NAME) return MANUAL_AIRPORT_NAME;
    const source = context && context.source;
    if (!source || typeof source !== "object") return "";
    const keys = Object.keys(source).filter(k => k && !k.startsWith("_") && k !== "$file");
    if (keys.length !== 1) return "";
    const sub = source[keys[0]] || {};
    return cleanAirport(sub.displayName) || cleanAirport(sub.name) || cleanAirport(keys[0]);
  }

  const fallbackAirport = getContextAirport();

  function getRegion(name) {
    for (const r of REGIONS) {
      if (r.regex.test(name)) return r;
    }
    return { code: "UN", flag: "🏳️", zh: "未知", index: 99 };
  }

  function getFeature(name, airport) {
    let n = name;

    // 1. 去已有括号机场名
    n = n.replace(/「[^」]*」|『[^』]*』|【[^】]*】|\[[^\]]*\]/g, " ");

    // 2. 去国旗
    n = n.replace(/(?:[\uD83C][\uDDE6-\uDDFF]){2}/g, " ");

    // 3. 去掉明确编号 #1 / 节点1 / Node1
    n = n.replace(/(?:#|节点|Node)\s*\d+\s*/gi, " ");

    // 4. 去“中文/英文后面的 1-3 位数字”，例如 高速05、家宽02、东京04、CMCU01
    n = n.replace(/([A-Za-z\u4E00-\u9FFF])0?\d{1,3}(?=$|[\s|·\-_,])/g, "$1 ");

    // 5. 按分隔符切词
    const tokens = n.split(/[|·\-_,\s\/\\:：]+/).filter(Boolean);

    const kept = [];
    for (let tok of tokens) {
      tok = tok.trim();
      if (!tok) continue;

      // 去掉与机场名相同的词
      if (airport && tok.toLowerCase() === airport.toLowerCase()) continue;

      // 判断是否纯地区词
      const stripped = tok.replace(
        /HK|HKG|Hong\s*Kong|Hongkong|香港|TW|台湾|台灣|Taiwan|JP|日本|Japan|SG|新加坡|Singapore|狮城|US|美国|United\s*States|USA|KR|韩国|Korea|UK|GB|英国|United\s*Kingdom|DE|德国|Germany/gi,
        ""
      ).trim();

      // 纯地区词直接丢弃
      if (stripped === "" && stripped !== tok) continue;

      // 如果是 JPKL / HkKL 这种：去掉前面地区代码，保留后面的 KL
      let cleaned = tok.replace(/^(HK|TW|JP|SG|US|KR|UK|GB|DE)(?=[A-Za-z]{2,})/i, "");
      cleaned = cleaned.replace(/^(香港|台湾|台灣|日本|新加坡|美国|韩国|英国|德国)/, "");
      cleaned = cleaned.trim();

      if (!cleaned) continue;

      // 去掉残余纯数字
      if (/^0?\d{1,3}$/.test(cleaned)) continue;

      kept.push(cleaned);
    }

    return kept.join(" ").trim() || "节点";
  }

  const groups = {};

  proxies.forEach(p => {
    const originalName = String(p.name || "");
    if (FILTER_KEYS.some(key => originalName.includes(key))) return;

    const airport = cleanAirport(p._subDisplayName) || cleanAirport(p._subName) || fallbackAirport;
    const region = getRegion(originalName);
    const feature = getFeature(originalName, airport);
    const groupKey = `${region.code}_${feature}`;

    if (!groups[groupKey]) {
      groups[groupKey] = { region, feature, items: [] };
    }
    groups[groupKey].items.push({ proxy: p, airport });
  });

  const result = [];
  const sortedGroups = Object.values(groups).sort((a, b) => {
    if (a.region.index !== b.region.index) return a.region.index - b.region.index;
    return a.feature.localeCompare(b.feature, "zh-CN");
  });

  sortedGroups.forEach(group => {
    group.items.forEach((item, index) => {
      const seq = String(index + 1).padStart(2, "0");
      const airportLabel = formatAirport(item.airport);
      const parts = [];
      if (airportLabel) parts.push(airportLabel);
      parts.push(group.region.flag);
      parts.push(group.region.zh);
      parts.push(group.feature);
      parts.push(seq);
      item.proxy.name = parts.join(" ").trim();
      result.push(item.proxy);
    });
  });

  return result;
}
