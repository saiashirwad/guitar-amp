import { stretchBench } from "./stretch.ts";
import { audioProbe } from "./audio.ts";
import { fir } from "./fir.ts";
import { pitch, type Row } from "./pitch.ts";
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const status = button("status"),
  run = button("run"),
  copy = button("copy"),
  save = button("download");
const graph = button("graph"),
  info = button("info"),
  warnings = button("warnings");
const rows: Row[] = [];
let json = "";
function row(r: Row) {
  rows.push(r);
  graph.replaceChildren();
  for (const task of new Set(rows.map((r) => r.task))) {
    const group = rows
      .filter((r) => r.task === task)
      .sort((a, b) => a.median - b.median);
    const heading = document.createElement("h2");
    heading.textContent = task;
    const table = document.createElement("table");
    table.innerHTML =
      "<thead><tr><th>Method</th><th></th><th>Median ms</th><th>P95 ms</th></tr></thead>";
    const body = table.createTBody();
    for (const entry of group) {
      const tr = body.insertRow();
      if (entry === group[0]) tr.className = "best";
      tr.insertCell().textContent = entry.method;
      const bar = document.createElement("i");
      bar.style.width =
        Math.max(
          1,
          (100 * entry.median) / Math.max(0.0001, group.at(-1)!.median),
        ) + "%";
      tr.insertCell().append(bar);
      tr.insertCell().textContent = entry.median.toFixed(3);
      tr.insertCell().textContent = entry.p95.toFixed(3);
    }
    graph.append(heading, table);
  }
}
run.onclick = async () => {
  run.disabled = true;
  copy.hidden = save.hidden = true;
  copy.textContent = "Copy results";
  rows.length = 0;
  graph.replaceChildren();
  info.textContent = warnings.textContent = "";
  const errors: string[] = [];
  const warn = (reason: unknown) => {
    errors.push(String(reason));
    warnings.textContent = errors.join("\n");
  };
  const report: Record<string, unknown> = {
    version: 3,
    revision: import.meta.env.VITE_SOURCE_REVISION ?? "unknown",
    browser: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    rows,
    errors,
  };
  let device: GPUDevice | null = null;
  let interrupted = false;
  const change = () => {
    if (document.hidden) interrupted = true;
  };
  document.addEventListener("visibilitychange", change);
  try {
    for (const hint of [0, "interactive"] as const) {
      const name = hint === 0 ? "Minimum" : "Interactive";
      status.textContent =
        (hint === 0 ? "1" : "2") + " / 5 · " + name + " buffer · 16 notes…";
      try {
        const onset = await audioProbe(hint);
        report[hint === 0 ? "onset" : "interactive"] = onset;
        const display = (value: unknown, scale = 1) =>
          typeof value === "number"
            ? (value * scale).toFixed(1) + " ms"
            : "unavailable";
        info.textContent +=
          name +
          " · " +
          onset.detected +
          "/16 notes · median " +
          display(onset.median) +
          " · output " +
          display(onset.output, 1000) +
          "\n";
      } catch (e) {
        warn(e);
      }
    }
    status.textContent = "3 / 5 · Comparing pitch calculations…";
    try {
      const adapter = await navigator.gpu?.requestAdapter({
        powerPreference: "high-performance",
      });
      if (adapter) {
        const details = adapter.info;
        const name = details
          ? [
              details.vendor,
              details.architecture,
              details.description,
              details.isFallbackAdapter ? "(software)" : "",
            ]
              .filter(Boolean)
              .join(" ")
          : "WebGPU";
        report.adapter = name;
        device = await adapter.requestDevice();
        info.textContent += "Adapter · " + name;
      } else warn("WebGPU adapter unavailable. Running CPU tests only.");
    } catch (e) {
      warn(e);
    }
    await pitch(device, row, warn);
    status.textContent = "4 / 5 · Comparing string analysis…";
    report.stretch = await stretchBench(device, row, warn);
    status.textContent = "5 / 5 · Comparing cabinet filters…";
    for (const r of await fir(device)) row(r);
  } catch (e) {
    warn(e);
  } finally {
    device?.destroy();
    document.removeEventListener("visibilitychange", change);
    if (interrupted)
      warn("Tab was hidden during measurement. Repeat in the foreground.");
    json = JSON.stringify(report, null, 2);
    run.disabled = false;
    copy.hidden = save.hidden = false;
    status.textContent = "Finished · Copy results or save the report.";
  }
};
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(json);
    copy.textContent = "Copied";
  } catch {
    save.click();
  }
};
save.onclick = () => {
  const a = document.createElement("a");
  a.download = "guitar-benchmark.json";
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
