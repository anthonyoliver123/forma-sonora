class EcoCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.used = 0;
    this.running = true;
    this.port.onmessage = event => {
      if (event.data === "stop") {
        this.running = false;
        this.flush();
        this.port.postMessage("stopped");
      }
    };
  }

  flush() {
    if (!this.used) return;
    const block = this.buffer.slice(0, this.used);
    this.port.postMessage(block, [block.buffer]);
    this.used = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (this.running && channel) {
      for (const sample of channel) {
        this.buffer[this.used++] = sample;
        if (this.used === this.buffer.length) this.flush();
      }
    }
    return true;
  }
}

registerProcessor("eco-capture", EcoCapture);
