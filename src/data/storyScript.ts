import type { LocalizedText } from '../config/i18n';
import type { SpeakerId } from '../config/campaign';

export interface StoryBeat {
  speaker: SpeakerId;
  text: LocalizedText;
}

export interface DossierEntry {
  id: string; // e.g. 'ch1_intel_1'
  chapterId: number;
  code: string;
  title: LocalizedText;
  summary: LocalizedText;
  body: LocalizedText;
}

export interface ChapterStory {
  chapterId: number;
  sectorMapTag: LocalizedText;
  preBriefing: StoryBeat[];
  postDebrief: StoryBeat[];
}

export const STORY_CHAPTERS: Record<number, ChapterStory> = {
  1: {
    chapterId: 1,
    sectorMapTag: { fa: 'بخش ۷ — گذرگاه مرزی', en: 'SECTOR 7 — BORDER PASS' },
    preBriefing: [
      {
        speaker: 'rafiei',
        text: {
          fa: 'سرگرد آرش، تماس پایگاه مرزی قطع شده. وارد گذرگاه شو و وضعیت را گزارش بده.',
          en: 'Major Arash, the border outpost went dark. Breach the pass and report status.',
        },
      },
      {
        speaker: 'arash',
        text: {
          fa: 'سنسورهای محیطی تخریب نشده‌اند؛ از داخل خاموش شده‌اند. این حمله غافلگیرانه نبود.',
          en: 'Perimeter sensors were not breached. Someone shut them off from the inside.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'اسناد ارتباطی را بردار و تانک شن‌آهن را متوقف کن. مسیر پل باید باز شود.',
          en: 'Recover the relay logs and stop the Sand-Iron Tank. Open the road to the bridge.',
        },
      },
    ],
    postDebrief: [
      {
        speaker: 'arash',
        text: {
          fa: 'شن‌آهن منهدم شد. کدهای رمزنگاری‌شده لاگ کاروان از داخل کابین بازیابی شد.',
          en: 'Sand-Iron destroyed. I pulled encrypted convoy logs from the charred command hatch.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'مسیر سوخت و زره مستقیماً به پل دره می‌رسد. آماده عملیات بعدی باش.',
          en: 'Fuel and armor routes lead straight to the gorge bridge. Prep for deployment.',
        },
      },
    ],
  },
  2: {
    chapterId: 2,
    sectorMapTag: { fa: 'دره شمالی — پل معلق', en: 'NORTH GORGE — SUSPENSION SPAN' },
    preBriefing: [
      {
        speaker: 'rafiei',
        text: {
          fa: 'ستون تدارکات کاران در حال عبور از پل شکسته است. نگذار دره قفل شود.',
          en: 'Karran supply convoys are crossing the ruined bridge. Stop them before the gorge locks.',
        },
      },
      {
        speaker: 'arash',
        text: {
          fa: 'اداره آهن چطور این‌همه مهمات و بالگرد دارد؟ کسی از بالا حمایتشان می‌کند.',
          en: 'How does the Iron Directorate field gunships and armor? Someone upstairs is feeding them.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'تمرکزت روی هدف باشد، سرگرد. طوفان بر فراز پل گشت می‌زند.',
          en: 'Keep focus on the objective, Major. The Tempest Gunship owns the span.',
        },
      },
    ],
    postDebrief: [
      {
        speaker: 'arash',
        text: {
          fa: 'سرهنگ، مانیفست بارهای این پل مهر تأیید فعال ستاد را دارد. توضیح بده!',
          en: 'Colonel, these shipping manifests carry active HQ seals. Explain this right now.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'روی فرکانس باز حرف نزن آرش! به سمت پالایشگاه برو؛ پاسخ را آن‌جا می‌گیری.',
          en: 'Not on open channel, Arash. Push into the refinery and you will get answers.',
        },
      },
    ],
  },
  3: {
    chapterId: 3,
    sectorMapTag: { fa: 'مجتمع صنعتی — ترانشه سوخت', en: 'INDUSTRIAL BASIN — REFINERY' },
    preBriefing: [
      {
        speaker: 'arash',
        text: {
          fa: 'مهرهای ستاد جعلی نبودند، رفیعی. پالایشگاه دارد ماشین‌های جنگی کاران را تغذیه می‌کند.',
          en: 'Those HQ seals were real, Rafiei. This refinery feeds Karran’s war engines.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'فرماندهی دستور پروژه خاکستر را داد و بعد عقب‌نشینی کرد. کاران کنترل را گرفت.',
          en: 'Command authorized Project Ash, then pulled out. Karran seized the automated line.',
        },
      },
      {
        speaker: 'arash',
        text: {
          fa: 'غول کوره جلومان ایستاده. می‌شکنمش و مستقیم می‌روم سراغ خودش.',
          en: 'The Furnace Goliath blocks the trench. I will scrap it and take the road to Karran.',
        },
      },
    ],
    postDebrief: [
      {
        speaker: 'arash',
        text: {
          fa: 'دروازه انفجاری پالایشگاه فروریخت. جاده مستقیم به دژ ابسیدین باز شده است.',
          en: 'The blast gate collapsed. The armored highway straight to Obsidian Citadel is open.',
        },
      },
      {
        speaker: 'rafiei',
        text: {
          fa: 'آرش... یادت باشد چرا وارد این دره شدی. نگذار کینه کاران تو را ببلعد.',
          en: 'Arash... remember why we entered this valley. Do not let Karran pull you under.',
        },
      },
    ],
  },
  4: {
    chapterId: 4,
    sectorMapTag: { fa: 'دژ ابسیدین — مرکز فرماندهی', en: 'OBSIDIAN CITADEL — COMMAND CORE' },
    preBriefing: [
      {
        speaker: 'rafiei',
        text: {
          fa: 'آخرین دستور ستاد روشن است: سرورها و تمام مدارک را نابود کن. چیزی بیرون نرود.',
          en: 'HQ orders are absolute: purge all servers and vaults. Nothing leaves the citadel.',
        },
      },
      {
        speaker: 'arash',
        text: {
          fa: 'نفرین به دستور دفن حقیقت. هم‌رزمانم برای لاپوشانی جان ندادند.',
          en: 'I will not bury the truth. My squad did not die for a clean dossier.',
        },
      },
      {
        speaker: 'karran',
        text: {
          fa: 'بالاخره فهمیدی دشمن واقعی کیست، آرش. بیا؛ دژ ابسیدین منتظر توست.',
          en: 'At last you see who betrayed us, Arash. Come then — Obsidian Citadel awaits.',
        },
      },
    ],
    postDebrief: [
      {
        speaker: 'arash',
        text: {
          fa: 'دژ ابسیدین از پا درآمد. نبرد تمام شد؛ حالا نوبت حقیقت است.',
          en: 'The Obsidian Dreadnought is down. The battle ends here — now comes the truth.',
        },
      },
    ],
  },
};

