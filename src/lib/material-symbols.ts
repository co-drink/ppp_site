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
  /** symbols/web/add/materialsymbolsoutlined/add_24px.svg（区块标题行右上角「提交」入口图标） */
  add: "M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z",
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
  /** symbols/web/explosion/materialsymbolsoutlined/explosion_24px.svg（历史：源卡片「增加当量」图标，现改用 local_fire_department；条目保留待统一清理） */
  explosion:
    "m480-281 59-59h81v-81l59-59-59-59v-81h-81l-59-59-59 59h-81v81l-59 59 59 59v81h81l59 59Zm0 253L346-160H160v-186L28-480l132-134v-186h186l134-132 134 132h186v186l132 134-132 134v186H614L480-28Zm0-112 100-100h140v-140l100-100-100-100v-140H580L480-820 380-720H240v140L140-480l100 100v140h140l100 100Zm0-340Z",
  /** symbols/web/ac_unit/materialsymbolsoutlined/ac_unit_24px.svg（历史：卡片「冷却」投票图标，现改用 thumb_down；条目保留待统一清理） */
  ac_unit:
    "M440-80v-166L310-118l-56-56 186-186v-80h-80L174-254l-56-56 128-130H80v-80h166L118-650l56-56 186 186h80v-80L254-786l56-56 130 128v-166h80v166l130-128 56 56-186 186v80h80l186-186 56 56-128 130h166v80H714l128 130-56 56-186-186h-80v80l186 186-56 56-130-128v166h-80Z",
  /** symbols/web/local_fire_department/materialsymbolsoutlined/local_fire_department_24px.svg（源卡片「增加当量」按钮图标） */
  local_fire_department:
    "M240-400q0 52 21 98.5t60 81.5q-1-5-1-9v-9q0-32 12-60t35-51l113-111 113 111q23 23 35 51t12 60v9q0 4-1 9 39-35 60-81.5t21-98.5q0-50-18.5-94.5T648-574q-20 13-42 19.5t-45 6.5q-62 0-107.5-41T401-690q-39 33-69 68.5t-50.5 72Q261-513 250.5-475T240-400Zm240 52-57 56q-11 11-17 25t-6 29q0 32 23.5 55t56.5 23q33 0 56.5-23t23.5-55q0-16-6-29.5T537-292l-57-56Zm0-492v132q0 34 23.5 57t57.5 23q18 0 33.5-7.5T622-658l18-22q74 42 117 117t43 163q0 134-93 227T480-80q-134 0-227-93t-93-227q0-129 86.5-245T480-840Z",
  /** symbols/web/thumb_up/materialsymbolsoutlined/thumb_up_24px.svg（播放器卡片「点赞」投票图标） */
  thumb_up:
    "M720-120H280v-520l280-280 50 50q7 7 11.5 19t4.5 23v14l-44 174h258q32 0 56 24t24 56v80q0 7-2 15t-4 15L794-168q-9 20-30 34t-44 14Zm-360-80h360l120-280v-80H480l54-220-174 174v406Zm0-406v406-406Zm-80-34v80H160v360h120v80H80v-520h200Z",
  /** symbols/web/thumb_down/materialsymbolsoutlined/thumb_down_24px.svg（播放器卡片「点踩」投票图标） */
  thumb_down:
    "M240-840h440v520L400-40l-50-50q-7-7-11.5-19t-4.5-23v-14l44-174H120q-32 0-56-24t-24-56v-80q0-7 2-15t4-15l120-282q9-20 30-34t44-14Zm360 80H240L120-480v80h360l-54 220 174-174v-406Zm0 406v-406 406Zm80 34v-80h120v-360H680v-80h200v520H680Z",
  /** symbols/web/warning/materialsymbolsoutlined/warning_24px.svg（成人源导入前的警告弹层图标；取自官方仓 master 分支同名 SVG 的 path 原值） */
  warning:
    "m40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm302-40q17 0 28.5-11.5T520-280q0-17-11.5-28.5T480-320q-17 0-28.5 11.5T440-280q0 17 11.5 28.5T480-240Zm-40-120h80v-200h-80v200Zm40-100Z",
  /** symbols/web/edit/materialsymbolsoutlined/edit_24px.svg（源卡片管理员「编辑该源」入口图标） */
  edit:
    "M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z",
  /** symbols/web/download/materialsymbolsoutlined/download_24px.svg（播放器卡片「下载」按钮图标） */
  download:
    "M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z",
  /** symbols/web/grid_view/materialsymbolsoutlined/grid_view_24px.svg（底部标签栏「媒体源」图标） */
  grid_view:
    "M120-520v-320h320v320H120Zm0 400v-320h320v320H120Zm400-400v-320h320v320H520Zm0 400v-320h320v320H520ZM200-600h160v-160H200v160Zm400 0h160v-160H600v160Zm0 400h160v-160H600v160Zm-400 0h160v-160H200v160Zm400-400Zm0 240Zm-240 0Zm0-240Z",
  /** symbols/web/chat/materialsymbolsoutlined/chat_24px.svg（底部标签栏「Bunker」图标） */
  chat:
    "M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z",
  /** symbols/web/open_in_new/materialsymbolsoutlined/open_in_new_24px.svg（「导入到播放器」按钮前缀图标） */
  open_in_new:
    "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z",
  /** symbols/web/person/materialsymbolsoutlined/person_24px.svg（卡片底部「发布者」小字前的用户图标） */
  person:
    "M480-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Zm80-80h480v-32q0-11-5.5-20T700-306q-54-27-109-40.5T480-360q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32Zm240-320q33 0 56.5-23.5T560-640q0-33-23.5-56.5T480-720q-33 0-56.5 23.5T400-640q0 33 23.5 56.5T480-560Zm0-80Zm0 400Z",
  /** symbols/web/info/materialsymbolsoutlined/info_24px.svg（源卡片统计行行尾「统计说明」按钮） */
  info:
    "M440-280h80v-240h-80v240Zm40-320q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm0 520q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z",
  /** symbols/web/18_up_rating/materialsymbolsoutlined/18_up_rating_24px.svg（「仅限成人」标签） */
  "18_up_rating":
    "M340-360h60v-240H280v60h60v180Zm160 0h100q17 0 28.5-11.5T640-400v-160q0-17-11.5-28.5T600-600H500q-17 0-28.5 11.5T460-560v160q0 17 11.5 28.5T500-360Zm20-40v-60h60v60h-60Zm0-100v-60h60v60h-60ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z",
  /** symbols/web/public/materialsymbolsoutlined/public_24px.svg（「媒体源原始地址」占位图标） */
  public: "M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm-40-82v-78q-33 0-56.5-23.5T360-320v-40L168-552q-3 18-5.5 36t-2.5 36q0 121 79.5 212T440-162Zm276-102q20-22 36-47.5t26.5-53q10.5-27.5 16-56.5t5.5-59q0-98-54.5-179T600-776v16q0 33-23.5 56.5T520-680h-80v80q0 17-11.5 28.5T400-560h-80v80h240q17 0 28.5 11.5T600-440v120h40q26 0 47 15.5t29 40.5Z",
  /** symbols/web/share/materialsymbolsoutlined/share_24px.svg（卡片「分享」按钮） */
  share:
    "M720-80q-50 0-85-35t-35-85q0-7 1-14.5t3-13.5L322-392q-17 15-38 23.5t-44 8.5q-50 0-85-35t-35-85q0-50 35-85t85-35q23 0 44 8.5t38 23.5l282-164q-2-6-3-13.5t-1-14.5q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35q-23 0-44-8.5T638-672L356-508q2 6 3 13.5t1 14.5q0 7-1 14.5t-3 13.5l282 164q17-15 38-23.5t44-8.5q50 0 85 35t35 85q0 50-35 85t-85 35Zm0-640q17 0 28.5-11.5T760-760q0-17-11.5-28.5T720-800q-17 0-28.5 11.5T680-760q0 17 11.5 28.5T720-720ZM240-440q17 0 28.5-11.5T280-480q0-17-11.5-28.5T240-520q-17 0-28.5 11.5T200-480q0 17 11.5 28.5T240-440Zm480 280q17 0 28.5-11.5T760-200q0-17-11.5-28.5T720-240q-17 0-28.5 11.5T680-200q0 17 11.5 28.5T720-160Z",
  /** symbols/web/oil_barrel/materialsymbolsoutlined/oil_barrel_24px.svg（FUEL 计量单位图标） */
  oil_barrel:
    "M160-120q-17 0-28.5-11.5T120-160q0-17 11.5-28.5T160-200h40v-240h-40q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520h40v-240h-40q-17 0-28.5-11.5T120-800q0-17 11.5-28.5T160-840h640q17 0 28.5 11.5T840-800q0 17-11.5 28.5T800-760h-40v240h40q17 0 28.5 11.5T840-480q0 17-11.5 28.5T800-440h-40v240h40q17 0 28.5 11.5T840-160q0 17-11.5 28.5T800-120H160Zm120-80h400v-240q-17 0-28.5-11.5T640-480q0-17 11.5-28.5T680-520v-240H280v240q17 0 28.5 11.5T320-480q0 17-11.5 28.5T280-440v240Zm200-120q50 0 85-34.5t35-83.5q0-39-22.5-67T480-620q-75 86-97.5 114.5T360-438q0 49 35 83.5t85 34.5ZM280-200v-560 560Z",
  /** symbols/web/close/materialsymbolsoutlined/close_24px.svg（「移除备用域名」按钮） */
  close: "m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z",
} as const;

export type MaterialSymbolName = keyof typeof MATERIAL_SYMBOLS;
