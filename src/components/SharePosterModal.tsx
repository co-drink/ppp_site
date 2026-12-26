"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { copyText } from "@/lib/clipboard";
import { useToast } from "@/components/Toast";
import { renderSharePoster } from "@/lib/share-poster";
import { shareTextFor } from "@/components/ShareButton";

type Stats = {
  items: number | null;
  dailyNew: number | null;
};

export default function SharePosterModal({
  sourceName,
  shortUrl,
  importUri,
  intro,
  mature,
  stats,
  onClose,
}: {
  sourceName: string;
  shortUrl: string;
  importUri: string;
  intro: string;
  mature: boolean;
  stats: Stats | null;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const { notify } = useToast();

  useEffect(() => {
    let cancelled = false;
    renderSharePoster({
      name: sourceName,
      intro,
      shortUrl,
      importUri,
      mature,
      items: stats ? stats.items : null,
      dailyNew: stats ? stats.dailyNew : null,
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceName, intro, shortUrl, importUri, mature, stats]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function onCopyText() {
    const ok = await copyText(shareTextFor(sourceName, shortUrl));
    notify(
      ok ? "分享文案已复制，粘贴发出去吧" : "复制失败，请手动复制短链",
      ok ? "ok" : "error"
    );
  }

  async function onSaveImg() {
    if (!dataUrl) return;
    const sourceId = shortUrl.split("/").pop() || "";
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `ppp-share-${sourceId}.png`;
    a.click();
  }

  async function onCopyImg() {
    if (!dataUrl) return;
    try {
      const blob = await (await fetch(dataUrl)).blob();
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob as Blob }),
      ]);
      notify("图片已复制", "ok");
    } catch {
      notify("复制图片失败，请长按图片保存", "error");
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="modal share-modal"
        role="dialog"
        aria-modal="true"
        aria-label="分享这个源"
        tabIndex={-1}
        data-testid="share-modal"
      >
        <div className="share-modal-head">
          <h3>分享给朋友</h3>
          <button
            type="button"
            className="share-close"
            aria-label="关闭"
            data-testid="share-close"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {error ? (
          <p>海报生成失败，可直接复制文案分享</p>
        ) : !dataUrl ? (
          <p>正在生成分享图…</p>
        ) : (
          <img
            className="share-poster-img"
            data-testid="share-poster-img"
            alt={`${sourceName}的分享海报`}
            src={dataUrl}
          />
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            data-testid="share-copy-text"
            onClick={() => void onCopyText()}
          >
            复制文案
          </button>
          <button
            type="button"
            className="btn"
            data-testid="share-save-img"
            disabled={!dataUrl}
            onClick={() => void onSaveImg()}
          >
            保存图片
          </button>
          <button
            type="button"
            className="btn"
            data-testid="share-copy-img"
            disabled={!dataUrl}
            onClick={() => void onCopyImg()}
          >
            复制图片
          </button>
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
