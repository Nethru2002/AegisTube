import { AudioSettings } from '@/shared/types';

interface AudioPipeline {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  compressor: DynamicsCompressorNode;
  gain: GainNode;
}

export class AudioEnhancer {
  private readonly pipelines = new WeakMap<HTMLVideoElement, AudioPipeline>();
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
    const active = this.enabledGlobally && this.settings.normalizerEnabled;
    let pipeline = this.pipelines.get(video);

    if (!active && !pipeline) {
      return;
    }

    if (!pipeline) {
      try {
        const context = new AudioContext();
        const source = context.createMediaElementSource(video);
        const compressor = context.createDynamicsCompressor();
        const gain = context.createGain();

        source.connect(compressor);
        compressor.connect(gain);
        gain.connect(context.destination);

        pipeline = { context, source, compressor, gain };
        this.pipelines.set(video, pipeline);
      } catch {
        return;
      }
    }

    if (pipeline.context.state === 'suspended') {
      void pipeline.context.resume();
    }

    const now = pipeline.context.currentTime;
    if (active) {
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