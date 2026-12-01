// EXPERIMENT: guesses from the audio itself whether the program is playing music or someone talking.
//
// RTHK streams carry no marker for songs (checked: the playlists only have standard HLS tags), so the only
// option in the browser is to listen. This is a light-weight detector, not a trained model. It looks at how the
// loudness and tone of the sound behave over the last 2 seconds:
//   - talking has small pauses between words, and the tone flips between voiced and unvoiced sounds;
//   - music is continuous and its tone is steadier.
//
// It is pure logic (no browser APIs), so the same code runs in the player and in a Node script against files.
//
//   const detector = new MusicDetector();
//   every ~30 ms:  const change = detector.push(extractFeatures(samples, sampleRate), timeInSeconds);
//   change is null, or { state: 'music' | 'speech', score }
//
// Known limits: speech over background music, and songs with a lot of talking in them, are guessed wrong.
// The decision always lags by a few seconds, because it needs to hear a bit of the new sound first.

const TARGET_RATE = 16000; // the numbers below were measured on 16 kHz audio; other rates are brought to it
const SILENT_RMS = 0.003;

export const DEFAULTS = {
    windowSeconds: 2, // how much of the recent sound each guess looks at
    evalEverySeconds: 0.5, // how often a new guess is made
    minFrames: 20, // a guess needs at least this many frames in the window
    // The decision uses the AVERAGE score of the last few seconds, not the latest one. A host talking over a quiet
    // music bed produces short blips that look like music; averaging smooths those away, while a real song keeps the
    // average high. Entering "music" is deliberately slower than leaving it.
    enterSeconds: 4, // the average of this many seconds must be high before the audio counts as music ...
    leaveSeconds: 3, // ... and low for this many seconds before it counts as speech again
    onScore: 0.55, // at normal speed: an average above this is music (set by the sensitivity, see below) ...
    scoreGap: 0.15, // ... and an average this far below it is speech again (the gap stops flip-flopping)
    // Speech played faster has fewer pauses and so looks more like music. The thresholds are therefore raised
    // with the playback speed: +0.2 at 2x (measured on talk shows sped up to 1.5x and 2x).
    onScorePerRate: 0.2,
};

// How easily audio counts as music: 1 = only when it is quite sure ... 5 = readily. These "enter music" scores were
// picked from measurements on 20-minute RTHK recordings (share of the time judged music, steps 1 to 5):
//   talk over a pop music bed (should be 0):  hkt mix 3, 12, 30, 53, 69 %   backchat mix 19, 31, 46, 66, 77 %
//   plain talk, no music (should be 0):       hkt 1, 1, 3, 7, 12 %
//   real music (should be 100):               classical 74, 80, 83, 85, 87 %   pop shows 28-54, 35-58, 48-63, 61-69, 69-75 %
// The steps are not equally far apart in score because the detector reacts more strongly at the low end.
export const SENSITIVITY_SCORES = [0.75, 0.65, 0.55, 0.45, 0.4];
export const DEFAULT_SENSITIVITY = 3;
const MAX_ENTER_SCORE = 0.9; // faster playback raises the bar, but never above what real music can reach

// Measures one short piece of sound (a few tens of ms). `samples` is a Float32Array in -1..1.
export function extractFeatures(samples, sampleRate) {
    // average groups of samples: a cheap way down to about 16 kHz, so 44.1 / 48 kHz give comparable numbers
    const k = Math.max(1, Math.round(sampleRate / TARGET_RATE));
    const effectiveRate = sampleRate / k;
    const n = Math.floor(samples.length / k);

    let energy = 0;
    let diffEnergy = 0;
    let crossings = 0;
    let previous = 0;

    for (let i = 0; i < n; i++) {
        let x = 0;
        for (let j = 0; j < k; j++) x += samples[i * k + j];
        x /= k;

        energy += x * x;

        if (i > 0) {
            const d = x - previous;
            diffEnergy += d * d;
            if (x >= 0 !== previous >= 0) crossings++;
        }
        previous = x;
    }

    if (n < 2) return { rms: 0, zcr: 0, tilt: 0 };

    const scale = effectiveRate / TARGET_RATE;

    return {
        rms: Math.sqrt(energy / n),
        // zero crossings per sample, as if the audio had been 16 kHz: a rough "how high / noisy is the sound"
        zcr: (crossings / (n - 1)) * scale,
        // how much of the energy is in fast changes (high pitch content), as if 16 kHz
        tilt: energy > 1e-9 ? (diffEnergy / energy) * scale * scale : 0,
    };
}

