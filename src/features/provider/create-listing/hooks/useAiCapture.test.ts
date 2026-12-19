import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeAudioMimeType, useAiCapture } from "./useAiCapture";

describe("normalizeAudioMimeType", () => {
  it("strips codec parameters from a webm mimetype", () => {
    expect(normalizeAudioMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
  });

  it("passes through a clean webm mimetype", () => {
    expect(normalizeAudioMimeType("audio/webm")).toBe("audio/webm");
  });

  it("strips codec parameters from an mp4 mimetype", () => {
    expect(normalizeAudioMimeType("audio/mp4;codecs=mp4a.40.2")).toBe(
      "audio/mp4",
    );
  });

  it("passes through a clean mp4 mimetype", () => {
    expect(normalizeAudioMimeType("audio/mp4")).toBe("audio/mp4");
  });

  it("normalizes casing differences", () => {
    expect(normalizeAudioMimeType("AUDIO/WEBM;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMimeType("Audio/Mp4")).toBe("audio/mp4");
  });

  it("rejects an unknown mimetype instead of mislabeling it as webm", () => {
    expect(normalizeAudioMimeType("audio/ogg;codecs=opus")).toBeNull();
    expect(normalizeAudioMimeType("audio/wav")).toBeNull();
    expect(normalizeAudioMimeType("")).toBeNull();
  });
});

describe("useAiCapture microphone lifecycle", () => {
  const stopTrack = vi.fn();
  const startRecorder = vi.fn();
  const getUserMedia = vi.fn<() => Promise<MediaStream>>();
  const stream = {
    getTracks: () => [{ stop: stopTrack }],
  } as unknown as MediaStream;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal("navigator", {
      userAgent: navigator.userAgent,
      mediaDevices: { getUserMedia },
    });
    vi.stubGlobal(
      "MediaRecorder",
      class {
        static isTypeSupported() {
          return true;
        }
        state: RecordingState = "inactive";
        mimeType = "audio/webm";
        constructor(readonly stream: MediaStream) {}
        start() {
          this.state = "recording";
          startRecorder();
        }
        stop() {
          this.state = "inactive";
        }
      },
    );
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("releases a microphone granted after unmount without starting a recorder", async () => {
    const permission = Promise.withResolvers<MediaStream>();
    getUserMedia.mockReturnValueOnce(permission.promise);
    const { result, unmount } = renderHook(() => useAiCapture(vi.fn()));
    act(() => result.current.startRecording());
    unmount();
    await act(async () => {
      permission.resolve(stream);
      await permission.promise;
    });
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(startRecorder).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["close", "cancelRecording"] as const)(
    "releases a microphone granted after %s",
    async (action) => {
      const permission = Promise.withResolvers<MediaStream>();
      getUserMedia.mockReturnValueOnce(permission.promise);
      const { result, unmount } = renderHook(() => useAiCapture(vi.fn()));
      act(() => {
        result.current.startRecording();
        result.current[action]();
      });
      await act(async () => {
        permission.resolve(stream);
        await permission.promise;
      });
      expect(stopTrack).toHaveBeenCalledOnce();
      expect(startRecorder).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      unmount();
    },
  );

  it("releases an active microphone and its timer on unmount", async () => {
    getUserMedia.mockResolvedValueOnce(stream);
    const { result, unmount } = renderHook(() => useAiCapture(vi.fn()));
    await act(async () => {
      result.current.startRecording();
    });
    expect(startRecorder).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
