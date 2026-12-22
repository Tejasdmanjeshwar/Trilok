import {it,expect} from "vitest";
import type {SweepSample} from "../packages/combat/src/index";
import {resolveBladeSweep} from "../apps/web/src/combat/BladeSweep";

it("requires the right blow's contact even when two attacks overlap",()=>{
  const sample=(offset:number):SweepSample=>({tick:600,base:[0,1,offset],tip:[1,1,offset],
    body:[{regionId:"head",center:[.5,1,0],radius:.1}]});
  const hero={key:"hero|slash|0|0",samples:[sample(0)]};
  const enemy={key:"enemy|rakshasa_rapid_slash|0|0",samples:[sample(.705)]};
  expect(resolveBladeSweep(enemy,enemy.key,600,650)).toBe("wait");
  expect(resolveBladeSweep(hero,hero.key,600,650)).toMatchObject({contact:true,regionId:"head"});
  expect(resolveBladeSweep(enemy,enemy.key,650,650)).toMatchObject({contact:false,gapMeters:.605});
  expect(resolveBladeSweep(hero,enemy.key,650,650)).toMatchObject({contact:false});
  expect(resolveBladeSweep(hero,"hero|slash|0|1",650,650)).toMatchObject({contact:false});
  expect(resolveBladeSweep({...enemy,samples:[]},enemy.key,650,650)).toMatchObject({contact:false});
  enemy.samples.push({...sample(0),tick:633});
  expect(resolveBladeSweep(enemy,enemy.key,633,650)).toMatchObject({contact:true});
});
