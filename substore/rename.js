function operator(proxies, targetPlatform, context) {
  // ================= 配置区 =================
  const FILTER_KEYS = [
    "套餐", "到期", "有效期", "剩余", "已用", "过期", "失联", "测试",
    "官方", "网址", "客服", "网站", "获取订阅", "流量", "下次", "官址",
    "联系", "邮箱", "工单"
  ];

  // 如果你希望强制统一成某个机场名（比如「昆仑」），填 "昆仑"；留空则按各节点自带的订阅名自动显示
  const MANUAL_AIRPORT_NAME = "";

  const REGIONS = [
    { code: "HK", flag: "🇭🇰", zh: "香港", regex: /(^|[^A-Za-z])(HK|HKG|Hong\s*Kong|Hongkong|香港)([^A-Za-z]|$)/i, index: 1 },
    { code: "TW", flag: "🇨🇳", zh: "台湾", regex: /(^|[^A-Za-z])(TW|台湾|台灣|Taiwan)([^A-Za-z]|$)/i, index: 2 },
    { code: "JP", flag: "🇯🇵", zh: "日本", regex: /(^|[^A-Za-z])(JP|日本|Japan|东京|大阪)([^A-Za-z]|$)/i, index: 3 },
    { code: "SG", flag: "🇸🇬", zh: "新加坡", regex: /(^|[^A-Za-z])(SG|新加坡|Singapore|狮城)([^A-Za-z]|$)/i, index: 4 },
    { code: "US", flag: "🇺🇸", zh: "美国", regex: /(^|[^A-Za-z])(US|美国|United\s*States|USA|洛杉矶|纽约|硅谷)([^A-Za-z]|$)/i, index: 5 },
    { code: "KR", flag: "🇰🇷", zh: "韩国", regex: /(^|[^A-Za-z])(KR|韩国|Korea)([^A-Za-z]|$)/i, index: 6 },
    { code: "GB", flag: "🇬🇧", zh: "英国", regex: /(^|[^A-Za-z])(UK|GB|英国|United\s*Kingdom|伦敦)([^A-Za-z]|$)/i, index: 7 },
    { code: "DE", flag: "🇩🇪", zh: "德国", regex: /(^|[^A-Za-z])(DE|德国|Germany|法兰克福)([^A-Za-z]|$)/i, index: 8 }
  ];
  // =========================================

  const PROTECT_WORDS = /^(HKT|HGC|HKBN|IPLC|IEPL|BGP|CN2|GIA|GT|ISP|VPS|SS|SSR|VMESS|VLESS|TROJAN|HYSTERIA2?|TUIC|ANYTLS)$/i;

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

  // 温和剥离：保留有效名称，不误伤缩写，支持多机场各种花式命名
  function getFeature(name, airport) {
    let n = name;

    // 1. 去掉已有的括号机场名（「」/『』/【】/[]）
    n = n.replace(/「[^」]*」|『[^』]*』|【[^】]*】|\[[^\]]*\]/g, " ");

    // 2. 去掉国旗表情
    n = n.replace(/(?:[\uD83C][\uDDE6-\uDDFF]){2}/g, " ");

    // 3. 去掉末尾序号（01、02、1、2、#1、节点1等）
    n = n
      .replace(/(?:#|节点|Node)\s*\d{1,3}\s*$/i, " ")
      .replace(/\d{1,3}\s*$/, " ");

    // 4. 按常见分隔符切词
    const tokens = n.split(/[|·\-_,\s\/\\:：]+/).filter(Boolean);

    const kept = [];
    for (const raw of tokens) {
      const tok = raw.trim();
      if (!tok) continue;

      // 保护有效缩写
      if (PROTECT_WORDS.test(tok)) {
        kept.push(tok.toUpperCase());
        continue;
      }

      // 去掉与机场名完全相同的词
      if (airport && tok.toLowerCase() === airport.toLowerCase()) continue;

      // 去掉地区词
      let isRegionOnly = false;
      for (const r of REGIONS) {
        const stripped = tok
          .replace(/HK|HKG|Hong\s*Kong|Hongkong|香港|TW|台湾|台灣|Taiwan|JP|日本|Japan|东京|大阪|SG|新加坡|Singapore|狮城|US|美国|USA|United\s*States|KR|韩国|Korea|UK|GB|英国|United\s*Kingdom|DE|德国|Germany/gi, "");
        if (stripped.trim() === "" && stripped !== tok) {
          isRegionOnly = true;
          break;
        }
      }
      if (isRegionOnly) continue;

      // 去掉开头的纯英文乱码前缀（如 HkKL、hk、CMLiu 等），但受保护缩写已放行
      if (/^[A-Za-z]{2,6}$/.test(tok) && /^[a-z][A-Za-z]*$/.test(tok)) continue;

      kept.push(tok);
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
