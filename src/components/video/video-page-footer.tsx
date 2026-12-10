import Link from "next/link";

export function VideoPageFooter() {
  const links = [
    { href: "/contact", label: "Support" },
    { href: "/privacy", label: "Privacy" },
    { href: "/terms", label: "Terms" },
    { href: "/report", label: "Report" },
  ];
  return (
    <footer className="mt-auto">
      <div className="mx-auto max-w-[760px] px-4">
        <div className="border-t border-[#2C2C30] py-5 text-center text-[12px] text-[#A1A1AA]">
          {links.map((link, index) => (
            <span key={link.href}>
              {index > 0 ? <span className="px-1.5">·</span> : null}
              <Link href={link.href} className="inline !min-h-0 hover:text-[#F4F4F5]">
                {link.label}
              </Link>
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
