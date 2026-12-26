import { matureFromRate } from "@/lib/ppp-uri";
import { buildSourceImportUriSafe } from "@/lib/source-hash";
import { query } from "@/lib/db";
import { getSessionAddress, isAdmin } from "@/lib/session";
import { hexEncode, plainIntro } from "@/lib/plain";
import Icon from "@/components/Icon";
import ImportPlayerButton from "@/components/ImportPlayerButton";
import UriBlock from "@/components/UriBlock";
import UriCopyButton from "@/components/UriCopyButton";
import OriginDialog from "@/components/OriginDialog";
import PublisherMeta from "@/components/PublisherMeta";
import FuelButton from "@/components/FuelButton";
import SourceVoteButtons from "@/components/SourceVoteButtons";
import { listPinRates, settleMany } from "@/lib/source-fuel";
import { listSourceVotes } from "@/lib/source-votes";
import StatsBadges from "@/components/StatsBadges";
import MirrorDialog from "@/components/MirrorDialog";
import ShareButton from "@/components/ShareButton";
import { getSourceStats } from "@/lib/source-stats";
import { mirrorFee } from "@/lib/fuel";
import SubmitTrigger from "@/components/SubmitTrigger";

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
  /** 稳定源标识（v1.1）：导入深链 `&id=` 的值，跨 URL / 内容变更不变。 */
  source_id: string;
};

/**
 * 首页源列表（普通用户向）。
 *
 * 只回答三件事：这是什么源（名称 + 一句通俗介绍）/ 能不能看（仅限成人提示）/ 怎么用
 * （「导入地址全文 + 复制 + 导入到播放器」合并成同一**核心行**，下面再给一行更弱的
 * 「发布者 · 原始地址」底部行）。协议、哈希、源地址等工程细节一律不出现：
 * 复制值以 hex 形式放在 DOM 属性里，导入链接由浏览器端解码后交给播放器。
 *
 * 满宽卡片排版（Kevin 2026-12-07 定）：头部行（名称 + 仅限成人徽标，**右上角**是「增加当量」
 * 加热按钮）→ 描述行 → 核心行（地址全文 + 复制 + 导入按钮同一行，左右等高对齐）→ 底部弱化行
 * `发布者 {掩码地址|匿名提交} · {相对时间}` + `原始地址` + 复制 + `短链 love3p.com/<sourceId>`
 * （纯文本 + 点击复制），**底部行之后不再有任何按钮**（「增加当量」已在头部右上）。
 */
