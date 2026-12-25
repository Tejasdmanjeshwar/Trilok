export type SoundCue = "boss_awaken" | "boss_enrage" | "ui" | "draw" | "release" | "slash" | "step" | "hit" | "parry" | "intercept" | "clash" | "dodge" | "miss" | "victory" |
  "melee_ready" | "heavy_charge" | "slash_fast" | "slash_heavy" |
  "impact_light" | "impact_body" | "impact_heavy" | "guard_clash";

import type { ImpactLayer } from "../combat/ImpactFeel";
export type { ImpactLayer };

import {FOLEY} from "./Foley";
import type {ContactSound} from "../effects/CombatEffects";

type Clip=keyof typeof FOLEY;
const movement:Partial<Record<SoundCue,Clip>>={
  draw:"swish",release:"bow",slash:"swish",slash_fast:"swish",slash_heavy:"heavy",
  dodge:"swish",miss:"swish",intercept:"swish",parry:"swish",heavy_charge:"heavy",melee_ready:"swish",
};
export class CombatAudio {
  private ctx?:AudioContext;
  private bank?:AudioBuffer;
  private loading=false;
  private enabled=false;
  private step=0;
  private movementBus?:GainNode;
  chop(){
    const ctx=this.ctx;
    if(!ctx||!this.enabled)return;
    const gain=this.movementBus?.gain,t=ctx.currentTime;
    gain?.cancelScheduledValues(t);
    gain?.setTargetAtTime(.3,t,.008);
    gain?.setTargetAtTime(1,t+.07,.055);
    this.voice("thud",.26,.76);
  }
  private last=new Map<Clip,number>();
  private voices=new Set<AudioBufferSourceNode>();
  private scrape?:{source:AudioBufferSourceNode;gain:GainNode};
  toggle(){
    this.enabled=!this.enabled;
    if(!this.enabled){this.stop();return false;}
    try{
      const ctx=this.ctx??=new AudioContext();
      void ctx.resume().catch(()=>this.stop());
      if(!this.bank&&!this.loading){
        this.loading=true;
        void fetch(new URL("./foley.wav",import.meta.url)).then(r=>r.arrayBuffer())
          .then(bytes=>ctx.decodeAudioData(bytes)).then(buffer=>{
            if(this.ctx===ctx){this.bank=buffer;this.play("ui");}
          }).catch(()=>{this.enabled=false;}).finally(()=>{this.loading=false;});
      }else this.play("ui");
    }catch{this.enabled=false;}
    return this.enabled;
  }
  private voice(id:Clip,volume:number,rate:number,loop=false){
    const ctx=this.ctx;
    if(!this.enabled||!ctx||!this.bank||ctx.state!=="running"||document.hidden)return;
    if(!loop){
      if(ctx.currentTime-(this.last.get(id)??-1)<.022)return;
      this.last.set(id,ctx.currentTime);
    }
    if(this.voices.size>=14){
      const first=this.voices.values().next().value;
      if(first){first.stop();this.voices.delete(first);}
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=this.bank;
    source.playbackRate.value=rate;
    gain.gain.value=volume;
    if(id==="swish"||id==="heavy"||id.startsWith("step")){
      if(!this.movementBus){
        this.movementBus=ctx.createGain();this.movementBus.connect(ctx.destination);
      }
      source.connect(gain).connect(this.movementBus);
    }else source.connect(gain).connect(ctx.destination);
    source.onended=()=>{source.disconnect();gain.disconnect();this.voices.delete(source);};
    const [start,length]=FOLEY[id];
    if(loop){
      source.loop=true;source.loopStart=start/24000;source.loopEnd=(start+length)/24000;
      source.start(0,source.loopStart);
    }else{
      this.voices.add(source);
      source.start(0,start/24000,length/24000);
    }
    return {source,gain};
  }
  contact(id:ContactSound,power:number){
    const k=Math.max(0,Math.min(1,power));
    if(k>.84&&(id==="armour"||id==="cut"||id==="smash"))this.voice("thud",.18,.8);
    this.voice(id,.25+.42*k,1.09-.16*k+Math.random()*.055);
  }
  /** A weapon through the air: louder with speed, lower with weight. */
  swing(mps:number,massKg:number){
    const pace=Math.min(1,mps/25),weight=Math.min(1,massKg/6);
    this.voice(massKg>=2.5?"heavy":"swish",.11+.15*pace,1.2-.32*weight+.16*pace+Math.random()*.05);
  }
  play(name:SoundCue){
    if(!this.enabled)return;
    const clip=name==="step"?(`step${this.step++%3}` as Clip):movement[name];
    if(clip){
      this.voice(clip,name==="step"?.115:name==="release"?.42:.19,name==="slash_fast"?1.28:.96+Math.random()*.08);
      return;
    }
    // Keep the existing interface and stage notification tones.
    const ctx=this.ctx;
    if(!ctx||!this.bank||document.hidden)return;
    const hz=({ui:540,victory:760,boss_awaken:160,boss_enrage:92} as Partial<Record<SoundCue,number>>)[name];
    if(!hz)return;
    const tone=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime,end=t+(name==="ui"?.08:.38);
    tone.frequency.setValueAtTime(hz,t).exponentialRampToValueAtTime(hz*.52,end);
    gain.gain.setValueAtTime(.025,t).exponentialRampToValueAtTime(.0001,end);
    tone.connect(gain).connect(ctx.destination);tone.start();tone.stop(end);
  }
  bind(pressure:number|null,slipMps=0){
    const ctx=this.ctx;
    if(!ctx)return;
    if(pressure===null||!this.enabled||document.hidden){
      if(this.scrape){
        this.scrape.gain.gain.setTargetAtTime(0,ctx.currentTime,.012);
        this.scrape.source.stop(ctx.currentTime+.06);this.scrape=undefined;
      }
      return;
    }
    this.scrape??=this.voice("bind",0,1,true);
    if(!this.scrape)return;
    const force=Math.min(1,Math.abs(pressure)),slip=Math.min(1,slipMps/1.6);
    this.scrape.gain.gain.setTargetAtTime(.045+.16*force+.11*slip,ctx.currentTime,.045);
    this.scrape.source.playbackRate.setTargetAtTime(.78+.22*force+.28*slip,ctx.currentTime,.055);
  }
  stop(){
    this.bind(null);
    for(const source of this.voices)source.stop();
    this.voices.clear();this.last.clear();
  }
  dispose(){this.enabled=false;this.stop();void this.ctx?.close();this.ctx=undefined;}
}
