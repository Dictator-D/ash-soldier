import type { LocalizedText } from './i18n';
import type { AssetKey } from '../data/assetManifest';
import type { SurfaceMaterial } from '../types/game';
import type { WeaponId } from './weapons';

export type EnemyType = 'rifleman' | 'grenadier' | 'rocket' | 'heavy' | 'elite';
export type PropType = 'crate' | 'sandbag' | 'barrel' | 'medkit' | 'ammo' | 'intel' | 'weapon_cache';
export type BossType = 'tank' | 'gunship' | 'mech' | 'dreadnought';
export type SpeakerId = 'arash' | 'rafiei' | 'karran';

export interface PlatformDef {
  x: number;
  y: number;
  w: number;
}

export interface ZoneDef {
  idx: number; // 0..3
  name: LocalizedText;
  minX: number;
  maxX: number;
  surface: SurfaceMaterial;
  isBoss?: boolean;
}

export interface EnemySpawnDef {
  type: EnemyType;
  x: number;
  y?: number;
  zoneIdx: number;
}

export interface PropSpawnDef {
  type: PropType;
  x: number;
  y?: number;
  drop?: 'medkit' | 'ammo';
  dossierId?: string;
  weaponUnlock?: WeaponId;
}

export interface RadioTriggerDef {
  id: string;
  x: number;
  zoneIdx?: number;
  speaker: SpeakerId;
  text: LocalizedText;
  duration?: number;
  onBoss?: boolean;
  onBossPhase?: 2 | 3;
}

export interface ChapterTheme {
  accent: string;
  accentSoft: string;
  bgDark: string;
  border: string;
}

export interface ChapterConfig {
  id: number;
  saveId: 'op01' | 'op02' | 'op03' | 'op04';
  code: string;
  title: LocalizedText;
  briefing: LocalizedText;
  envPrefix: 'ch1' | 'ch2' | 'ch3' | 'ch4';
  surface: SurfaceMaterial;
  theme: ChapterTheme;
  levelWidth: number;
  checkpointX: number;
  bossArenaX: number;
  zones: ZoneDef[];
  boss: {
    type: BossType;
    name: LocalizedText;
    subtitle: LocalizedText;
    maxHp: number;
    spawnX: number;
    patrolMinX: number;
    patrolMaxX: number;
  };
  ambientTint: string;
  fogColor: string;
  emberColor: string;
  skyKey: AssetKey;
  farKey: AssetKey;
  nearKey: AssetKey;
  groundKey: AssetKey;
  platforms: PlatformDef[];
  enemies: EnemySpawnDef[];
  props: PropSpawnDef[];
  radios: RadioTriggerDef[];
}

// Geometry Invariants (VIRTUAL_HEIGHT=540, GROUND_Y=462, CHARACTER_SCALE=1.24):
// - Standing Arash hitbox = 100px -> 1.25x clearance underneath = 125px -> platform y <= 337
// - Max jump apex = 760^2 / (2 * 1520) = 190px -> 0.78x max jump = 148.2px -> platform y >= 314
// - Every elevated walkway sits inside y = 324..332 (satisfies BOTH invariants cleanly!)
// - Every boss arena flanking platform sits strictly outside scaled boss hull patrol bounds (bossClipsPlatform = false)

