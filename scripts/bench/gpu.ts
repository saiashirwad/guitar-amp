const buffers = `
@group(0) @binding(0) var<storage, read> x: array<f32>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
fn correlation(a:vec2f)->f32{return 2.0*a.x/(a.y+1e-12);}
fn samplePair(end:u32,i:u32,lag:u32)->vec2f{
 let a=x[end-i];
 let b=x[end-i-lag];
 return vec2f(a*b,a*a+b*b);
}
`;
const serial =
  buffers +
  `
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=571u){return;}
 let lag=id.x+30u;
 var pair=vec2f(0);
 for(var i=0u;i<max(144u,lag);i++){
   pair+=samplePair(2047u+id.y*2048u,i,lag);
 }
 result[id.x+id.y*571u]=correlation(pair);
}`;
const parallel =
  buffers +
  `
var<workgroup> partial:array<vec2f,64>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
 let lag=group.x+30u;
 var sum=vec2f(0);
 for(var i=lane;i<max(144u,lag);i+=64u){
   sum+=samplePair(2047u+group.y*2048u,i,lag);
 }
 partial[lane]=sum;
 workgroupBarrier();
 for(var step=32u;step>0u;step>>=1u){
   if(lane<step){partial[lane]+=partial[lane+step];}
   workgroupBarrier();
 }
 if(lane==0u){result[group.x+group.y*571u]=correlation(partial[0]);}
}`;
export async function gpuPitch(
  device: GPUDevice,
  batch: number,
  reduce: boolean,
) {
  const module = device.createShaderModule({
    code: reduce ? parallel : serial,
  });
  const pipeline = await device.createComputePipelineAsync({
    layout: "auto",
    compute: { module, entryPoint: "main" },
  });
  const size = 571 * 4 * batch;
  const source = device.createBuffer({
    size: 2048 * 4 * batch,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const dest = device.createBuffer({
    size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const staging = device.createBuffer({
    size,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const bind = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [source, dest].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  const out = new Float32Array(571 * batch);
  return {
    async run(samples: Float32Array<ArrayBuffer>) {
      device.queue.writeBuffer(source, 0, samples);
      const cmd = device.createCommandEncoder();
      const pass = cmd.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(reduce ? 571 : 9, batch);
      pass.end();
      cmd.copyBufferToBuffer(dest, 0, staging, 0, size);
      device.queue.submit([cmd.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      out.set(new Float32Array(staging.getMappedRange()));
      staging.unmap();
      return out;
    },
    close() {
      for (const b of [source, dest, staging]) b.destroy();
    },
  };
}
