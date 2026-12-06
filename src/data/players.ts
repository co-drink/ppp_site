/**
 * 支持 PPP 的播放器清单（P2）。
 *
 * `downloadUrl` 为 `null` 表示**暂无公开下载地址**：UI 渲染禁用态「即将提供」，
 * 严禁在这里编造任何 URL（LunaBox 目前只在内测，没有公开下载页）。
 */
export type PppPlayer = {
  id: string;
  name: string;
  platforms: string[];
  version: string;
  downloadUrl: string | null;
  note?: string;
};

export const PLAYERS: PppPlayer[] = [
  {
    id: "lunabox",
    name: "LunaBox",
    platforms: ["macOS"],
    version: "1.0.0",
    downloadUrl: null,
    note: "内测中",
  },
];
