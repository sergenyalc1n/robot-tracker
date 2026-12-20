// Görüntü işleme mantığı ceydatolunay-wq/cdtp-robot-visual-evaluator (vision.js) ile birebir aynıdır:
// HSV renk filtresi, 10×10 px ızgara gürültü eleme ve 0,35 katsayılı EMA yumuşatma.
// Eşikler ve renk aralıkları değiştirilmeden alınmıştır.
export const GRID_BOYUTU = 10;
export interface Kutu { minX: number; maxX: number; minY: number; maxY: number }
export interface Nokta { x: number; y: number }

export function rgbToHsv(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, v };
}

export type Renk = 'mavi' | 'kirmizi' | 'yesil';
export function renkSinifi(r: number, g: number, b: number): Renk | null {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.25 || s < 0.40) return null;
  if (h >= 205 && h <= 250 && s > 0.45) return 'mavi';
  if ((h <= 10 || h >= 345) && s > 0.55) return 'kirmizi';
  if (h >= 85 && h <= 145 && s > 0.40) return 'yesil';
  return null;
}

export function gridKutuBul(grid: ArrayLike<number>, cols: number, rows: number, minHucrePikseli: number): Kutu | null {
  let minC = cols, maxC = -1, minR = rows, maxR = -1, gecerliHucre = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r * cols + c] >= minHucrePikseli) {
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        gecerliHucre++;
      }
    }
  }
  if (gecerliHucre < 2) return null;
  return { minX: minC * GRID_BOYUTU, maxX: (maxC + 1) * GRID_BOYUTU, minY: minR * GRID_BOYUTU, maxY: (maxR + 1) * GRID_BOYUTU };
}

export function kutuYumusat(eski: Kutu | null, yeni: Kutu | null): Kutu | null {
  if (!yeni) return null;
  if (!eski) return yeni;
  const a = 0.35;
  return {
    minX: eski.minX + a * (yeni.minX - eski.minX),
    maxX: eski.maxX + a * (yeni.maxX - eski.maxX),
    minY: eski.minY + a * (yeni.minY - eski.minY),
    maxY: eski.maxY + a * (yeni.maxY - eski.maxY)
  };
}

export const merkez = (k: Kutu): Nokta => ({ x: Math.round((k.minX + k.maxX) / 2), y: Math.round((k.minY + k.maxY) / 2) });

export interface Tespit { mavi: Kutu | null; kirmizi: Kutu | null; yesil: Kutu | null; robot: Nokta | null; genislikPx: number | null; kutu: Nokta | null; istasyon: Nokta | null }

/** Kare başına üç renk için ızgara sayımı + yumuşatma (vision.js kareIsleme ile aynı). */
export class RenkTakipci {
  private yumusakMavi: Kutu | null = null;
  private yumusakKirmizi: Kutu | null = null;
  private yumusakYesil: Kutu | null = null;
  sifirla() { this.yumusakMavi = this.yumusakKirmizi = this.yumusakYesil = null; }
  isle(data: ArrayLike<number>, width: number, height: number): Tespit {
    const cols = Math.ceil(width / GRID_BOYUTU), rows = Math.ceil(height / GRID_BOYUTU);
    const maviGrid = new Uint16Array(cols * rows), kirmiziGrid = new Uint16Array(cols * rows), yesilGrid = new Uint16Array(cols * rows);
    for (let i = 0; i < width * height * 4; i += 4) {
      const renk = renkSinifi(data[i], data[i + 1], data[i + 2]);
      if (!renk) continue;
      const idx = i / 4, x = idx % width, y = Math.floor(idx / width);
      const cellIdx = Math.floor(y / GRID_BOYUTU) * cols + Math.floor(x / GRID_BOYUTU);
      (renk === 'mavi' ? maviGrid : renk === 'kirmizi' ? kirmiziGrid : yesilGrid)[cellIdx]++;
    }
    this.yumusakMavi = kutuYumusat(this.yumusakMavi, gridKutuBul(maviGrid, cols, rows, 18));
    this.yumusakKirmizi = kutuYumusat(this.yumusakKirmizi, gridKutuBul(kirmiziGrid, cols, rows, 15));
    this.yumusakYesil = kutuYumusat(this.yumusakYesil, gridKutuBul(yesilGrid, cols, rows, 18));
    const m = this.yumusakMavi, k = this.yumusakKirmizi, y = this.yumusakYesil;
    return { mavi: m, kirmizi: k, yesil: y, robot: m && merkez(m), genislikPx: m ? m.maxX - m.minX : null, kutu: k && merkez(k), istasyon: y && merkez(y) };
  }
}
