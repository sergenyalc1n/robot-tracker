import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/domain/command';

test('cmd kısa adı ve yönetim planındaki kimliği aynı komuta çözülür',()=>{
  const table=[['STOP',0,'stop'],['FWD',1,'forward'],['BWD',2,'backward'],['RIGHT',3,'right'],['LEFT',4,'left']] as const;
  for(const [name,id,expected] of table){assert.equal(parseCommand(name),expected);assert.equal(parseCommand(id),expected);assert.equal(parseCommand(String(id)),expected);}
  assert.equal(parseCommand(' fwd '),'forward');
});
test('tanınmayan cmd hiçbir komuta eşlenmez',()=>{
  for(const v of ['-','',undefined,null,5,true,{},'constructor','__proto__'])assert.equal(parseCommand(v),null);
});
