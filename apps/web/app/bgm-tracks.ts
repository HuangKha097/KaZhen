export interface BgmTrack {
  id: string;
  titleVi: string;
  titleEn: string;
  subtitleVi: string;
  subtitleEn: string;
  src: string;
}

export const BGM_TRACKS: BgmTrack[] = [
  {
    id: "track-1",
    titleVi: "Giai điệu 1",
    titleEn: "Melody 1",
    subtitleVi: "Nhẹ nhàng thư thái",
    subtitleEn: "Gentle & Calm",
    src: "/audio/bgm/track-1.mp3",
  },
  {
    id: "track-2",
    titleVi: "Giai điệu 2",
    titleEn: "Melody 2",
    subtitleVi: "Tập trung học tập",
    subtitleEn: "Study & Focus",
    src: "/audio/bgm/track-2.mp3",
  },
];

export const DEFAULT_BGM_VOLUME = 0.4; // 40% default volume