export const ENDINGS: { standard: StoryBeat[]; trueEnding: StoryBeat[] } = {
  standard: [
    {
      speaker: 'rafiei',
      text: {
        fa: 'ارتباط قطع شد و دره آرام گرفت. ستاد پرونده بخش ۷ را به‌طور کامل طبقه‌بندی می‌کند.',
        en: 'Threat neutralized. High Command is sealing every file from Sector 7 under blackout.',
      },
    },
    {
      speaker: 'arash',
      text: {
        fa: 'مأموریت تمام شد... اما تا همه دوازده سند کامل نشوند، کسی نمی‌داند چه گذشت.',
        en: 'The mission is over... yet without all twelve dossiers, nobody will know why we bled.',
      },
    },
  ],
  trueEnding: [
    {
      speaker: 'arash',
      text: {
        fa: 'دوازده سند رمزگشایی شد. دکل اصلی دژ را گرفتم و کل ماجرا روی موج باز پخش می‌شود!',
        en: 'All twelve dossiers decrypted. I hijacked the relay tower — broadcasting on open bands.',
      },
    },
    {
      speaker: 'rafiei',
      text: {
        fa: 'آرش، چه کار کردی؟... شاید وقتش بود یکی این سکوت کثیف را بشکند.',
        en: 'Arash, what have you done? ...Perhaps it was time someone broke this silence.',
      },
    },
    {
      speaker: 'arash',
      text: {
        fa: 'نه جنایت کاران و نه پنهان‌کاری ستاد دیگر در سایه نمی‌ماند. خاکستر تمام شد.',
        en: 'Neither Karran’s purge nor HQ’s cover-up hides in the dark anymore. Operation Ash ends.',
      },
    },
  ],
};

