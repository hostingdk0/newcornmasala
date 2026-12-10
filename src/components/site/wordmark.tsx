import Link from "next/link";
import { cn } from "@/lib/utils";

export function Wordmark({
  name,
  href = "/",
  className,
}: {
  name: string;
  href?: string;
  className?: string;
}) {
  const match = name.match(/^(.*)(corn)$/i);
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-0 items-center text-[20px] leading-none font-bold tracking-tight",
        className,
      )}
    >
      {match ? (
        <>
          <span className="text-[#F4F4F5]">{match[1]}</span>
          <span className="text-[#FF7A00]">{match[2]}</span>
        </>
      ) : (
        <span className="text-[#F4F4F5]">{name}</span>
      )}
    </Link>
  );
}
