"use client";

import { useRouter } from "next/navigation";

export default function DeleteButton({
  path,
  label = "删除",
  confirmText = "确认删除这条内容？（软删 deleted_at，管理员可见）",
}: {
  path: string;
  label?: string;
  confirmText?: string;
}) {
  const router = useRouter();

  async function onClick() {
    if (!window.confirm(confirmText)) return;
    try {
      const res = await fetch(path, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        window.alert(json?.error ?? `删除失败（HTTP ${res.status}）`);
        return;
      }
      router.refresh();
    } catch {
      window.alert("网络错误，请稍后重试");
    }
  }

  return (
    <button className="btn btn-danger" type="button" onClick={onClick}>
      {label}
    </button>
  );
}
