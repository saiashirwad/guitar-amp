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
    version: 1,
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
    status.textContent = "1 / 3 · Measuring 16 guitar notes…";
    try {
      const onset = await audioProbe();
      report.onset = onset;
      info.textContent =
        "Graph onset · " +
        (onset.median === null
          ? "no reading"
          : Number(onset.median).toFixed(1) + " ms median") +
        " · " +
        onset.detected +
        "/16 notes\n";
    } catch (e) {
      warn(e);
    }
    status.textContent = "2 / 3 · Comparing pitch calculations…";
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
    status.textContent = "3 / 3 · Comparing cabinet filters…";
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
