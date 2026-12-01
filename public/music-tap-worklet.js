// Runs on the audio thread. It copies what the player is playing (mixed down to mono) and sends it to the page
// in blocks of 2048 samples, where MusicDetector measures it. It does not change the sound.
class MusicTap extends AudioWorkletProcessor {
    constructor() {
        super();
        this.size = 2048;
        this.buffer = new Float32Array(this.size);
        this.filled = 0;
    }

    process(inputs) {
        const input = inputs[0];
        const left = input && input[0];
        const right = input && input[1];

        if (left) {
            for (let i = 0; i < left.length; i++) {
                this.buffer[this.filled++] = right ? (left[i] + right[i]) * 0.5 : left[i];

                if (this.filled === this.size) {
                    this.port.postMessage(this.buffer.slice(0));
                    this.filled = 0;
                }
            }
        }

        return true; // keep running
    }
}

registerProcessor('music-tap', MusicTap);