export const INTEL_DOSSIERS: readonly DossierEntry[] = [
  // OP-01
  {
    id: 'ch1_intel_1',
    chapterId: 1,
    code: 'DOC-01A',
    title: { fa: 'گزارش خاموشی سنسورها', en: 'Outpost Sensor Override Log' },
    summary: { fa: 'سنسورهای مرزی با رمز داخلی غیرفعال شدند.', en: 'Border alarms shut off using internal keys.' },
    body: {
      fa: 'ساعت ۰۲:۱۴ بامداد: تمام رادارها و مین‌های حسگر بخش ۷ با کد فرماندهی داخلی غیرفعال شدند. هیچ نشانی از نفوذ خارجی ثبت نشده است.',
      en: '02:14 HRS: All perimeter radar and sensor mines in Sector 7 were disarmed via internal override code. Zero signs of forced entry.',
    },
  },
  {
    id: 'ch1_intel_2',
    chapterId: 1,
    code: 'DOC-01B',
    title: { fa: 'آخرین پیام صوتی پادگان', en: 'Garrison Last Distress Transcript' },
    summary: { fa: 'درخواست پشتیبانی بی‌پاسخ ماند.', en: 'Backup request intentionally ignored.' },
    body: {
      fa: '«ما محاصره شده‌ایم... تانک‌های خودی به سمتمان شلیک می‌کنند! ستاد فرماندهی، چرا خط پشتیبانی بسته است؟!» — ارتباط در دقیقه چهارم قطع شد.',
      en: '"We are surrounded... friendly armor is firing on our walls! Command, why is support offline?!" — Signal lost at 04:11.',
    },
  },
  {
    id: 'ch1_intel_3',
    chapterId: 1,
    code: 'DOC-01C',
    title: { fa: 'کلید مسیریابی کاروان شن‌آهن', en: 'Sand-Iron Convoy Routing Key' },
    summary: { fa: 'خط تدارکات به پل دره شمالی متصل است.', en: 'Logistics track points to the north gorge.' },
    body: {
      fa: 'کلید رمزگشایی محموله سوخت نشان می‌دهد هر سه شب یک کاروان سنگین از گذرگاه مرزی به پل معلق دره منتقل می‌شود.',
      en: 'Decrypted fuel ledger proves heavy armored convoys cross the north gorge span every seventy-two hours.',
    },
  },
  // OP-02
  {
    id: 'ch2_intel_1',
    chapterId: 2,
    code: 'DOC-02A',
    title: { fa: 'دستور تخریب پل', en: 'Bridge Demolition Order' },
    summary: { fa: 'فرمان تخریب تنها برای حبس نیروها صادر شد.', en: 'Order drafted to trap survivors in sector.' },
    body: {
      fa: 'پروژه انزوا: پس از عبور آخرین کانتینر پروژه خاکستر، عرشه شرقی پل منهدم شود تا راه خروج گردان قطع گردد.',
      en: 'Directive Containment: Once the final Ash cargo clears, blow the eastern span to lock down the garrison.',
    },
  },
  {
    id: 'ch2_intel_2',
    chapterId: 2,
    code: 'DOC-02B',
    title: { fa: 'مهر محرمانه ارسال ستاد', en: 'Intercepted HQ Supply Seal' },
    summary: { fa: 'امضای دیجیتال فعال ستاد روی محموله‌ها.', en: 'Active HQ digital signatures on crates.' },
    body: {
      fa: 'بررسی بارنامه‌های بالگرد نشان می‌دهد قطعات زرهی و سوخت تا دو روز پیش با امضای معتبر ستاد مرکزی صادر شده‌اند.',
      en: 'Cargo manifests confirm armor plates and fuel cleared central HQ inspection as recently as forty-eight hours ago.',
    },
  },
  {
    id: 'ch2_intel_3',
    chapterId: 2,
    code: 'DOC-02C',
    title: { fa: 'برنامه پرواز بالگرد طوفان', en: 'Tempest Gunship Flight Manifest' },
    summary: { fa: 'اسکادران ضربت به پالایشگاه سوخت متصل است.', en: 'Gunship sortie loops from refinery core.' },
    body: {
      fa: 'تمام سورتی‌های هوایی بالگرد طوفان برای سوخت‌گیری و مسلح‌سازی مجدد در سکوی شرقی ترانشه پالایشگاه فرود می‌آیند.',
      en: 'All Tempest attack sorties refuel and rearm on the eastern pad of the burning refinery trench.',
    },
  },
  // OP-03
  {
    id: 'ch3_intel_1',
    chapterId: 3,
    code: 'DOC-03A',
    title: { fa: 'یادداشت محرمانه پروژه خاکستر', en: 'Project Ash Black-Ops Memo' },
    summary: { fa: 'برنامه ساخت ماشین‌های جنگی خودکار.', en: 'Secret autonomous war-engine program.' },
    body: {
      fa: 'طرح آزمایشی خاکستر برای توسعه تانک‌ها و ربات‌های سنگین مستقل خارج از نظارت نظامی طراحی و در پالایشگاه مخفی شد.',
      en: 'Project Ash built autonomous armored siege platforms off-ledger, concealed beneath the industrial refinery.',
    },
  },
  {
    id: 'ch3_intel_2',
    chapterId: 3,
    code: 'DOC-03B',
    title: { fa: 'نقشه هسته خودکار پالایشگاه', en: 'Refinery Autonomous Core Blueprint' },
    summary: { fa: 'نقطه ضعف حرارتی غول کوره.', en: 'Thermal stress point on Goliath walkers.' },
    body: {
      fa: 'کوره جلویی ربات محاصره هنگام شارژ سنگین از هم‌گسیختگی حرارتی رنج می‌برد و آسیب‌پذیری شدید پیدا می‌کند.',
      en: 'Front grate vents bleed excessive plasma heat during heavy mortar cycles, exposing main hydraulic relays.',
    },
  },
  {
    id: 'ch3_intel_3',
    chapterId: 3,
    code: 'DOC-03C',
    title: { fa: 'فرمان سانسور‌شده رفیعی', en: "Rafiei's Redacted Blackout Directive" },
    summary: { fa: 'رفیعی مجبور به اجرای فرمان سکوت شده بود.', en: 'Rafiei signed blackout order under duress.' },
    body: {
      fa: 'یادداشت حاشیه‌ای سرهنگ رفیعی: «با این کار جان صد سرباز را به خطر می‌اندازیم. تنها راه جبران، رساندن آرش به حقیقت است.»',
      en: 'Margin note signed Col. Rafiei: "This seals a hundred soldiers in the ash. Sending Arash is our only shot at truth."',
    },
  },
  // OP-04
  {
    id: 'ch4_intel_1',
    chapterId: 4,
    code: 'DOC-04A',
    title: { fa: 'نوار صوتی جدایی ژنرال کاران', en: "Karran's Defection Recording" },
    summary: { fa: 'چرا کاران اداره آهن را ساخت.', en: 'Why Karran founded the Iron Directorate.' },
    body: {
      fa: '«وقتی فرماندهی تو را مثل خاکستر دور می‌ریزد، تنها زره و آهن تو را زنده نگه می‌دارد. دیگر برای سایه‌ها نمی‌جنگم.»',
      en: '"When command throws soldiers away like ash, only iron keeps you alive. I stopped fighting for shadows."',
    },
  },
  {
    id: 'ch4_intel_2',
    chapterId: 4,
    code: 'DOC-04B',
    title: { fa: 'مشخصات آسیب‌پذیری دژ ابسیدین', en: 'Dreadnought Reactor Vulnerability Spec' },
    summary: { fa: 'هسته تنها هنگام بازشدن دریچه‌ها آسیب‌پذیر است.', en: 'Core vulnerable strictly during blast-door vent.' },
    body: {
      fa: 'دریچه زرهی سینه دژ ابسیدین برای تخلیه فشار راکتور کهربایی به‌طور دوره‌ای باز می‌شود؛ شلیک به هسته باز، زره را می‌شکند.',
      en: 'Forward blast doors slide open on overheat cycles to vent the amber core. Only then can rounds breach containment.',
    },
  },
  {
    id: 'ch4_intel_3',
    chapterId: 4,
    code: 'DOC-04C',
    title: { fa: 'رمز بازکردن دکل پخش سراسری', en: 'Citadel Broadcast Override Cipher' },
    summary: { fa: 'کلید افشای تمام اسناد در سطح کشور.', en: 'Master key to broadcast all 12 dossiers.' },
    body: {
      fa: 'رمز U-94 برای دورزدن رمزنگاری ستاد و پخش عمومی پرونده‌های پروژه خاکستر از آنتن بلند دژ ابسیدین.',
      en: 'Cipher U-94 overrides military encryption on the citadel spire, pushing every Project Ash dossier to open bands.',
    },
  },
];

export function getDossiersForChapter(chapterId: number): DossierEntry[] {
  return INTEL_DOSSIERS.filter((d) => d.chapterId === chapterId);
}
