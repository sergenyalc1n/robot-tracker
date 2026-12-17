import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, loadSettings, validateSettings } from '../src/config';
import type { Settings } from '../src/domain/types';

const settings=():Settings=>({...structuredClone(defaults),calibration:{corners:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],widthM:2,heightM:1,target:{x:1,y:.5},dock:{x:1.5,y:.5}}});

test('Varsayılanlar ve geçerli kalibrasyon kabul edilir',()=>{
  assert.doesNotThrow(()=>validateSettings(structuredClone(defaults)));
  assert.doesNotThrow(()=>validateSettings(settings()));
});

test('Bekleme ve hareket mesafesi şartları ayarlardan gevşetilemez',()=>{
  for(const [key,value] of [['dwellSeconds',1],['minDistanceM',.1],['maxDistanceM',5]] as const){
    const s=settings();s.rules[key]=value;
    assert.throws(()=>validateSettings(s),/Görev sınırları/);
  }
});

test('Kesişen, tekrarlanan köşeler ve alan dışı hedefler reddedilir',()=>{
  const crossed=settings();
  [crossed.calibration!.corners[1],crossed.calibration!.corners[2]]=[crossed.calibration!.corners[2],crossed.calibration!.corners[1]];
  assert.throws(()=>validateSettings(crossed));
  const repeated=settings();repeated.calibration!.corners[1]={x:0,y:0};
  assert.throws(()=>validateSettings(repeated));
  for(const field of ['target','dock'] as const){
    const s=settings();s.calibration![field]={x:3,y:.5};
    assert.throws(()=>validateSettings(s),/alan içinde/);
  }
});

test('Bozuk kayıtlı kalibrasyon uygulamayı düşürmeden varsayılana döner',()=>{
  const s=settings();s.calibration!.corners.fill({x:0,y:0});
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>JSON.stringify(s)}});
  try{assert.deepEqual(loadSettings(),defaults);}
  finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else Reflect.deleteProperty(globalThis,'localStorage');}
});
