"use client";
import { useEffect } from "react";

/**
 * Hiện số thông báo chưa xem trên tab trình duyệt: "(1) Tên ứng dụng" ở tên tab và chấm đỏ có số trên biểu tượng tab.
 * Next.js đặt lại tiêu đề mỗi lần chuyển trang nên theo dõi phần head và gắn lại.
 */
const PREFIX = /^\(\d+\+?\) /;
const ICON = '<rect width="32" height="32" rx="7" fill="#0078a4"/><path d="M8 17.5l5 5L24.5 10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>';
const badgeIcon = (n: number) => {
  const label = n > 9 ? "9+" : String(n);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${ICON}<circle cx="22" cy="10" r="10" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><text x="22" y="10" dy=".36em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="${label.length > 1 ? 11 : 14}" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
export function useTabBadge(n: number) {
  useEffect(() => {
    const icon = n > 0 ? badgeIcon(n) : null;
    const apply = () => {
      const base = document.title.replace(PREFIX, "");
      const want = n > 0 ? `(${n > 99 ? "99+" : n}) ${base}` : base;
      if (document.title !== want) document.title = want;
      for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')) {
        l.dataset.href ??= l.getAttribute("href") ?? "";
        const href = icon ?? l.dataset.href;
        if (l.getAttribute("href") !== href) l.setAttribute("href", href);
      }
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      obs.disconnect();
      document.title = document.title.replace(PREFIX, "");
      for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')) if (l.dataset.href !== undefined) l.setAttribute("href", l.dataset.href);
    };
  }, [n]);
}
