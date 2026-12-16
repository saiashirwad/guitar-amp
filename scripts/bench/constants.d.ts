// TS 7 provides GPUDevice but omits the two WebGPU constants namespaces.
declare const GPUBufferUsage: Readonly<
  Record<"STORAGE" | "COPY_SRC" | "COPY_DST" | "MAP_READ", number>
>;
declare const GPUMapMode: { readonly READ: number };
