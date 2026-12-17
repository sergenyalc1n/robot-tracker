import type { Calibration, Observation, Point } from '../domain/types';
import { homography, project, distance, angleDelta } from './geometry';
type Marker = 'front'|'rear'|'box';
export function classify(r: number,g: number,b: number): Marker | null {
  if(g>100&&b>100&&r<Math.min(g,b)*.6) return 'front';
  if(r>120&&g>100&&b<Math.min(r,g)*.55) return 'rear';
  if(r>110&&b>100&&g<Math.min(r,b)*.6) return 'box';
  return null;
}
// Largest connected component, not the centroid of all similarly colored objects.
export function markers(data: Uint8ClampedArray, width: number, height: number): Partial<Record<Marker,Point>> {
  const labels=new Uint8Array(width*height), seen=new Uint8Array(width*height), queue=new Int32Array(width*height);
  const names: Marker[]=['front','rear','box'];
  for(let i=0;i<labels.length;i++){const m=classify(data[i*4],data[i*4+1],data[i*4+2]); labels[i]=m ? names.indexOf(m)+1:0;}
  const best=[0,0,0,0], result: Partial<Record<Marker,Point>>={};
  for(let start=0;start<labels.length;start++) {
    if(!labels[start]||seen[start])continue;
    const label=labels[start]; let head=0,tail=1,sx=0,sy=0;queue[0]=start;seen[start]=1;
    while(head<tail){const i=queue[head++],x=i%width,y=Math.floor(i/width);sx+=x;sy+=y;
      for(const n of [x>0?i-1:-1,x<width-1?i+1:-1,y>0?i-width:-1,y<height-1?i+width:-1]) if(n>=0&&!seen[n]&&labels[n]===label){seen[n]=1;queue[tail++]=n;}
    }
    if(tail>=8&&tail<width*height*.12&&tail>best[label]) {best[label]=tail;result[names[label-1]]={x:sx/tail/width,y:sy/tail/height};}
  }
  return result;
}
export class ColorTracker {
  private previous: Observation | null=null; private h: number[];
  constructor(private calibration: Calibration, private boxRadius: number){this.h=homography(calibration);}
  update(data: Uint8ClampedArray,width:number,height:number,at:number): Observation | null {
    const m=markers(data,width,height); if(!m.front||!m.rear){this.previous=null;return null;}
    const f=project(m.front,this.h),r=project(m.rear,this.h),p={x:(f.x+r.x)/2,y:(f.y+r.y)/2};
    if(distance(f,r)<.02||distance(f,r)>.8||p.x<0||p.y<0||p.x>this.calibration.widthM||p.y>this.calibration.heightM){this.previous=null;return null;}
    const heading=Math.atan2(f.y-r.y,f.x-r.x), old=this.previous,dt=old?(at-old.at)/1000:0;
    const position=old&&dt<.5?{x:old.position.x*.45+p.x*.55,y:old.position.y*.45+p.y*.55}:p;
    const o: Observation={at,position,heading,boxPresent:!!m.box&&distance(project(m.box,this.h),p)<=this.boxRadius,speed:old&&dt>0?distance(position,old.position)/dt:0,turnRate:old&&dt>0?angleDelta(heading,old.heading)/dt:0};
    this.previous=o;return o;
  }
}
