import {FALLS,GET_UPS,fallClips} from "../combat/Knockdown";
import {LAB_CLIPS,LAB_INJURED_CLIPS} from "./SkinnedWarriorMotions";
import {PICK_UP} from "./WeaponCarry";

/** Clips that differ only in the way they go: seen from the other hand, each
 * is the other one mirrored, so an id keeps the way it goes. */
const PAIRS:readonly (readonly [string,string])[]=[["axe-walk-left","axe-walk-right"],["greatsword-strafe-1","greatsword-strafe-2"],
  ["greatsword-strafe-3","greatsword-strafe-4"],["locomotion-left-strafe","locomotion-right-strafe"],
  ["locomotion-left-strafe-walking","locomotion-right-strafe-walking"],["sword-shield-strafe-1","sword-shield-strafe-2"],
  ["sword-shield-strafe-3","sword-shield-strafe-4"],["longbow-dodge-left","longbow-dodge-right"],["dodge-left","dodge-right"],
  ["longbow-aim-walk-left","longbow-aim-walk-right"],["axe-react-large-from-left","axe-react-large-from-right"]];
const TWINS:ReadonlyMap<string,string>=new Map(PAIRS.flatMap(([a,b])=>[[a,b],[b,a]] as const));
/** What the body does whichever hand holds the weapon: which leg is lame,
 * which way it is thrown, which hand goes to the ground. */
const AS_THEY_ARE:ReadonlySet<string>=new Set([...LAB_INJURED_CLIPS,...Object.values(FALLS).flat().flatMap(fallClips),
  ...Object.values(GET_UPS).flat().map(u=>u.clip),PICK_UP.clip,PICK_UP.clip+"-mirror"]);
/** The clip an id is made from when the weapon is in the other hand, and
 * whether it is then mirrored. */
export function otherHanded(id:string):{readonly from:string;readonly mirror:boolean}{
  if(AS_THEY_ARE.has(id))return {from:id,mirror:false};
  const twin=TWINS.get(id);
  if(twin)return {from:twin,mirror:true};
  const base=LAB_CLIPS[id]?.mirrorOf;
  return base?{from:base,mirror:false}:{from:id,mirror:true};
}

/** A fighter's loaded clips by id, as they are for the hand its weapon is in
 * (owner, 25 Dec). Every clip was made for a right hand; the left hand's are
 * mirrored on this body the first time they are asked for, and kept. */
export class HandedClips<Clip>{
  private readonly made=new Map<string,Clip>();
  private readonly other=new Map<string,Clip>();
  otherHand=false;
  constructor(private readonly mirror:(id:string,clip:Clip)=>Clip){}
  get(id:string):Clip|undefined{
    if(!this.otherHand)return this.made.get(id);
    const known=this.other.get(id);
    if(known)return known;
    const o=otherHanded(id),clip=this.made.get(o.from);
    if(!clip||!o.mirror)return clip;
    const mirrored=this.mirror(id,clip);
    this.other.set(id,mirrored);
    return mirrored;
  }
  has(id:string):boolean{return this.made.has(this.otherHand?otherHanded(id).from:id);}
  /** Whether the clip itself is here, whichever hand is on the weapon. */
  loaded(id:string):boolean{return this.made.has(id);}
  set(id:string,clip:Clip):void{this.made.set(id,clip);this.other.delete(id);}
  ids():Iterable<string>{return this.made.keys();}
  clear():void{this.made.clear();this.other.clear();}
  /** Mirrors a few of them ahead of the switch; false once all are made. */
  prepare(ids:Iterable<string>,most=1):boolean{
    const was=this.otherHand;
    this.otherHand=true;
    try{
      for(const id of ids){
        const o=otherHanded(id);
        if(!o.mirror||this.other.has(id)||!this.made.has(o.from))continue;
        if(most--<=0)return true;
        this.get(id);
      }
    }finally{this.otherHand=was;}
    return false;
  }
}
