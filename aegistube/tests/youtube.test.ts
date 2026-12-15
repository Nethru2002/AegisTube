import { describe, expect, it } from 'vitest';
import {
  extractVideoId,
  formatDuration,
  formatTimestamp,
  parseTimestamp
} from '@/shared/youtube';

describe('YouTube URL & Time Utilities', () => {
  it('extracts video IDs from watch, short, live, embed, and youtu.be URLs', () => {
    expect(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('formats and parses timestamps cleanly', () => {
    expect(formatTimestamp(75.5)).toBe('1:15.50');
    expect(parseTimestamp('1:15.50')).toBe(75.5);
    expect(parseTimestamp('1:02:03')).toBe(3723);
    expect(parseTimestamp('42.5')).toBe(42.5);
    expect(parseTimestamp('invalid')).toBeNull();
    expect(formatDuration(3665)).toBe('1h 1m 5s');
  });
});