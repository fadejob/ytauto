import { handler } from "@/lib/api";
import { channelAction, getChannelState, type ChannelActionInput } from "@/lib/channel";

/** Kanal va auditoriya tahlili fonda (after) shu route'ning vaqt chegarasida ishlaydi: ~1–4 daqiqa. Faqat foydalanuvchi bosganda. */
export const maxDuration = 300;

export const GET = handler(async () => getChannelState());
/** Javobda kanalning yangi holati ham (shu tranzaksiyada) - ilova alohida GET /api/channel kutmaydi. */
export const POST = handler(async (req) => {
  const r = await channelAction((await req.json()) as ChannelActionInput);
  return { ...r, channel: await getChannelState() };
});