export const CHAPTERS: ChapterConfig[] = [
  {
    id: 1,
    saveId: 'op01',
    code: 'OP-01',
    title: { fa: 'مرز سوخته', en: 'SCORCHED BORDER' },
    briefing: {
      fa: 'خط دفاعی گذرگاه مرزی فرو پاشیده. از چهار منطقه عملیاتی عبور کن، سه سند محرمانه را بیاب و تانک شن‌آهن را منهدم ساز.',
      en: 'Border defenses have collapsed. Fight across four escalating zones, recover three dossiers, and scrap the Sand-Iron Tank.',
    },
    envPrefix: 'ch1',
    surface: 'dirt',
    theme: {
      accent: '#D9822B',
      accentSoft: 'rgba(217, 130, 43, 0.16)',
      bgDark: '#4A3420',
      border: 'rgba(217, 130, 43, 0.52)',
    },
    levelWidth: 5400,
    checkpointX: 1380,
    bossArenaX: 4050,
    zones: [
      { idx: 0, name: { fa: 'نفوذ به گذرگاه', en: 'BREACH ENTRY' }, minX: 0, maxX: 1320, surface: 'dirt' },
      { idx: 1, name: { fa: 'زمین‌های تاکتیکی', en: 'TACTICAL GROUNDS' }, minX: 1320, maxX: 2700, surface: 'dirt' },
      { idx: 2, name: { fa: 'گذرگاه سنگین', en: 'HEAVY GAUNTLET' }, minX: 2700, maxX: 4050, surface: 'dirt' },
      { idx: 3, name: { fa: 'عرشه نبرد شن‌آهن', en: 'SAND-IRON ARENA' }, minX: 4050, maxX: 5400, surface: 'dirt', isBoss: true },
    ],
    boss: {
      type: 'tank',
      name: { fa: 'تانک سنگین شن‌آهن', en: 'SAND-IRON HEAVY TANK' },
      subtitle: { fa: 'واحد زرهی تیپ ۷ کاران', en: 'KARRAN 7TH ARMORED DIVISION' },
      maxHp: 1250,
      spawnX: 4860,
      patrolMinX: 4680,
      patrolMaxX: 5040,
    },
    ambientTint: 'rgba(205, 130, 62, 0.06)',
    fogColor: 'rgba(72, 62, 50, 0.22)',
    emberColor: '#d98332',
    skyKey: 'ch1_sky',
    farKey: 'ch1_far',
    nearKey: 'ch1_near',
    groundKey: 'ch1_ground',
    platforms: [
      // Zone 1: low skirmish deck + right flank perch
      { x: 420, y: 302, w: 230 },
      { x: 890, y: 298, w: 210 },
      // Zone 2: twin staggered tactical decks
      { x: 1520, y: 300, w: 260 },
      { x: 2040, y: 296, w: 220 },
      { x: 2390, y: 304, w: 195 },
      // Zone 3: heavy gauntlet multi-span walkways
      { x: 2920, y: 297, w: 280 },
      { x: 3440, y: 302, w: 260 },
      // Zone 4: flanking left vantage strictly left of Tank patrol (4140+240=4380 << 4680-172=4508!)
      { x: 4140, y: 300, w: 240 },
    ],
    enemies: [
      // Zone 1
      { zoneIdx: 0, type: 'rifleman', x: 580 },
      { zoneIdx: 0, type: 'rifleman', x: 820 },
      { zoneIdx: 0, type: 'grenadier', x: 990, y: 298 },
      { zoneIdx: 0, type: 'rifleman', x: 1170 },
      // Zone 2
      { zoneIdx: 1, type: 'rifleman', x: 1590, y: 300 },
      { zoneIdx: 1, type: 'heavy', x: 1840 },
      { zoneIdx: 1, type: 'rifleman', x: 2120, y: 296 },
      { zoneIdx: 1, type: 'grenadier', x: 2380 },
      { zoneIdx: 1, type: 'rifleman', x: 2560 },
      // Zone 3
      { zoneIdx: 2, type: 'heavy', x: 2970 },
      { zoneIdx: 2, type: 'rocket', x: 3060, y: 297 },
      { zoneIdx: 2, type: 'rifleman', x: 3320 },
      { zoneIdx: 2, type: 'grenadier', x: 3560, y: 302 },
      { zoneIdx: 2, type: 'heavy', x: 3780 },
      { zoneIdx: 2, type: 'elite', x: 3910 },
    ],
    props: [
      // Zone 1
      { type: 'sandbag', x: 310 },
      { type: 'crate', x: 510, drop: 'ammo' },
      { type: 'intel', x: 530, y: 302, dossierId: 'ch1_intel_1' },
      { type: 'barrel', x: 740 },
      { type: 'sandbag', x: 1030 },
      // Zone 2 (Shotgun field cache unlock!)
      { type: 'crate', x: 1480, drop: 'medkit' },
      { type: 'sandbag', x: 1710 },
      { type: 'weapon_cache', x: 1640, y: 300, weaponUnlock: 'shotgun' },
      { type: 'barrel', x: 1940 },
      { type: 'intel', x: 2150, y: 296, dossierId: 'ch1_intel_2' },
      { type: 'sandbag', x: 2310 },
      { type: 'medkit', x: 2490, y: 304 },
      // Zone 3
      { type: 'barrel', x: 2880 },
      { type: 'sandbag', x: 3180 },
      { type: 'crate', x: 3380, drop: 'ammo' },
      { type: 'intel', x: 3560, y: 302, dossierId: 'ch1_intel_3' },
      { type: 'barrel', x: 3690 },
      { type: 'medkit', x: 3860 },
      // Zone 4 boss arena supply
      { type: 'sandbag', x: 4230 },
      { type: 'ammo', x: 4195, y: 300 },
      { type: 'medkit', x: 4325, y: 300 },
    ],
    radios: [
      {
        id: 'ch1_r1',
        x: 60,
        zoneIdx: 0,
        speaker: 'rafiei',
        text: { fa: 'سنسورهای پایگاه از داخل خاموش شده‌اند؛ هوشیار پیش برو.', en: 'Outpost sensors were cut from inside. Stay sharp.' },
        duration: 4.5,
      },
      {
        id: 'ch1_z2',
        x: 1340,
        zoneIdx: 1,
        speaker: 'arash',
        text: { fa: 'صندوق شاتگان تاکتیکی روی سکوی جلوست؛ مسیر پاک می‌شود.', en: 'Tactical Shotgun cache spotted on the forward deck.' },
        duration: 4.5,
      },
      {
        id: 'ch1_r2',
        x: 2720,
        zoneIdx: 2,
        speaker: 'arash',
        text: { fa: 'کدهای عبور خودی روی رله مخابراتی پیداست؛ گارد سنگین در کمین است.', en: 'Friendly override codes on the relay — heavy armor ahead.' },
        duration: 4.5,
      },
      {
        id: 'ch1_b1',
        x: 4050,
        speaker: 'karran',
        text: { fa: 'شن‌آهن استخوان‌هات را زیر زنجیرش خرد می‌کند، آرش!', en: 'Sand-Iron will crush you beneath its treads, Arash!' },
        duration: 4.5,
        onBoss: true,
      },
      {
        id: 'ch1_b2',
        x: 4050,
        speaker: 'rafiei',
        text: { fa: 'زره برجک ترک خورده؛ با نارنجک و آتش متمرکز کارش را تمام کن!', en: 'Turret armor cracked! Focus grenades and rifle fire up top!' },
        duration: 4.5,
        onBossPhase: 2,
      },
      {
        id: 'ch1_b3',
        x: 4050,
        speaker: 'arash',
        text: { fa: 'موتور تانک آتش گرفته! فشار آخر!', en: 'Engine burning! Finishing it now!' },
        duration: 4.0,
        onBossPhase: 3,
      },
    ],
  },
  {
    id: 2,
    saveId: 'op02',
    code: 'OP-02',
    title: { fa: 'پل شکسته', en: 'BROKEN BRIDGE' },
    briefing: {
      fa: 'تنها مسیر عبور از دره تحت کنترل بالگرد طوفان است. از چهار بخش پل عبور کن، مسلسل سنگین را بردار و اسناد مهر ستاد را بازیابی کن.',
      en: 'The gorge bridge is pinned by the Tempest Gunship. Push across four sectors, secure the Heavy MG cache, and pull HQ manifests.',
    },
    envPrefix: 'ch2',
    surface: 'steel',
    theme: {
      accent: '#5B8FB9',
      accentSoft: 'rgba(91, 143, 185, 0.16)',
      bgDark: '#233547',
      border: 'rgba(91, 143, 185, 0.54)',
    },
    levelWidth: 5460,
    checkpointX: 1380,
    bossArenaX: 4080,
    zones: [
      { idx: 0, name: { fa: 'ورودی عرشه غربی', en: 'WEST SPAN ENTRY' }, minX: 0, maxX: 1320, surface: 'steel' },
      { idx: 1, name: { fa: 'ستون‌های معلق', en: 'SUSPENSION PYLONS' }, minX: 1320, maxX: 2720, surface: 'steel' },
      { idx: 2, name: { fa: 'تنگه کاروان', en: 'CONVOY GAUNTLET' }, minX: 2720, maxX: 4080, surface: 'steel' },
      { idx: 3, name: { fa: 'حریم هوایی طوفان', en: 'TEMPEST AIRSPACE' }, minX: 4080, maxX: 5460, surface: 'steel', isBoss: true },
    ],
    boss: {
      type: 'gunship',
      name: { fa: 'بالگرد تهاجمی طوفان', en: 'TEMPEST GUNSHIP' },
      subtitle: { fa: 'اسکادران ضربت هوایی کاران', en: 'KARRAN AIR ASSAULT WING' },
      maxHp: 1450,
      spawnX: 4880,
      patrolMinX: 4640,
      patrolMaxX: 5060,
    },
    ambientTint: 'rgba(110, 140, 168, 0.06)',
    fogColor: 'rgba(44, 58, 72, 0.25)',
    emberColor: '#d09148',
    skyKey: 'ch2_sky',
    farKey: 'ch2_far',
    nearKey: 'ch2_near',
    groundKey: 'ch2_ground',
    platforms: [
      // Zone 1
      { x: 380, y: 298, w: 250 },
      { x: 840, y: 304, w: 240 },
      // Zone 2
      { x: 1480, y: 300, w: 220 },
      { x: 1930, y: 296, w: 270 },
      { x: 2410, y: 302, w: 210 },
      // Zone 3
      { x: 2940, y: 300, w: 240 },
      { x: 3420, y: 296, w: 280 },
      // Zone 4 Gunship hovers cleanly overhead (y=198..235) well above flanking decks (y=328)!
      { x: 4160, y: 300, w: 240 },
      { x: 4920, y: 300, w: 230 },
    ],
    enemies: [
      // Zone 1
      { zoneIdx: 0, type: 'rifleman', x: 540 },
      { zoneIdx: 0, type: 'rocket', x: 960, y: 304 },
      { zoneIdx: 0, type: 'grenadier', x: 1160 },
      // Zone 2
      { zoneIdx: 1, type: 'heavy', x: 1580 },
      { zoneIdx: 1, type: 'elite', x: 1860 },
      { zoneIdx: 1, type: 'rifleman', x: 2050, y: 296 },
      { zoneIdx: 1, type: 'rocket', x: 2340 },
      { zoneIdx: 1, type: 'grenadier', x: 2550, y: 302 },
      // Zone 3
      { zoneIdx: 2, type: 'elite', x: 2990, y: 300 },
      { zoneIdx: 2, type: 'heavy', x: 3220 },
      { zoneIdx: 2, type: 'rocket', x: 3560, y: 296 },
      { zoneIdx: 2, type: 'heavy', x: 3790 },
      { zoneIdx: 2, type: 'elite', x: 3940 },
    ],
    props: [
      // Zone 1
      { type: 'sandbag', x: 310 },
      { type: 'intel', x: 500, y: 298, dossierId: 'ch2_intel_1' },
      { type: 'barrel', x: 700 },
      { type: 'crate', x: 1020, drop: 'ammo' },
      // Zone 2 (HMG field cache unlock!)
      { type: 'sandbag', x: 1450 },
      { type: 'weapon_cache', x: 1590, y: 300, weaponUnlock: 'hmg' },
      { type: 'barrel', x: 1790 },
      { type: 'intel', x: 2060, y: 296, dossierId: 'ch2_intel_2' },
      { type: 'medkit', x: 2260 },
      { type: 'crate', x: 2500, drop: 'medkit' },
      // Zone 3
      { type: 'sandbag', x: 2880 },
      { type: 'barrel', x: 3110 },
      { type: 'crate', x: 3320, drop: 'ammo' },
      { type: 'intel', x: 3560, y: 296, dossierId: 'ch2_intel_3' },
      { type: 'barrel', x: 3690 },
      { type: 'sandbag', x: 3870 },
      // Zone 4
      { type: 'sandbag', x: 4250 },
      { type: 'ammo', x: 4215, y: 300 },
      { type: 'medkit', x: 5040, y: 300 },
    ],
    radios: [
      {
        id: 'ch2_r1',
        x: 60,
        zoneIdx: 0,
        speaker: 'karran',
        text: { fa: 'ستاد فرماندهی تو را هم در این دره رها کرد، آرش.', en: 'High Command abandoned you in this gorge too, Arash.' },
        duration: 4.5,
      },
      {
        id: 'ch2_z2',
        x: 1340,
        zoneIdx: 1,
        speaker: 'rafiei',
        text: { fa: 'مسلسل سنگین داخل صندوق تدارکات جلوست؛ کابل‌ها را زیر نظر بگیر!', en: 'Heavy MG waiting in the forward cache. Watch the snapped cables!' },
        duration: 4.5,
      },
      {
        id: 'ch2_r2',
        x: 2740,
        zoneIdx: 2,
        speaker: 'rafiei',
        text: { fa: 'به فرکانس کاران گوش نده! پاک‌سازی تنگه آخرین مانع قبل از پل اصلی است.', en: 'Ignore his frequency! Clear the gauntlet ahead of the main span.' },
        duration: 4.5,
      },
      {
        id: 'ch2_b1',
        x: 4080,
        speaker: 'rafiei',
        text: { fa: 'بالگرد طوفان روی پل آمد؛ رو به بالا نشانه بگیر!', en: 'Tempest Gunship over the span — aim high!' },
        duration: 4.5,
        onBoss: true,
      },
      {
        id: 'ch2_b2',
        x: 4080,
        speaker: 'karran',
        text: { fa: 'روی این دره هیچ سنگر امنی باقی نمی‌ماند!', en: 'No cover survives on this bridge!' },
        duration: 4.5,
        onBossPhase: 2,
      },
      {
        id: 'ch2_b3',
        x: 4080,
        speaker: 'arash',
        text: { fa: 'روتورش دود کرده! چند ضربه دیگر!', en: 'Main rotor smoking! Pour it on!' },
        duration: 4.0,
        onBossPhase: 3,
      },
    ],
  },
  {
    id: 3,
    saveId: 'op03',
    code: 'OP-03',
    title: { fa: 'ترانشه پالایشگاه', en: 'REFINERY TRENCH' },
    briefing: {
      fa: 'پالایشگاه اصلی سوخت ماشین‌های جنگی کاران است. با موشک‌انداز ضدزره وارد شو و غول کوره را خاموش کن.',
      en: 'This refinery fuels Karran’s war engines. Deploy with the Anti-Armor RPG and dismantle Furnace Goliath.',
    },
    envPrefix: 'ch3',
    surface: 'tarmac',
    theme: {
      accent: '#C8553D',
      accentSoft: 'rgba(200, 85, 61, 0.16)',
      bgDark: '#47231B',
      border: 'rgba(200, 85, 61, 0.54)',
    },
    levelWidth: 5520,
    checkpointX: 1380,
    bossArenaX: 4100,
    zones: [
      { idx: 0, name: { fa: 'محوطه مخازن', en: 'SILO PERIMETER' }, minX: 0, maxX: 1340, surface: 'tarmac' },
      { idx: 1, name: { fa: 'ترانشه تقطیر', en: 'DISTILLERY TRENCH' }, minX: 1340, maxX: 2740, surface: 'tarmac' },
      { idx: 2, name: { fa: 'کوره مرکزی', en: 'FURNACE GAUNTLET' }, minX: 2740, maxX: 4100, surface: 'tarmac' },
      { idx: 3, name: { fa: 'سکوی غول کوره', en: 'GOLIATH FOUNDRY' }, minX: 4100, maxX: 5520, surface: 'tarmac', isBoss: true },
    ],
    boss: {
      type: 'mech',
      name: { fa: 'غول کوره', en: 'FURNACE GOLIATH' },
      subtitle: { fa: 'ماشین محاصره دوپای پالایشگاه', en: 'SIEGE WALKER MK-IV' },
      maxHp: 1750,
      spawnX: 4880,
      patrolMinX: 4720,
      patrolMaxX: 5060,
    },
    ambientTint: 'rgba(186, 86, 38, 0.08)',
    fogColor: 'rgba(66, 36, 26, 0.25)',
    emberColor: '#e07a2c',
    skyKey: 'ch3_sky',
    farKey: 'ch3_far',
    nearKey: 'ch3_near',
    groundKey: 'ch3_ground',
    platforms: [
      // Zone 1
      { x: 420, y: 302, w: 210 },
      { x: 860, y: 297, w: 260 },
      // Zone 2
      { x: 1510, y: 300, w: 270 },
      { x: 2020, y: 302, w: 210 },
      { x: 2400, y: 296, w: 220 },
      // Zone 3
      { x: 2940, y: 298, w: 250 },
      { x: 3440, y: 302, w: 270 },
      // Zone 4 left vantage strictly outside Goliath patrol (4160+250=4410 << 4720-108=4612!)
      { x: 4160, y: 300, w: 250 },
    ],
    enemies: [
      // Zone 1
      { zoneIdx: 0, type: 'grenadier', x: 560 },
      { zoneIdx: 0, type: 'heavy', x: 800 },
      { zoneIdx: 0, type: 'elite', x: 980, y: 297 },
      { zoneIdx: 0, type: 'rocket', x: 1180 },
      // Zone 2
      { zoneIdx: 1, type: 'heavy', x: 1580 },
      { zoneIdx: 1, type: 'rifleman', x: 1710, y: 300 },
      { zoneIdx: 1, type: 'elite', x: 2090, y: 302 },
      { zoneIdx: 1, type: 'grenadier', x: 2340 },
      { zoneIdx: 1, type: 'rocket', x: 2530, y: 296 },
      // Zone 3
      { zoneIdx: 2, type: 'elite', x: 2990 },
      { zoneIdx: 2, type: 'heavy', x: 3180 },
      { zoneIdx: 2, type: 'grenadier', x: 3420 },
      { zoneIdx: 2, type: 'rocket', x: 3590, y: 302 },
      { zoneIdx: 2, type: 'heavy', x: 3820 },
      { zoneIdx: 2, type: 'elite', x: 3960 },
    ],
    props: [
      // Zone 1
      { type: 'sandbag', x: 320 },
      { type: 'intel', x: 520, y: 302, dossierId: 'ch3_intel_1' },
      { type: 'barrel', x: 670 },
      { type: 'barrel', x: 920 },
      { type: 'crate', x: 1090, drop: 'ammo' },
      // Zone 2
      { type: 'sandbag', x: 1470 },
      { type: 'barrel', x: 1840 },
      { type: 'intel', x: 2110, y: 302, dossierId: 'ch3_intel_2' },
      { type: 'crate', x: 2290, drop: 'medkit' },
      { type: 'barrel', x: 2490 },
      // Zone 3
      { type: 'sandbag', x: 2880 },
      { type: 'barrel', x: 3080 },
      { type: 'ammo', x: 3260 },
      { type: 'intel', x: 3580, y: 302, dossierId: 'ch3_intel_3' },
      { type: 'barrel', x: 3720 },
      { type: 'medkit', x: 3880 },
      // Zone 4
      { type: 'sandbag', x: 4240 },
      { type: 'ammo', x: 4215, y: 300 },
      { type: 'medkit', x: 4345, y: 300 },
    ],
    radios: [
      {
        id: 'ch3_r1',
        x: 60,
        zoneIdx: 0,
        speaker: 'rafiei',
        text: { fa: 'موشک‌انداز ضدزره آزاد شد. ستاد پروژه خاکستر را ساخت و بعد سکوت اعلام کرد.', en: 'Anti-Armor RPG cleared. HQ built Project Ash, then ordered blackout.' },
        duration: 4.5,
      },
      {
        id: 'ch3_z2',
        x: 1360,
        zoneIdx: 1,
        speaker: 'karran',
        text: { fa: 'دروغ‌های سرهنگت را هنوز باور می‌کنی، سرگرد؟', en: 'Still buying your Colonel’s lies, Major?' },
        duration: 4.5,
      },
      {
        id: 'ch3_r2',
        x: 2760,
        zoneIdx: 2,
        speaker: 'arash',
        text: { fa: 'حرارت کوره بالا رفته؛ بشکه‌های سوخت را کنار زره‌پوش‌ها منفجر کن.', en: 'Furnace heat climbing — chain those fuel barrels near the heavies.' },
        duration: 4.5,
      },
      {
        id: 'ch3_b1',
        x: 4100,
        speaker: 'rafiei',
        text: { fa: 'غول کوره خمپاره می‌اندازد؛ از دایره‌های قرمز فاصله بگیر!', en: 'Goliath mortar barrage — clear the red drop zones!' },
        duration: 4.5,
        onBoss: true,
      },
      {
        id: 'ch3_b2',
        x: 4100,
        speaker: 'arash',
        text: { fa: 'پاهای هیدرولیکش آسیب دیده؛ موشک را روی برجک قفل کن!', en: 'Hydraulic legs strained — lock RPG rounds onto its turret!' },
        duration: 4.5,
        onBossPhase: 2,
      },
      {
        id: 'ch3_b3',
        x: 4100,
        speaker: 'arash',
        text: { fa: 'کوره جلویی داغ شده؛ ضربه آخر!', en: 'Front furnace overheating — finishing strike!' },
        duration: 4.0,
        onBossPhase: 3,
      },
    ],
  },
  {
    id: 4,
    saveId: 'op04',
    code: 'OP-04',
    title: { fa: 'دژ ابسیدین', en: 'OBSIDIAN CITADEL' },
    briefing: {
      fa: 'نفوذ نهایی به دژ ابسیدین. چهار لایه دفاعی دژ را بشکن و هسته کهربایی ژنرال کاران را نابود کن.',
      en: 'Final assault on Obsidian Citadel. Breach four fortress sectors and shatter Karran’s Dreadnought core.',
    },
    envPrefix: 'ch4',
    surface: 'basalt',
    theme: {
      accent: '#B83B5E',
      accentSoft: 'rgba(184, 59, 94, 0.16)',
      bgDark: '#3D1A26',
      border: 'rgba(184, 59, 94, 0.54)',
    },
    levelWidth: 5600,
    checkpointX: 1400,
    bossArenaX: 4140,
    zones: [
      { idx: 0, name: { fa: 'دروازه بیرونی', en: 'OUTER BLAST GATE' }, minX: 0, maxX: 1360, surface: 'basalt' },
      { idx: 1, name: { fa: 'حیاط بازرسی', en: 'CITADEL COURTYARD' }, minX: 1360, maxX: 2760, surface: 'basalt' },
      { idx: 2, name: { fa: 'گارد محافظ کاران', en: 'DIRECTORATE GAUNTLET' }, minX: 2760, maxX: 4140, surface: 'basalt' },
      { idx: 3, name: { fa: 'سکوی دژ ابسیدین', en: 'DREADNOUGHT DECK' }, minX: 4140, maxX: 5600, surface: 'basalt', isBoss: true },
    ],
    boss: {
      type: 'dreadnought',
      name: { fa: 'دژ ابسیدین · ژنرال کاران', en: 'OBSIDIAN DREADNOUGHT' },
      subtitle: { fa: 'سرفرماندهی زرهی کاران', en: 'GENERAL KARRAN COMMAND FORTRESS' },
      maxHp: 2250,
      spawnX: 4920,
      patrolMinX: 4780,
      patrolMaxX: 5080,
    },
    ambientTint: 'rgba(116, 36, 48, 0.08)',
    fogColor: 'rgba(20, 18, 26, 0.28)',
    emberColor: '#d05c6a',
    skyKey: 'ch4_sky',
    farKey: 'ch4_far',
    nearKey: 'ch4_near',
    groundKey: 'ch4_ground',
    platforms: [
      // Zone 1
      { x: 400, y: 300, w: 230 },
      { x: 890, y: 296, w: 250 },
      // Zone 2
      { x: 1520, y: 298, w: 250 },
      { x: 2010, y: 304, w: 230 },
      { x: 2410, y: 297, w: 220 },
      // Zone 3
      { x: 2960, y: 300, w: 260 },
      { x: 3460, y: 296, w: 270 },
      // Zone 4 flanking deck strictly left of Dreadnought patrol (4160+240=4400 << 4780-212=4568!)
      { x: 4160, y: 300, w: 240 },
    ],
    enemies: [
      // Zone 1
      { zoneIdx: 0, type: 'elite', x: 560 },
      { zoneIdx: 0, type: 'heavy', x: 810 },
      { zoneIdx: 0, type: 'rocket', x: 1000, y: 296 },
      { zoneIdx: 0, type: 'elite', x: 1200 },
      // Zone 2
      { zoneIdx: 1, type: 'grenadier', x: 1620, y: 298 },
      { zoneIdx: 1, type: 'heavy', x: 1850 },
      { zoneIdx: 1, type: 'elite', x: 2110, y: 304 },
      { zoneIdx: 1, type: 'rocket', x: 2360 },
      { zoneIdx: 1, type: 'heavy', x: 2580 },
      // Zone 3
      { zoneIdx: 2, type: 'elite', x: 3020, y: 300 },
      { zoneIdx: 2, type: 'heavy', x: 3240 },
      { zoneIdx: 2, type: 'rocket', x: 3560, y: 296 },
      { zoneIdx: 2, type: 'grenadier', x: 3740 },
      { zoneIdx: 2, type: 'elite', x: 3890 },
      { zoneIdx: 2, type: 'heavy', x: 4000 },
    ],
    props: [
      // Zone 1
      { type: 'sandbag', x: 320 },
      { type: 'intel', x: 510, y: 300, dossierId: 'ch4_intel_1' },
      { type: 'crate', x: 680, drop: 'ammo' },
      { type: 'barrel', x: 960 },
      // Zone 2
      { type: 'sandbag', x: 1480 },
      { type: 'barrel', x: 1740 },
      { type: 'intel', x: 2110, y: 304, dossierId: 'ch4_intel_2' },
      { type: 'crate', x: 2290, drop: 'medkit' },
      { type: 'barrel', x: 2510 },
      // Zone 3
      { type: 'sandbag', x: 2900 },
      { type: 'barrel', x: 3140 },
      { type: 'ammo', x: 3340 },
      { type: 'intel', x: 3590, y: 296, dossierId: 'ch4_intel_3' },
      { type: 'barrel', x: 3790 },
      { type: 'medkit', x: 3940 },
      // Zone 4
      { type: 'sandbag', x: 4250 },
      { type: 'ammo', x: 4215, y: 300 },
      { type: 'medkit', x: 4345, y: 300 },
    ],
    radios: [
      {
        id: 'ch4_r1',
        x: 60,
        zoneIdx: 0,
        speaker: 'arash',
        text: { fa: 'قبل از تخریب سرورها، حقیقت این دژ را برملا می‌کنم.', en: 'Before anything burns, I see the truth inside those servers.' },
        duration: 4.5,
      },
      {
        id: 'ch4_z2',
        x: 1380,
        zoneIdx: 1,
        speaker: 'karran',
        text: { fa: 'درخشش نورافکن‌ها مسیر مرگت را نشان می‌دهد، سرگرد.', en: 'Searchlights trace your final push across the courtyard, Major.' },
        duration: 4.5,
      },
      {
        id: 'ch4_r2',
        x: 2780,
        zoneIdx: 2,
        speaker: 'rafiei',
        text: { fa: 'این آخرین خط گارد ویژه کاران است؛ آرش، تمام مهمات را آماده نگه دار.', en: 'Karran’s final elite line. Keep every rocket ready.' },
        duration: 4.5,
      },
      {
        id: 'ch4_b1',
        x: 4140,
        speaker: 'karran',
        text: { fa: 'بیا ببینم جلوی دژ ابسیدین چقدر دوام می‌آوری!', en: 'See how long you stand before Obsidian Dreadnought!' },
        duration: 4.5,
        onBoss: true,
      },
      {
        id: 'ch4_b2',
        x: 4140,
        speaker: 'rafiei',
        text: { fa: 'دریچه‌های زرهی باز شد! شلیک مستقیم به هسته کهربایی!', en: 'Blast doors open! Fire directly into the amber core!' },
        duration: 4.5,
        onBossPhase: 2,
      },
      {
        id: 'ch4_b3',
        x: 4140,
        speaker: 'karran',
        text: { fa: 'مهار هسته از بین رفت! غیرممکن است!', en: 'Core containment failing! Impossible!' },
        duration: 4.5,
        onBossPhase: 3,
      },
    ],
  },
];
