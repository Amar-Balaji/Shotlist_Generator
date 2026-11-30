import { EngineProject, ExcludedItem, SeriesType, ShortlistRow } from "./types";
import type { ParentMeta } from "./boardColumns";
// Same-origin Next.js API routes — no separate backend to point at.
const API_BASE = "";
interface DetectPimResponse {
  series: string;
  category: SeriesType;
  supported: boolean;
}
export async function detectPim(file: File): Promise<DetectPimResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/api/shotlist/detect`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.detail || `Couldn't read this file: ${res.status}`);
  }
  return res.json();
}
interface ParsePimResponse {
  seriesNo: string;
  category: string;
  project: EngineProject;
  excluded: number;
  ignored: number;
  packages: number;
  rows: ShortlistRow[];
  excludedItems?: ExcludedItem[];
}
export async function parsePimFile(
  file: File,
  seriesNo: string,
  project: EngineProject,
  packageFile: File | null = null
): Promise<ParsePimResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("series_no", seriesNo);
  formData.append("project", project);
  if (packageFile) formData.append("package_file", packageFile);
  // SHORTLIST has its own route; SW (and legacy NMI/AGR) keep the old one.
  const route = project === "SHORTLIST" ? "parse-shortlist" : "parse-pim";
  const res = await fetch(`${API_BASE}/api/shotlist/${route}`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.detail || `Parsing failed: ${res.status}`);
  }
  return res.json();
}
export async function exportShotlist(
  project: EngineProject,
  series: string,
  rows: ShortlistRow[],
  meta: Record<string, ParentMeta> = {}
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/shotlist/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, series, rows, meta }),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.detail || `Export failed: ${res.status}`);
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${series.trim().toUpperCase() || "series"}_${project}_ShotList.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
