import Icon from "@/components/Icon";
import SubmitTrigger from "@/components/SubmitTrigger";
import PlayerVoteButtons from "@/components/PlayerVoteButtons";
import PublisherMeta from "@/components/PublisherMeta";
import { playerDownloadUrl, listPlayers } from "@/lib/players";
import { getSessionAddress } from "@/lib/session";

/**
 * 「支持 PPP 的播放器」区块（server component）。
 *
 * 数据来自真实数据层 `listPlayers(address)`（players + player_votes 聚合），
 * **不再用 `src/data/players.ts` 的静态数组**。
 *
 * 卡片（右上投票 + 右下下载的两角布局，Kevin 2026-12-07 定）：
 *   - 右上角 = 三态投票按钮（点赞 / 点踩，两行竖排、无 "/" 分隔，绝对定位在 .player-card 右上）；
 *   - 左区 = 名称 + 版本 + 支持平台（右侧留白，绝不压到投票按钮下）；
 *   - 右下角 = 下载 = `playerDownloadUrl(repoUrl)`（派生 = repoUrl + '/releases'，
 *     「图标(18px) + 下载文字」的蓝色主按钮 `btn btn-primary player-download`，
 *     target=_blank rel=noopener）
 *     + 可选「国内镜像」弱化入口（仅当 `PLAYER_MIRROR_PREFIX` 非空，即 `mirrorUrl !== null`；
 *     前缀为空时不渲染任何镜像入口，代码里不写死任何第三方加速域名），镜像恒在下载按钮**左侧**；
 *   - 底部行 = 发布者弱化行 + 上面的右下动作区（同一 flex 行，互不重叠）。
 *   计数与自身高亮由服务端算好传给客户端组件；<1024px 自然上下堆叠，不横向溢出。
 *
 * 卡片底部弱化行 `👤 {掩码地址|团队录入} · {相对时间}`（小字，见 `PublisherMeta`；「发布者」三字
 * 已换成官方 person 小人图标，语义由 `aria-label="发布者"` 承担；seed 数据无提交人 ⇒ 写「团队录入」，
 * 不编造地址），此行之后卡片内不再有按钮。
 *
 * 与首页「社区媒体源」上下堆叠、播放器在上（Kevin 2026-12-06 定：卡片一律单列满宽，不再左右并列；
 * 2026-12-07 定：卡内改宽列横排）。
 */
export default async function PlayersSection() {
  const address = await getSessionAddress();
  const players = await listPlayers(address);

  return (
    <section id="players" className="home-players" aria-labelledby="players-title">
      <div className="section-head">
        <h2 className="section-title" id="players-title">
          支持 PPP 的播放器
        </h2>
        {/* 区块右上角提交入口：官方 add 图标，44×44 触控（打开提交模态） */}
        <SubmitTrigger
          mode="player"
          className="icon-btn"
          ariaLabel="提交新播放器"
          testid="players-submit"
        >
          <Icon name="add" size={20} />
        </SubmitTrigger>
      </div>

      {players.length === 0 ? (
        <div className="notice notice-empty" data-testid="players-empty">
          还没有社区提交的播放器。
          <SubmitTrigger mode="player" className="btn">
            提交播放器
          </SubmitTrigger>
        </div>
      ) : (
        <div className="players-list">
          {players.map((p) => {
            const downloadUrl = playerDownloadUrl(p.repoUrl);
            const mirrorUrl = p.mirrorUrl;
            return (
              <article className="player-card" key={p.id} data-player-id={p.id}>
                {/* 投票（点赞 / 点踩）：DOM 直接挂在卡片下，由 CSS 绝对定位到卡片**右上角**
                    两行竖排；引导行 / 错误行留在普通流（卡片网格的独立一行） */}
                <PlayerVoteButtons
                  playerId={p.id}
                  heat={p.heat}
                  cool={p.cool}
                  mine={p.mine}
                  address={address}
                />

                {/* 左区：名称 + 版本 + 支持平台（右侧留白见 .player-main 的 margin-right，
                    避免与右上角绝对定位的投票按钮矩形相交） */}
                <div className="player-main">
                  <div className="player-info">
                    <div className="player-head">
                      <h3 className="player-name">{p.name}</h3>
                      {p.version && <span className="player-version">v{p.version}</span>}
                    </div>
                    <p className="player-meta">
                      支持平台：{p.platforms.length > 0 ? p.platforms.join("、") : "未注明"}
                    </p>
                  </div>
                </div>

                {/* 底部行：发布者信息（左）+ 右侧动作区（镜像 → 下载图标按钮）。
                    同一 flex 行 ⇒ 下载恒在卡片**右下角**，与 PublisherMeta 同行不相交；
                    行后卡片内不再有其他按钮。 */}
                <div className="player-card-foot">
                  <PublisherMeta
                    address={p.submittedByAddress}
                    at={p.createdAt}
                    fallback="团队录入"
                  />
                  <div className="player-action">
                    {/* 镜像入口只由 PLAYER_MIRROR_PREFIX 决定：空前缀 = mirrorUrl 为 null = 不渲染 */}
                    {mirrorUrl && (
                      <a
                        className="player-mirror"
                        href={mirrorUrl}
                        target="_blank"
                        rel="noopener"
                        data-testid="player-mirror"
                      >
                        国内镜像
                      </a>
                    )}
                    {/* 下载：图标(18) + 「下载」文字的蓝色主按钮（Kevin 2026-12-07 恢复文案），
                        新窗口打开派生的 releases 地址 */}
                    <a
                      className="btn btn-primary player-download"
                      href={downloadUrl}
                      target="_blank"
                      rel="noopener"
                      aria-label="下载"
                      title="下载"
                      data-testid="player-download"
                    >
                      <Icon name="download" size={18} />
                      下载
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
