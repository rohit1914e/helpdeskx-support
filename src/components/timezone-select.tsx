"use client";

import { useMemo } from "react";

export function TimezoneSelect({
  id,
  name,
  value,
  onChange,
  timezones,
}: {
  id?: string;
  name: string;
  value: string;
  onChange: (tz: string) => void;
  timezones: string[];
}) {
  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const tz of timezones) {
      const region = tz.includes("/") ? tz.split("/")[0] : "Other";
      map.set(region, [...(map.get(region) ?? []), tz]);
    }
    return [...map.entries()];
  }, [timezones]);

  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm"
    >
      {groups.map(([region, zones]) => (
        <optgroup key={region} label={region} className="bg-popover">
          {zones.map((tz) => (
            <option key={tz} value={tz} className="bg-popover">
              {tz.replace(/_/g, " ")}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
