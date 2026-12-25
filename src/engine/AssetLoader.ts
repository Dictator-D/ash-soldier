import { ASSET_MANIFEST, type AssetKey, type AssetEntry } from '../data/assetManifest';

export class AssetStore {
  private images = new Map<AssetKey, HTMLImageElement>();
  public ready = false;
  public progress = 0;

  public async loadAll(onProgress?: (p: number) => void): Promise<void> {
    const keys = Object.keys(ASSET_MANIFEST) as AssetKey[];
    let loaded = 0;
    const total = keys.length;

    await Promise.all(
      keys.map(
        (key) =>
          new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => {
              this.images.set(key, img);
              loaded++;
              this.progress = loaded / total;
              onProgress?.(this.progress);
              resolve();
            };
            img.onerror = () => {
              reject(new Error(`Failed to load asset: ${ASSET_MANIFEST[key].url}`));
            };
            img.src = ASSET_MANIFEST[key].url;
          }),
      ),
    );
    this.ready = true;
    this.progress = 1;
  }

  public get(key: AssetKey): HTMLImageElement {
    const img = this.images.get(key);
    if (!img) {
      throw new Error(`Asset not loaded: ${key}`);
    }
    return img;
  }

  public meta(key: AssetKey): AssetEntry {
    return ASSET_MANIFEST[key];
  }
}
