"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function AnalyticsCharts({
  data,
}: {
  data: { day: string; views: number; purchases: number }[];
}) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid stroke="#27272A" vertical={false} />
          <XAxis dataKey="day" stroke="#A1A1AA" fontSize={12} />
          <YAxis stroke="#A1A1AA" fontSize={12} allowDecimals={false} />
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
