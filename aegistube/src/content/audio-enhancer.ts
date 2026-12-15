import { EQ_FREQUENCIES } from '@/shared/constants';
import { AudioSettings } from '@/shared/types';

interface AudioPipeline {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  gain: GainNode;
}

export class AudioEnhancer {
  private readonly pipelines = new WeakMap<HTMLVideoElement, AudioPipeline>();
  private readonly boundVideos = new WeakSet<HTMLVideoElement>();
  private settings: AudioSettings;
  private enabledGlobally = true;

  constructor(settings: AudioSettings, enabledGlobally: boolean) {
    this.settings = settings;
    this.enabledGlobally = enabledGlobally;
  }

  public updateSettings(settings: AudioSettings, enabledGlobally: boolean): void {
    this.settings = settings;
    this.enabledGlobally = enabledGlobally;
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (video) {
      this.applyToVideo(video);
    }
  }

  public applyToVideo(video: HTMLVideoElement): void {
    const compressorActive = this.enabledGlobally && this.settings.normalizerEnabled;
    const eqActive = this.enabledGlobally && this.settings.eqEnabled;
    let pipeline = this.pipelines.get(video);

    if (!compressorActive && !eqActive && !pipeline) {
      return;
    }

    if (!pipeline) {
      try {
        const context = new AudioContext();
        const source = context.createMediaElementSource(video);

        const filters = EQ_FREQUENCIES.map((freq, index) => {
          const filter = context.createBiquadFilter();
          if (index === 0) {
            filter.type = 'lowshelf';
          } else if (index === EQ_FREQUENCIES.length - 1) {
            filter.type = 'highshelf';
          } else {
            filter.type = 'peaking';
            filter.Q.value = 1.0;
          }
          filter.frequency.value = freq;
          filter.gain.value = 0;
          return filter;
        });

        const compressor = context.createDynamicsCompressor();
        const gain = context.createGain();

        let previousNode: AudioNode = source;
        for (const filter of filters) {
          previousNode.connect(filter);
          previousNode = filter;
        }
        previousNode.connect(compressor);
        compressor.connect(gain);
        gain.connect(context.destination);

        pipeline = { context, source, filters, compressor, gain };
        this.pipelines.set(video, pipeline);
      } catch {
        return;
      }
    }

    if (!this.boundVideos.has(video)) {
      this.boundVideos.add(video);
      video.addEventListener('play', () => {
        const p = this.pipelines.get(video);
        if (p && p.context.state === 'suspended') {
          void p.context.resume();
        }
      });
    }

    if (pipeline.context.state === 'suspended' && !video.paused) {
      void pipeline.context.resume();
    }

    const now = pipeline.context.currentTime;

    pipeline.filters.forEach((filter, index) => {
      const targetDb = eqActive ? (this.settings.eqBands[index] ?? 0) : 0;
      const clampedDb = Math.max(-12, Math.min(12, targetDb));
      filter.gain.setTargetAtTime(clampedDb, now, 0.04);
    });

    if (compressorActive) {
      pipeline.compressor.threshold.setTargetAtTime(this.settings.compressorThreshold, now, 0.05);
      pipeline.compressor.ratio.setTargetAtTime(this.settings.compressorRatio, now, 0.05);
      pipeline.compressor.knee.setTargetAtTime(18, now, 0.05);
      pipeline.compressor.attack.setTargetAtTime(0.003, now, 0.05);
      pipeline.compressor.release.setTargetAtTime(0.25, now, 0.05);
      pipeline.gain.gain.setTargetAtTime(this.settings.gainBoost, now, 0.05);
    } else {
      pipeline.compressor.threshold.setTargetAtTime(0, now, 0.05);
      pipeline.compressor.ratio.setTargetAtTime(1, now, 0.05);
      pipeline.gain.gain.setTargetAtTime(1, now, 0.05);
    }
  }
}