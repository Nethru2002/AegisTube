export interface DetectedChannel {
  channelId: string;
  channelName: string;
}

export class ChannelDetector {
  private current: DetectedChannel | null = null;
  private onChange: (channel: DetectedChannel | null) => void;

  constructor(onChange: (channel: DetectedChannel | null) => void) {
    this.onChange = onChange;
  }

  public getCurrent(): DetectedChannel | null {
    return this.current;
  }

  public reset(): void {
    if (this.current !== null) {
      this.current = null;
      this.onChange(null);
    }
  }

  public ingestMainWorldMetadata(channelId: string | null, channelName: string | null): void {
    if (!channelId) return;
    const resolvedName = channelName?.trim() || this.extractNameFromDom() || channelId;
    this.updateIfChanged({
      channelId,
      channelName: resolvedName
    });
  }

  public scanDom(): void {
    const detected = this.extractFromDom();
    if (detected) {
      this.updateIfChanged(detected);
    }
  }

  private updateIfChanged(next: DetectedChannel): void {
    if (
      this.current &&
      this.current.channelId === next.channelId &&
      this.current.channelName === next.channelName
    ) {
      return;
    }
    this.current = next;
    this.onChange(next);
  }

  private extractNameFromDom(): string | null {
    const nameEl = document.querySelector<HTMLElement>(
      'ytd-watch-metadata ytd-channel-name #text a, ytd-video-owner-renderer ytd-channel-name a'
    );
    const text = nameEl?.textContent?.trim();
    return text && text.length > 0 ? text : null;
  }

  private extractFromDom(): DetectedChannel | null {
    const metaChannelId = document
      .querySelector<HTMLMetaElement>('meta[itemprop="channelId"]')
      ?.getAttribute('content')
      ?.trim();

    const ownerLink = document.querySelector<HTMLAnchorElement>(
      'ytd-watch-metadata ytd-channel-name a, ytd-video-owner-renderer a.yt-simple-endpoint[href*="/channel/"], ytd-video-owner-renderer a.yt-simple-endpoint[href*="/@"]'
    );

    const domName = this.extractNameFromDom();

    if (metaChannelId && metaChannelId.startsWith('UC')) {
      return {
        channelId: metaChannelId,
        channelName: domName || metaChannelId
      };
    }

    if (ownerLink) {
      const href = ownerLink.getAttribute('href') ?? '';
      const channelMatch = href.match(/\/channel\/(UC[a-zA-Z0-9_-]+)/);
      if (channelMatch?.[1]) {
        return {
          channelId: channelMatch[1],
          channelName: domName || ownerLink.textContent?.trim() || channelMatch[1]
        };
      }

      const handleMatch = href.match(/\/(@[a-zA-Z0-9._-]+)/);
      if (handleMatch?.[1]) {
        return {
          channelId: handleMatch[1].toLowerCase(),
          channelName: domName || handleMatch[1]
        };
      }
    }

    return null;
  }
}