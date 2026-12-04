export function fmtTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** 地址短展示：`0x1234…abcd`；空值返回 null。 */
export function shortAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const a = address.trim();
  if (!a) return null;
  if (a.length <= 12) return a;
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}
