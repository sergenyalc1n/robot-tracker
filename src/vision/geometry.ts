import type { Point, Calibration } from '../domain/types';
export const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a-b),Math.cos(a-b));
// Four-point projective mapping; image coordinates are normalized to [0,1].
export function homography(c: Calibration): number[] {
  validateCorners(c.corners);
  if(![c.widthM,c.heightM].every(n=>Number.isFinite(n)&&n>0))throw new Error('Kalibrasyon ölçüleri pozitif olmalı.');
  const dst = [{x:0,y:0},{x:c.widthM,y:0},{x:c.widthM,y:c.heightM},{x:0,y:c.heightM}];
  const a: number[][] = [];
  c.corners.forEach(({x,y}, i) => { const {x:u,y:v}=dst[i]; a.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]); });
  for(let j=0;j<8;j++) { let pivot=j; for(let i=j+1;i<8;i++) if(Math.abs(a[i][j])>Math.abs(a[pivot][j])) pivot=i;
    [a[j],a[pivot]]=[a[pivot],a[j]]; const n=a[j][j]; if(Math.abs(n)<1e-10) throw new Error('Kalibrasyon noktaları dejenere; dört ayrı köşe seçin.');
    for(let k=j;k<9;k++) a[j][k]/=n;
    for(let i=0;i<8;i++) if(i!==j) { const f=a[i][j]; for(let k=j;k<9;k++) a[i][k]-=f*a[j][k]; }
  }
  return [...a.map(row=>row[8]),1];
}
export function project(p: Point, h: number[]): Point { const z=h[6]*p.x+h[7]*p.y+h[8]; const result={x:(h[0]*p.x+h[1]*p.y+h[2])/z,y:(h[3]*p.x+h[4]*p.y+h[5])/z};if(!Number.isFinite(z)||Math.abs(z)<1e-8||!Number.isFinite(result.x)||!Number.isFinite(result.y))throw new Error('Kalibrasyon izdüşümü geçersiz.');return result; }
export function validateCorners(points: Point[]) {
  if(points.length!==4) throw new Error('Dört köşe gerekli.');
  if(points.some(p=>!p||![p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw new Error('Köşeler görüntü içinde olmalı.');
  const signs=points.map((p,i)=>{const b=points[(i+1)%4],c=points[(i+2)%4];return (b.x-p.x)*(c.y-b.y)-(b.y-p.y)*(c.x-b.x);});
  if(!signs.every(n=>n> .001) && !signs.every(n=>n< -.001)) throw new Error('Köşeleri alanın çevresinde sırayla seçin; kesişen/dar alan kabul edilmez.');
}
