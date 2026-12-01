/**
 * Videodagi shriftlar (sarlavha va subtitr uchun bitta ro'yxat). Id'lar worker'dagi HeadlineFonts bilan bir xil
 * (app: YtAuto.Core/Pipeline/HeadlineFonts.cs). Bu yerdagi next/font faqat sozlamalardagi namunalar uchun;
 * videoda worker o'zidagi .ttf fayllardan foydalanadi.
 */
import { Anton, Bangers, Fraunces, Lilita_One, Montserrat, Playfair_Display, Poppins, Recursive, Rubik_Glitch, Shantell_Sans } from "next/font/google";
import type { HeadlineFontId } from "./types";

// next/font faqat literal parametrlarni qabul qiladi.
const montserrat = Montserrat({ subsets: ["latin"], display: "swap", preload: false });
const anton = Anton({ subsets: ["latin"], weight: "400", display: "swap", preload: false });
const poppins = Poppins({ subsets: ["latin"], weight: "800", display: "swap", preload: false });
const bangers = Bangers({ subsets: ["latin"], weight: "400", display: "swap", preload: false });
const lilita = Lilita_One({ subsets: ["latin"], weight: "400", display: "swap", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], style: "italic", display: "swap", preload: false });
const fraunces = Fraunces({ subsets: ["latin"], display: "swap", preload: false });
const recursive = Recursive({ subsets: ["latin"], display: "swap", preload: false });
const rubikGlitch = Rubik_Glitch({ subsets: ["latin"], weight: "400", display: "swap", preload: false });
const shantell = Shantell_Sans({ subsets: ["latin"], display: "swap", preload: false });

export type VideoFont = { id: Exclude<HeadlineFontId, "">; name: string; sub: string; family: string };

/** Subtitr uchun tavsiya etilganlar avval. */
export const VIDEO_FONTS: VideoFont[] = [
  { id: "montserrat", name: "Montserrat", sub: "Reels/Shorts klassikasi, juda qalin", family: montserrat.style.fontFamily },
  { id: "anton", name: "Anton", sub: "Tor, baland — MrBeast uslubi", family: anton.style.fontFamily },
  { id: "poppins", name: "Poppins", sub: "Yumaloq geometrik, toza", family: poppins.style.fontFamily },
  { id: "bangers", name: "Bangers", sub: "Komiks, quvnoq", family: bangers.style.fontFamily },
  { id: "lilita-one", name: "Lilita One", sub: "Yumshoq, o'yinqaroq", family: lilita.style.fontFamily },
  { id: "playfair", name: "Playfair Display", sub: "Nafis kursiv serif", family: playfair.style.fontFamily },
  { id: "fraunces", name: "Fraunces", sub: "Nafis serif, jurnal uslubi", family: fraunces.style.fontFamily },
  { id: "recursive", name: "Recursive", sub: "Zamonaviy, texnik sans", family: recursive.style.fontFamily },
  { id: "rubik-glitch", name: "Rubik Glitch", sub: "Glitch effektli", family: rubikGlitch.style.fontFamily },
  { id: "shantell-sans", name: "Shantell Sans", sub: "Qo'lda yozilgandek, samimiy", family: shantell.style.fontFamily },
];

export const fontFamilyOf = (id: string): string | undefined => VIDEO_FONTS.find((f) => f.id === id)?.family;
export const playfairFamily = playfair.style.fontFamily;