function mean(values) {
    let sum = 0;
    for (const v of values) sum += v;
    return sum / values.length;
}

function std(values) {
    const m = mean(values);
    let sum = 0;
    for (const v of values) sum += (v - m) * (v - m);
    return Math.sqrt(sum / values.length);
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// 0 = looks like talking, 1 = looks like music, for one window of frames; null when the window is silent.
// Each feature is turned into 0..1 between a "clearly talking" and a "clearly music" value (measured on real
// RTHK talk and music episodes), then they are averaged.
export function scoreWindow(frames, minFrames = DEFAULTS.minFrames) {
    if (frames.length < minFrames) return null;

    const rms = frames.map((f) => f.rms);
    const level = mean(rms);
    if (level < SILENT_RMS) return null;

    // share of frames that are clearly quieter than average: the pauses between words
    let quiet = 0;
    for (const v of rms) if (v < 0.5 * level) quiet++;
    const quietShare = quiet / rms.length;

    const zcrSpread = std(frames.map((f) => f.zcr)); // talking jumps between voiced / unvoiced sounds
    const tilts = frames.map((f) => f.tilt);
    const tiltSpread = std(tilts) / (mean(tilts) + 1e-9);
    const loudnessSpread = std(rms.map((v) => Math.log(v + 1e-4)));

    // "clearly talking" -> "clearly music" values, from 20-minute recordings of RTHK talk shows (Money Talk,
    // Hong Kong Today, Backchat), pop shows (Albert Au, Music in Action) and classical (Non-stop Classics)
    const parts = [
        clamp01((0.26 - quietShare) / 0.14),
        clamp01((0.12 - zcrSpread) / 0.06),
        clamp01((1.5 - tiltSpread) / 0.8),
        clamp01((0.9 - loudnessSpread) / 0.45),
    ];

    return mean(parts);
}

export class MusicDetector {
    constructor(options = {}) {
        this.options = { ...DEFAULTS, ...options };
        this.rate = 1;
        this.reset();
        this.state = 'speech';
    }

    // The speed the audio is playing at right now (what the detector hears). Slower than 1x counts as 1x.
    setRate(rate) {
        this.rate = Math.max(1, Math.min(2, Number(rate) || 1));
    }

    // 1..5, see SENSITIVITY_SCORES
    setSensitivity(level) {
        const index = Math.max(
            1,
            Math.min(SENSITIVITY_SCORES.length, Math.round(Number(level)) || DEFAULT_SENSITIVITY)
        );
        this.options.onScore = SENSITIVITY_SCORES[index - 1];
    }

    get onScore() {
        return Math.min(MAX_ENTER_SCORE, this.options.onScore + (this.rate - 1) * this.options.onScorePerRate);
    }

    get offScore() {
        return this.onScore - this.options.scoreGap;
    }

    // forget the recent sound (after a seek, for example); the current state is kept until new evidence arrives
    reset() {
        this.frames = [];
        this.nextEval = 0;
        this.scores = []; // recent window scores, one per evaluation
        this.lastScore = null;
    }

    // average of the scores from the last `seconds` seconds, or null when there are not that many yet
    recentAverage(seconds) {
        const count = Math.round(seconds / this.options.evalEverySeconds);
        if (this.scores.length < count) return null;

        let sum = 0;
        for (let i = this.scores.length - count; i < this.scores.length; i++) sum += this.scores[i];
        return sum / count;
    }

    // back to the beginning: used when a different episode starts
    restart() {
        this.reset();
        this.state = 'speech';
    }

    // Feed one frame. Returns { state, score } when the decision changes, otherwise null.
    push(frame, time) {
        const o = this.options;

        this.frames.push({ ...frame, t: time });
        while (this.frames.length > 0 && this.frames[0].t < time - o.windowSeconds) this.frames.shift();

        if (time < this.nextEval) return null;
        this.nextEval = time + o.evalEverySeconds;

        const score = scoreWindow(this.frames, o.minFrames);
        this.lastScore = score;
        if (score === null) return null; // silence or paused: leave the state as it is

        this.scores.push(score);
        if (this.scores.length > 200) this.scores.shift();

        if (this.state === 'speech') {
            const average = this.recentAverage(o.enterSeconds);
            if (average !== null && average >= this.onScore) {
                this.state = 'music';
                return { state: 'music', score: average };
            }
        } else {
            const average = this.recentAverage(o.leaveSeconds);
            if (average !== null && average <= this.offScore) {
                this.state = 'speech';
                return { state: 'speech', score: average };
            }
        }

        return null;
    }
}
