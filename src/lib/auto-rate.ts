/**
 * 评级自动判定（v1.0.5，Kevin 2026-12-06）：**用户不填评级**，
 * 由服务端在登记时读源文档判定，落库后以库为准（提交请求里的任何 `rate` 一律忽略）。
 *
 * 判定规则（写死，无歧义）：
 *
 * | protocol | 依据                     | 结果                                   |
 * | -------- | ------------------------ | -------------------------------------- |
 * | `ppp`    | 文档 `meta.mature`       | true → NC-17；false / 缺失 → 未分级     |
 * | `hpp`    | 无（第三方模块，信不过） | **一律 NC-17**（`meta.mature=false` 也不放宽） |
 * | `l0`     | 文档 `peer.mature`       | true → NC-17；否则 → 未分级             |
 * | `null`   | 无法识别                 | **NC-17**（按最严）                     |
 *
 * 子字母确定性不变：`rate = sha256(源 URL) % 2` 在该类的两个导入字母里选
 * （未分级 c→d、NC-17 w→x），实现见 `ppp-uri.ts: rateFor()`。
 */
import { rateClass, rateFor } from "@/lib/ppp-uri";
import type { SourceProtocol } from "@/lib/source-detect";

/** 判定结果的两档（`rate` 只落字母；档位由字母推导，不落库）。 */
export type AutoRateTier = "nc17" | "unrated";

export type AutoRateVerdict = {
  /** 落库用的评级字母（`c`/`d` 或 `w`/`x`）。 */
  rate: string;
  tier: AutoRateTier;
  /** 短类名展示（`NC-17` / `未分级`）。 */
  label: "NC-17" | "未分级";
  /** 判定来源（一句话，可单独展示）。 */
  reason: string;
  /** 完整展示串：`自动判定：NC-17（HPP 模块：一律最严）`。 */
  summary: string;
};

/** 判定来源文案（成功页 / 列表 / 详情共用，保证同一口径）。 */
export function autoRateReason(protocol: SourceProtocol | null): string {
  switch (protocol) {
    case "ppp":
      return "PPP 插件：按文档 meta.mature 判定";
    case "hpp":
      return "HPP 模块：一律最严";
    case "l0":
      return "静态源：按文档 peer.mature 判定";
    default:
      return "无法识别协议：按最严";
  }
}

/** 档位 → 短类名。 */
function tierLabel(tier: AutoRateTier): "NC-17" | "未分级" {
  return tier === "nc17" ? "NC-17" : "未分级";
}

/** 档位 + 来源 → `自动判定：<类名>（<来源>）`。 */
export function autoRateSummary(tier: AutoRateTier, reason: string): string {
  return `自动判定：${tierLabel(tier)}（${reason}）`;
}

/**
 * 按文档判定评级（唯一入口）。
 *
 * @param url      源地址（子字母 = `sha256(url) % 2`，确定性）
 * @param protocol 自动识别出的协议（`ppp` / `hpp` / `l0` / null）
 * @param mature   文档自述成人标记（`ppp` 取 `meta.mature`、`l0` 取 `peer.mature`）
 */
export function autoRate(
  url: string,
  protocol: SourceProtocol | null,
  mature: boolean | null
): AutoRateVerdict {
  let tier: AutoRateTier;
  if (protocol === "hpp") {
    // 第三方 HPP 模块 = 远程代码安装，信不过：定死最严，**不因 meta.mature=false 放宽**。
    tier = "nc17";
  } else if (protocol === "ppp") {
    // PPP 原生插件：按文档 meta.mature 判定（true → NC-17，false / 缺失 → 未分级）。
    tier = mature === true ? "nc17" : "unrated";
  } else if (protocol === "l0") {
    // 静态 JSON：peer.mature === true → NC-17，否则未分级。
    tier = mature === true ? "nc17" : "unrated";
  } else {
    // 识别不了形态 → 按最严。
    tier = "nc17";
  }
  const reason = autoRateReason(protocol);
  return {
    rate: rateFor(url, tier),
    tier,
    label: tierLabel(tier),
    reason,
    summary: autoRateSummary(tier, reason),
  };
}

/**
 * 库里已有行（`protocol` + `rate`）→ 展示用判定串；与自动判定口径不一致的历史行返回 null
 * （如 id=1 的 `hpp`+`c` 旧数据、或手工填过 G/PG/R 的老记录 —— 一律不冒充「自动判定」）。
 */
export function autoRateSummaryOfRow(
  protocol: string | null,
  rate: string | null
): string | null {
  const tier = rateClass(rate);
  if (tier !== "nc17" && tier !== "unrated") return null;
  if (protocol === "hpp") {
    // HPP 恒 NC-17；对不上（如历史 hpp + c）就不显示判定串。
    return tier === "nc17" ? autoRateSummary(tier, autoRateReason("hpp")) : null;
  }
  if (protocol === "ppp" || protocol === "l0") {
    return autoRateSummary(tier, autoRateReason(protocol));
  }
  // protocol 为 NULL：按最严只会得到 NC-17；未分级的 NULL 行是历史数据。
  return tier === "nc17" ? autoRateSummary(tier, autoRateReason(null)) : null;
}
