import Link from "next/link";
import Icon from "@/components/Icon";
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
 * 卡片（宽列排版）：≥1024px 左区（名称 + 版本 + 支持平台）与右区（主按钮「下载」
 * = `playerDownloadUrl(repoUrl)`（派生 = repoUrl + '/releases'，新窗口 target=_blank rel=noopener，
 * .btn 自带 min-height 44）+ 可选「国内镜像」弱化入口（仅当 `PLAYER_MIRROR_PREFIX` 非空，
 * 即 `mirrorUrl !== null`；前缀为空时不渲染任何镜像入口，代码里不写死任何第三方加速域名）
 * + 三态投票按钮区（点赞 / 点踩 / 未选择，计数与自身高亮由服务端算好传给客户端组件））
 * 同一行（右区靠右）；<1024px 自然上下堆叠，不横向溢出。
 *
 * 卡片底部弱化行 `发布者 {掩码地址|团队录入} · {相对时间}`（小字，见 `PublisherMeta`；
 * seed 数据无提交人 ⇒ 写「团队录入」，不编造地址），此行之后卡片内不再有按钮。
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
        {/* 区块右上角提交入口：官方 add 图标，44×44 触控 */}
        <Link
          className="icon-btn"
          href="/submit?type=player"
          aria-label="提交新播放器"
          title="提交新播放器"
          data-testid="players-submit"
        >
          <Icon name="add" size={20} />
        </Link>
      </div>

      {players.length === 0 ? (
        <div className="notice notice-empty" data-testid="players-empty">
          还没有社区提交的播放器。
          <Link className="btn" href="/submit?type=player">
            提交播放器
          </Link>
        </div>
      ) : (
        <div className="players-list">
          {players.map((p) => {
            const downloadUrl = playerDownloadUrl(p.repoUrl);
            const mirrorUrl = p.mirrorUrl;
            return (
              <article className="player-card" key={p.id} data-player-id={p.id}>
                {/* 宽列横排（≥1024 同一行）：左区 = 名称 + 版本 + 支持平台；右区 = 下载 + 投票 */}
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

                  <div className="player-side">
                    <div className="player-action">
                      <a
                        className="btn btn-primary player-download"
                        href={downloadUrl}
                        target="_blank"
                        rel="noopener"
                        data-testid="player-download"
                      >
                        <Icon name="download" size={18} />
                        下载
                      </a>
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
                    </div>

                    <PlayerVoteButtons
                      playerId={p.id}
                      heat={p.heat}
                      cool={p.cool}
                      mine={p.mine}
                      address={address}
                    />
                  </div>
                </div>

                {/* 底部弱化行：发布者（掩码地址；无地址写「团队录入」）· 相对时间 —— 弱于下载/投票，
                    此行之后卡片内不再有按钮 */}
                <PublisherMeta
                  address={p.submittedByAddress}
                  at={p.createdAt}
                  fallback="团队录入"
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
