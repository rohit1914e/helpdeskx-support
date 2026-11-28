/**
 * Node and some browsers report legacy CLDR names (Asia/Calcutta, Europe/Kiev).
 * People know the current IANA names, and a mismatch between the two would make
 * a <select> silently fall back to its first option, so everything is normalised.
 */
const MODERN: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Godthab": "America/Nuuk",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Asia/Ulan_Bator": "Asia/Ulaanbaatar",
};

export function normalizeTimezone(tz: string): string {
  return MODERN[tz] ?? tz;
}

/** Sorted list of selectable zones, always including `ensure` (e.g. a business's saved zone). */
export function listTimezones(ensure?: string): string[] {
  const set = new Set(Intl.supportedValuesOf("timeZone").map(normalizeTimezone));
  set.add("UTC");
  if (ensure) set.add(ensure);
  return [...set].sort();
}
