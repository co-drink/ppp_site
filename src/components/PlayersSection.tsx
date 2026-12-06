import { PLAYERS } from "@/data/players";

/**
 * 「支持 PPP 的播放器」区块（P2，server component）。
 *
 * 与首页「社区媒体源」并列（≥1024px 左右两列，<1024px 上下堆叠、排在媒体源之后）。
 * `downloadUrl === null` → 禁用态「即将提供」按钮（原生 disabled，不可聚焦/激活；
 * 同时保留 aria-disabled + title 说明）+ 小字备注；
 * 有地址时 → 普通 `<a>` 新窗口打开（target=_blank rel=noopener）。
 */
export default function PlayersSection() {
  return (
    <section id="players" className="home-players" aria-labelledby="players-title">
      <h2 className="section-title" id="players-title">
        支持 PPP 的播放器
      </h2>
      <div className="players-list">
        {PLAYERS.map((p) => {
          const url = p.downloadUrl;
          const pending = url === null;
          const note = p.note ?? (pending ? "内测中" : "");
          return (
            <article className="player-card" key={p.id} data-player-id={p.id}>
              <div className="player-head">
                <h3 className="player-name">{p.name}</h3>
                <span className="player-version">v{p.version}</span>
              </div>
              <p className="player-meta">支持平台：{p.platforms.join("、")}</p>
              <div className="player-action">
                {url === null ? (
                  <>
                    <button
                      type="button"
                      className="btn player-pending"
                      disabled
                      aria-disabled="true"
                      title="暂无公开下载地址，内测中"
                    >
                      即将提供
                    </button>
                    <p className="player-note">{note}</p>
                  </>
                ) : (
                  <>
                    <a className="btn" href={url} target="_blank" rel="noopener">
                      获取播放器
                    </a>
                    {note && <p className="player-note">{note}</p>}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
