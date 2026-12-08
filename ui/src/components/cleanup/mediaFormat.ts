/** Small display helpers for the Clean Up review (durations, resolutions, savings) */

/** 144 -> "2:24", 3725 -> "1:02:05" */
export const formatDuration = (secs: number): string => {
  const total = Math.max(0, Math.round(secs));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** Short resolution name from the smaller side: 4K, 1080p, 720p… */
export const resolutionLabel = (width: number, height: number): string => {
  if (!width || !height) return "—";
  const short = Math.min(width, height);
  if (short >= 2160) return "4K";
  if (short >= 1440) return "1440p";
  if (short >= 1080) return "1080p";
  if (short >= 720) return "720p";
  return `${width}×${height}`;
};

const MB = 1024 * 1024;

/** Bytes a re-encode at the normal rate for this resolution would save (0 if already light) */
export const estimatedSaving = (f: {
  size: number;
  duration: number;
  norm_mb_per_min?: number | null;
}): number => {
  if (!f.norm_mb_per_min || f.duration < 1) return 0;
  const normal = f.norm_mb_per_min * (f.duration / 60) * MB;
  return Math.max(0, f.size - normal);
};

/** How many times heavier than normal for its resolution, e.g. 6.3 */
export const heaviness = (f: { mb_per_min: number | null; norm_mb_per_min?: number | null }): number | null =>
  f.mb_per_min && f.norm_mb_per_min ? f.mb_per_min / f.norm_mb_per_min : null;
