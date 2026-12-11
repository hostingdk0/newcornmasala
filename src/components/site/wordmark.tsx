import Link from "next/link";
import { cn } from "@/lib/utils";

export const BRAND_LOGO_SRC = "/brand/masalacorn-logo.png";
export const BRAND_MARK_SRC = "/brand/masalacorn-mark.png";

export function BrandLogo({
  href = "/",
  className,
  imgClassName,
  size = "header",
}: {
  href?: string | null;
  className?: string;
  imgClassName?: string;
  size?: "header" | "compact" | "hero" | "auth" | "admin";
}) {
  const height =
    size === "hero"
      ? "h-12 sm:h-14"
      : size === "auth"
        ? "h-10"
        : size === "admin"
          ? "h-8"
          : size === "compact"
            ? "h-7 sm:h-8"
            : "h-8 sm:h-9";

  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={BRAND_LOGO_SRC}
      alt="MasalaCorn"
      width={917}
      height={288}
      decoding="async"
      draggable={false}
      className={cn("w-auto max-w-[200px] object-contain object-left sm:max-w-[248px]", height, imgClassName)}
    />
  );

  if (href === null) {
    return <span className={cn("inline-flex min-h-0 items-center", className)}>{image}</span>;
  }

  return (
    <Link
      href={href}
      aria-label="MasalaCorn home"
      className={cn("inline-flex min-h-0 items-center", className)}
    >
      {image}
    </Link>
  );
}

export function Wordmark({
  href = "/",
  className,
  compact,
}: {
  name?: string;
  href?: string;
  className?: string;
  compact?: boolean;
}) {
  return <BrandLogo href={href} className={className} size={compact ? "compact" : "header"} />;
}
