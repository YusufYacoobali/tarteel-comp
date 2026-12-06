export interface Word {
  key: string;
  page: number;
  line: number;
  position: number;
  id: number;
  text: string;
  marker: boolean;
  verse: string;
}
export interface MushafLine {
  number: number;
  type: "ayah" | "surah_name" | "basmallah";
  centered: boolean;
  width: number;
  surah?: number;
  words: Word[];
}
export interface MushafPage {
  number: number;
  lines: MushafLine[];
  verses: string[];
}
