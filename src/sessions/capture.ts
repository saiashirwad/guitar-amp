// Worklet side. Transfer ownership in ~1 second blocks. Never wait for storage.
export class Capture {
  private samples = new Float32Array(49152);
  private offset = 0;
  private port: MessagePort;
  private id: number;
  constructor(port: MessagePort, id: number, frame: number) {
    this.port = port;
    this.id = id;
    port.postMessage({ capture: id, frame });
  }
  push(input: Float32Array | undefined, length: number) {
    for (let i = 0; i < length; ++i) {
      this.samples[this.offset++] = input?.[i] ?? 0;
      if (this.offset === this.samples.length) {
        this.flush(false);
        this.samples = new Float32Array(49152);
      }
    }
  }
  flush(done: boolean) {
    const buffer = this.samples.buffer;
    this.port.postMessage(
      { capture: this.id, buffer, length: this.offset, done },
      [buffer],
    );
    this.offset = 0;
  }
}
