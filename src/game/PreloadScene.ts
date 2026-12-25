import Phaser from 'phaser';
import { ATLAS_META, CHAPTER_ROADS } from '../data/atlasManifest';

export class PreloadScene extends Phaser.Scene {
  private abortController: AbortController | null = null;
  private statusText!: Phaser.GameObjects.Text;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private failedCount = 0;

  constructor() {
    super('PreloadScene');
  }

  public preload(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#121417');

    const title = this.add
      .text(width * 0.5, height * 0.41, 'سرباز خاکستر · ASH SOLDIER', {
        fontFamily: 'Vazirmatn, Chakra Petch, sans-serif',
        fontSize: '24px',
        color: '#e6dfd1',
      })
      .setOrigin(0.5);
    title.setAlpha(0.95);

    const barW = Math.min(360, width * 0.65);
    this.add
      .rectangle(width * 0.5, height * 0.52, barW + 4, 12, 0x1c1f24)
      .setStrokeStyle(1, 0x6e6a60);
    this.progressFill = this.add
      .rectangle(width * 0.5 - barW * 0.5, height * 0.52, 2, 8, 0xd9822b)
      .setOrigin(0, 0.5);

    this.statusText = this.add
      .text(width * 0.5, height * 0.59, 'در حال بارگذاری گرافیک تاکتیکی...', {
        fontFamily: 'Vazirmatn, sans-serif',
        fontSize: '13px',
        color: '#b2aa9a',
      })
      .setOrigin(0.5);

    // Abortable XHR signal (Phaser 4.3 feature!)
    this.abortController = new AbortController();
    this.load.xhr.signal = this.abortController.signal;
    this.load.maxRetries = 2;

    this.load.on(Phaser.Loader.Events.PROGRESS, (v: number) => {
      this.progressFill.width = Math.max(4, barW * v);
      this.game.registry.set('loadProgress', v);
    });

    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.failedCount++;
      console.warn('Asset load error:', file.key, file.src);
    });

    // 1. Extruded JSON-Hash game atlas + paired OpenGL matte normal map!
    this.load.atlas(
      ATLAS_META.key,
      [ATLAS_META.diffuseUrl, ATLAS_META.normalUrl],
      ATLAS_META.jsonUrl,
    );

    // 2. Matte gunmetal NineSlice panel texture for WorldHudScene + standalone seamless mist tile
    this.load.image('ui_panel_9slice', ATLAS_META.nineSliceUrl);
    this.load.image('fx_mist_tile', './assets/env/fx_mist_tile.webp');

    // 3. All 4 chapters: sky, far, near, centered 2.5D road (+ normal map!), and foreground stanchions
    for (const ch of ['ch1', 'ch2', 'ch3', 'ch4'] as const) {
      const roadInfo = CHAPTER_ROADS[ch];
      this.load.image(`${ch}_sky`, `./assets/env/${ch}_sky.webp`);
      this.load.image(`${ch}_far`, `./assets/env/${ch}_far.webp`);
      this.load.image(`${ch}_near`, `./assets/env/${ch}_near.webp`);
      this.load.image(`${ch}_road`, [roadInfo.road, roadInfo.roadNormal]);
      this.load.image(`${ch}_fg`, roadInfo.fg);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.abortController) {
        this.abortController.abort();
        this.abortController = null;
      }
    });
  }

  public create(): void {
    if (this.failedCount > 0) {
      this.statusText.setText('خطا در بارگذاری بخشی از دارایی‌ها — تلاش مجدد');
      this.statusText.setInteractive({ useHandCursor: true }).once(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        this.failedCount = 0;
        this.scene.restart();
      });
      this.game.events.emit('ash:load-warning', this.failedCount);
    }

    // Boot GameScene immediately (lobby stands live on OP-01 road!) + parallel un-filtered WorldHudScene
    this.game.registry.set('assetsReady', true);
    this.game.events.emit('ash:assets-ready');

    this.scene.start('GameScene', {
      chapterId: this.game.registry.get('pendingChapterId') ?? 1,
      startMode: this.game.registry.get('pendingStartMode') ?? 'title',
    });
    this.scene.launch('WorldHudScene');
  }
}
