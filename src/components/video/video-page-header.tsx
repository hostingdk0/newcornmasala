"use client";

import { SiteMenu } from "@/components/site/site-menu";

export function VideoPageHeader({
  websiteName,
  loggedIn,
}: {
  websiteName: string;
  loggedIn: boolean;
}) {
  return <SiteMenu websiteName={websiteName} loggedIn={loggedIn} compact />;
}
