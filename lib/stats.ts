/** Only numeric cards (e.g. not "?" or "☕") count for average/median. */
export function stats(values: string[]) {
  const nums = values
    .map((v) => Number(v.replace(",", ".")))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (!nums.length) return { average: null, median: null };
  const average = nums.reduce((a, b) => a + b, 0) / nums.length;
  const mid = Math.floor(nums.length / 2);
  const median = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  return { average: Math.round(average * 100) / 100, median };
}
