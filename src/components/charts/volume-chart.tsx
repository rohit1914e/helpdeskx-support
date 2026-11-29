"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { day: string; label: string; created: number; solved: number };

// Validated with the dataviz palette script against the card surface (#151a2d), dark mode:
// lightness band, chroma, CVD separation (deutan dE 17.7) and contrast all pass.
const SERIES = [
  { key: "created", label: "Created", color: "#5f93ee" },
  { key: "solved", label: "Solved", color: "#3fae84" },
] as const;

export function VolumeChart({ data, days }: { data: Point[]; days: number }) {
  const [table, setTable] = useState(false);
  const empty = data.every((d) => d.created === 0 && d.solved === 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
            {s.label}
          </span>
        ))}
        <button type="button" onClick={() => setTable((t) => !t)} className="ml-auto text-manila hover:underline" aria-expanded={table}>
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>
      {table ? (
        <div className="max-h-64 overflow-y-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Tickets created and solved per day</caption>
            <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Created</th>
                <th className="px-3 py-2 text-right font-medium">Solved</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {data.map((d) => (
                <tr key={d.day} className="border-t border-border/60">
                  <td className="px-3 py-1.5">{d.label}</td>
                  <td className="px-3 py-1.5 text-right">{d.created}</td>
                  <td className="px-3 py-1.5 text-right">{d.solved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : empty ? (
        <div className="grid h-60 place-items-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
          No tickets created or solved in the last {days} days.
        </div>
      ) : (
        <div className="h-60" role="img" aria-label={`Tickets created and solved per day, last ${days} days`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -16 }} barGap={2} barCategoryGap="18%">
              <CartesianGrid vertical={false} stroke="rgb(214 220 255 / 0.06)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} tick={{ fill: "#9ea1b8", fontSize: 11 }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} tick={{ fill: "#9ea1b8", fontSize: 11 }} />
              <Tooltip
                cursor={{ fill: "rgb(214 220 255 / 0.05)" }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                      <p className="mb-1 font-medium">{label}</p>
                      {SERIES.map((s) => (
                        <p key={s.key} className="flex items-center gap-2 text-muted-foreground">
                          <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
                          <span className="flex-1">{s.label}</span>
                          <span className="tabular text-foreground">{Number(payload.find((p) => p.dataKey === s.key)?.value ?? 0)}</span>
                        </p>
                      ))}
                    </div>
                  ) : null
                }
              />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