export default async function SourcesTab() {
  const rows = await query<SourceRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, trust_weight, sha256, rate, source_id " +
      "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
  );
  const address = await getSessionAddress();
  // 备用域名（v1.1 `m=`）：按 position 升序取回来，拼进导入深链（`src` → `m`… → `sha256` → `id`）。
  const mirrorRows = await query<{ id: string; source_id: number; url: string }>(
    "select id, source_id, url from source_mirrors where deleted_at is null order by source_id, position asc"
  );
  const mirrorsBySource = new Map<number, Array<{ id: number; host: string }>>();
  for (const m of mirrorRows) {
    const list = mirrorsBySource.get(m.source_id) ?? [];
    list.push({ id: Number(m.id), host: m.url });
    mirrorsBySource.set(m.source_id, list);
  }
  // 源统计（CR-源统计stats能力与日更口径 §3.3）：**服务端**惰性取，绝不从浏览器打上游。
  // 单源失败返回 null（该卡不显示统计行），一个源出错不影响整页。
  const statsList = await Promise.all(
    rows.map((s) => getSourceStats(s.id).catch(() => null))
  );
  // 按 id 索引：下面的渲染走「排序后的 ordered」，不能再按下标取统计（否则徽标会串到别的卡）
  const statsById = new Map(rows.map((r, i) => [r.id, statsList[i] ?? null]));

  // 燃料账户（惰性结算 PIN 消耗）→ PIN 火力 → 点赞/点踩
  const fuelById = await settleMany(rows.map((r) => r.id));
  const pinRateById = await listPinRates(); // 结算后重读：烧空的 PIN 已被删
  const voteById = await listSourceVotes(
    rows.map((r) => r.id),
    address ? address : null
  );
  // 排序（Kevin）：有 PIN 的在前，PIN 内按火力（FUEL/天）降序；其余按 trust_weight 降序
  const ordered = [...rows].sort((a, b) => {
    const pa = pinRateById.get(a.id);
    const pb = pinRateById.get(b.id);
    if (pa !== undefined && pb !== undefined) return pb - pa;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return Number(b.trust_weight ?? 0) - Number(a.trust_weight ?? 0);
  });
  // 管理员编辑入口：**服务端判定**，非管理员连元素都不渲染（不是 CSS 隐藏），
  // 所以未登录 SSR HTML / RSC payload 里绝不出现 data-testid="source-admin-edit"。
  const admin = isAdmin(address);

  if (rows.length === 0) {
    return (
      <div className="notice notice-empty">
        <span>还没有人提交，来提交第一个源吧。</span>
        <SubmitTrigger mode="source" className="btn btn-primary">
          我也要提交
        </SubmitTrigger>
      </div>
    );
  }

  return (
    <div className="card-list card-list-sources" data-testid="sources-list">
      {ordered.map((s, i) => {
        const rate = typeof s.rate === "string" && s.rate ? s.rate : null;
        const mirrorList = mirrorsBySource.get(s.id) ?? [];
        const mirrors = mirrorList.map((m) => m.host);
        // Safe 版：镜像再多也不会让首页 500（超 2048 时从尾部退镜像），极端脏数据返回 null
        const built = buildSourceImportUriSafe(s.url, s.sha256, rate, s.source_id, mirrors);
        const importUri = built?.uri ?? "";
        // 实际接入的镜像（可能被退掉几条）——加号按钮的「已有 N 个」与下一档价格按它算
        const activeMirrors = built?.mirrors ?? [];
        const intro = plainIntro(s.description);
        const statRow = statsById.get(s.id) ?? null;
        // 备用域名入口 = 导入地址末尾的圆形 i 按钮（对所有人可见，列表是公开信息；
        // 添加需登录、移除限发布者/管理员）。价格 = 下一条的斐波那契档。
        const nextMirrorFee = mirrorFee(activeMirrors.length + 1);
        return (
          <article className="card" key={s.id} data-source-id={s.id}>
            {/* 头部行：左 = 名称 +（必要时）仅限成人徽标；右上角 = 「增加当量」加热按钮 */}
            <div className="card-head">
              <h3 className="card-title">{s.name}</h3>
              {matureFromRate(rate) && (
                <span className="badge-adult" data-testid="source-adult-badge">
                  <Icon name="18_up_rating" size={13} className="badge-adult-icon" />
                  仅限成人
                </span>
              )}
              <div className="card-head-actions">
                <StatsBadges stats={statsById.get(s.id) ?? null} />
                <FuelButton
                  sourceId={s.id}
                  sourceName={s.name}
                  consumed={fuelById.get(s.id)?.consumed ?? 0}
                  balance={fuelById.get(s.id)?.balance ?? 0}
                  pinRate={pinRateById.get(s.id) ?? null}
                  address={address}
                  canPin={
                    admin ||
                    (!!address &&
                      !!s.submitted_by_address &&
                      s.submitted_by_address.toLowerCase() === address.toLowerCase())
                  }
                />
                <SourceVoteButtons
                  sourceId={s.id}
                  up={voteById.get(s.id)?.up ?? 0}
                  down={voteById.get(s.id)?.down ?? 0}
                  mine={voteById.get(s.id)?.mine ?? null}
                  address={address}
                />
              </div>
            </div>
            {intro && <p className="card-desc">{intro}</p>}
            {/* 核心行（同一 flex 行）：导入地址**始终全文**（行数随宽度 2–5 行）+ 复制 + 「导入到播放器」。
                .card-core align-items:stretch ⇒ 左侧地址块决定行高，右侧按钮伸满同高、上下沿对齐。
                明文只在浏览器端 useEffect 解码（SSR HTML / RSC payload 无 ppp://） */}
            <div className="card-core">
              {importUri ? (
                <>
                  {/* 地址块：折叠态 2 行（与主按钮同高），溢出时右下角出「展开/收起」 */}
                  <UriBlock code={hexEncode(importUri)} />
                  {/* 右侧两枚 22px 图标按钮，上下两行，整体 44 高 = 主按钮高度 */}
                  <div className="uri-tools" data-testid="uri-tools">
                    <MirrorDialog
                      sourceId={s.id}
                      sourceName={s.name}
                      nextFee={nextMirrorFee}
                      mirrors={mirrorList}
                      loggedIn={!!address}
                      canRemove={
                        admin ||
                        (!!address &&
                          !!s.submitted_by_address &&
                          s.submitted_by_address.toLowerCase() === address.toLowerCase())
                      }
                    />
                    <UriCopyButton
                      code={hexEncode(importUri)}
                      notice={
                        activeMirrors.length > 0
                          ? `地址已更新（已含 ${activeMirrors.length} 个备用域名），请重新导入播放器`
                          : null
                      }
                    />
                  </div>
                  <ImportPlayerButton code={hexEncode(importUri)} rate={rate} sourceName={s.name} />
                  <ShareButton
                    sourceName={s.name}
                    shortUrl={`https://love3p.com/${s.source_id}`}
                    code={hexEncode(importUri)}
                    intro={intro}
                    mature={matureFromRate(rate)}
                    stats={statRow ? { items: statRow.items, dailyNew: statRow.dailyNew } : null}
                  />
                </>
              ) : (
                <p className="card-desc" data-testid="source-uri-unavailable">
                  该源的导入地址暂时无法生成，请联系管理员。
                </p>
              )}
              {admin && (
                <a
                  className="admin-edit"
                  href={`/admin?edit=${s.id}`}
                  aria-label="编辑该源（管理员）"
                  title="编辑该源（管理员）"
                  data-testid="source-admin-edit"
                >
                  <Icon name="edit" size={20} />
                </a>
              )}
            </div>
            {/* 底部弱化行：发布者 · 相对时间 + 原始地址 + 复制；此行之后卡片内不再有按钮
                （原底部的「增加当量」已移到头部右上） */}
            <div className="card-foot">
              {/* 元信息行：发布者（掩码地址；无地址写「匿名提交」）· 相对时间 —— 弱于核心行 */}
              <PublisherMeta
                address={s.submitted_by_address}
                at={s.created_at}
                fallback="匿名提交"
              />
              {/* 原始地址：卡片上只留一枚地球按钮，完整地址与复制进模态框 */}
              <OriginDialog code={hexEncode(s.url)} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
