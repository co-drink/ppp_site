import Link from "next/link";
import { matureFromRate } from "@/lib/ppp-uri";
import { buildSourceImportUri } from "@/lib/source-hash";
import { query } from "@/lib/db";
import { getSessionAddress } from "@/lib/session";
import { hexEncode, plainIntro } from "@/lib/plain";
import ImportPlayerButton from "@/components/ImportPlayerButton";
import ImportUriRow from "@/components/ImportUriRow";
import OriginalUrlRow from "@/components/OriginalUrlRow";
import PublisherMeta from "@/components/PublisherMeta";
import StakeButton from "@/components/StakeButton";

type SourceRow = {
  id: number;
  name: string;
  /** 自动识别结果；首页不展示，仅用于构造导入深链。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: string;
  trust_weight: string;
  sha256: string | null;
  /** 评级唯一字段：字母 a–x；首页只由它推导「仅限成人」提示。 */
  rate: string | null;
};

/**
 * 首页源列表（普通用户向）。
 *
 * 只回答三件事：这是什么源（名称 + 一句通俗介绍）/ 能不能看（仅成人提示）/ 怎么用
 * （「导入到播放器」主按钮 + 导入链接行 + 更弱的「原始地址」行）。协议、哈希、源地址等工程细节一律不出现：
 * 复制值以 hex 形式放在 DOM 属性里，导入链接由浏览器端解码后交给播放器。
 *
 * 卡片底部另有元信息行 `发布者 {掩码地址|匿名提交} · {相对时间}`（弱化小字，见 `PublisherMeta`）。
 */
export default async function SourcesTab() {
  const rows = await query<SourceRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, trust_weight, sha256, rate " +
      "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
  );
  const address = await getSessionAddress();

  if (rows.length === 0) {
    return (
      <div className="notice notice-empty">
        <span>还没有人提交，来提交第一个源吧。</span>
        <Link className="btn btn-primary" href="/submit">
          我也要提交
        </Link>
      </div>
    );
  }

  return (
    <div className="card-list card-list-sources" data-testid="sources-list">
      {rows.map((s) => {
        const rate = typeof s.rate === "string" && s.rate ? s.rate : null;
        const importUri = buildSourceImportUri(s.url, s.sha256, rate);
        const intro = plainIntro(s.description);
        return (
          <article className="card" key={s.id} data-source-id={s.id}>
            <div className="card-head">
              <h3 className="card-title">{s.name}</h3>
              {matureFromRate(rate) && (
                <span className="badge-adult" data-testid="source-adult-badge">
                  仅限成人
                </span>
              )}
            </div>
            {intro && <p className="card-desc">{intro}</p>}
            <div className="card-primary">
              <ImportPlayerButton code={hexEncode(importUri)} />
            </div>
            {/* P1：导入链接（弱视觉，收起态；明文只在浏览器里点「展开」后才解码渲染） */}
            <ImportUriRow code={hexEncode(importUri)} />
            <div className="card-actions">
              {/* 原始地址行：单行省略、无展开、纯图标复制（弱于上面的导入链接行） */}
              <OriginalUrlRow code={hexEncode(s.url)} />
              <StakeButton sourceId={s.id} sourceName={s.name} address={address} />
            </div>
            {/* 元信息行：发布者（掩码地址；无地址写「匿名提交」）· 相对时间 —— 弱于主按钮 */}
            <PublisherMeta
              address={s.submitted_by_address}
              at={s.created_at}
              fallback="匿名提交"
            />
          </article>
        );
      })}
    </div>
  );
}
