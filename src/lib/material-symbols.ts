/**
 * Google Material Symbols（Apache-2.0）内联路径表。
 *
 * 来源与许可：
 * - 许可：Google Material Symbols，Apache License 2.0
 *   （https://github.com/google/material-design-icons/blob/main/LICENSE）
 * - 路径数据取自 https://github.com/google/material-design-icons 的
 *   `symbols/web/<name>/materialsymbolsoutlined/<name>_24px.svg`（Outlined，24px 网格）。
 *
 * 红线：新增图标必须从上述仓库同名 SVG 取 `<path d>` 原值粘贴，
 * 禁止自绘、禁止改写数值（viewBox 统一为官方 0 -960 960 960 的 960 网格）。
 */

/** Material Symbols 官方 viewBox（960 网格，y 从 -960 起）。 */
export const MATERIAL_SYMBOL_VIEW_BOX = "0 -960 960 960";

export const MATERIAL_SYMBOLS = {
  /** symbols/web/expand_more/materialsymbolsoutlined/expand_more_24px.svg */
  expand_more: "M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z",
  /** symbols/web/expand_less/materialsymbolsoutlined/expand_less_24px.svg */
  expand_less: "m296-345-56-56 240-240 240 240-56 56-184-184-184 184Z",
  /** symbols/web/content_copy/materialsymbolsoutlined/content_copy_24px.svg */
  content_copy:
    "M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z",
  /** symbols/web/check/materialsymbolsoutlined/check_24px.svg */
  check: "M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z",
  /** symbols/web/link/materialsymbolsoutlined/link_24px.svg（导入链接行首图标） */
  link: "M440-280H280q-83 0-141.5-58.5T80-480q0-83 58.5-141.5T280-680h160v80H280q-50 0-85 35t-35 85q0 50 35 85t85 35h160v80ZM320-440v-80h320v80H320Zm200 160v-80h160q50 0 85-35t35-85q0-50-35-85t-85-35H520v-80h160q83 0 141.5 58.5T880-480q0 83-58.5 141.5T680-280H520Z",
  /** symbols/web/explosion/materialsymbolsoutlined/explosion_24px.svg（源卡片「增加当量」图标） */
  explosion:
    "m480-281 59-59h81v-81l59-59-59-59v-81h-81l-59-59-59 59h-81v81l-59 59 59 59v81h81l59 59Zm0 253L346-160H160v-186L28-480l132-134v-186h186l134-132 134 132h186v186l132 134-132 134v186H614L480-28Zm0-112 100-100h140v-140l100-100-100-100v-140H580L480-820 380-720H240v140L140-480l100 100v140h140l100 100Zm0-340Z",
  /** symbols/web/ac_unit/materialsymbolsoutlined/ac_unit_24px.svg（卡片「冷却」投票图标） */
  ac_unit:
    "M440-80v-166L310-118l-56-56 186-186v-80h-80L174-254l-56-56 128-130H80v-80h166L118-650l56-56 186 186h80v-80L254-786l56-56 130 128v-166h80v166l130-128 56 56-186 186v80h80l186-186 56 56-128 130h166v80H714l128 130-56 56-186-186h-80v80l186 186-56 56-130-128v166h-80Z",
  /** symbols/web/download/materialsymbolsoutlined/download_24px.svg（播放器卡片「下载」按钮图标） */
  download:
    "M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z",
} as const;

export type MaterialSymbolName = keyof typeof MATERIAL_SYMBOLS;
