import Link from "next/link";

export default function NotFound() {
  return (
    <div>
      <h1 className="page-title">404</h1>
      <p className="page-sub">页面不存在，或你没有访问它的权限。</p>
      <Link className="btn" href="/">
        回首页
      </Link>
    </div>
  );
}
