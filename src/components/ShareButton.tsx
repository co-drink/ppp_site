"use client";

import { useEffect, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";
import SharePosterModal from "@/components/SharePosterModal";

export function shareTextFor(sourceName: string, shortUrl: string): string {
  return `「${sourceName}」用 PPP 播放器一个链接就能装进去：${shortUrl}\n免注册，导入前先校验来源；换播放器也不用重来。`;
}

type Stats = {
  items: number | null;
  dailyNew: number | null;
};

export default function ShareButton({
  sourceName,
  shortUrl,
  code,
  intro,
  mature,
  stats,
}: {
  sourceName: string;
  shortUrl: string;
  code: string;
  intro: string;
  mature: boolean;
  stats: Stats | null;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [importUri, setImportUri] = useState("");
  const { notify } = useToast();

  useEffect(() => {
    setImportUri(hexDecode(code));
  }, [code]);

  function onClick() {
    const copyPromise = copyText(shareTextFor(sourceName, shortUrl));
    setOpen(true);
    let settled = false;
    const timeout = new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), 1200)
    );
    void Promise.race([copyPromise, timeout]).then((ok) => {
      if (settled) return;
      settled = true;
      notify(
        ok ? "分享文案已复制，粘贴发出去吧" : "复制失败，请手动复制短链",
        ok ? "ok" : "error"
      );
      if (ok) {
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        className="share-btn"
        onClick={() => void onClick()}
        aria-label="复制分享文案"
        title="分享（复制文案并生成分享图）"
        data-testid="source-share"
        data-share-url={shortUrl}
      >
        <Icon name={done ? "check" : "share"} size={18} />
      </button>
      {open && (
        <SharePosterModal
          sourceName={sourceName}
          shortUrl={shortUrl}
          importUri={importUri}
          intro={intro}
          mature={mature}
          stats={stats}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
