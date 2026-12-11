"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function AnalyticsCharts({
  data,
}: {
  data: { day: string; views: number; purchases: number }[];
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  if (!ready) {
    return <div className="h-64 w-full min-w-0 sm:h-72" />;
  }
  return (
    <div className="h-64 w-full min-w-0 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#27272A" vertical={false} />
          <XAxis dataKey="day" stroke="#A1A1AA" fontSize={11} tickMargin={8} />
          <YAxis stroke="#A1A1AA" fontSize={11} width={28} allowDecimals={false} />
          <Tooltip
            contentStyle={{ background: "#141416", border: "1px solid #27272A", borderRadius: 8 }}
          />
          <Bar dataKey="views" fill="#A1A1AA" radius={[4, 4, 0, 0]} />
          <Bar dataKey="purchases" fill="#FF7A00" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
