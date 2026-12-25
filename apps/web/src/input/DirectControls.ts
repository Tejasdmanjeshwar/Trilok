import {landscapeControls} from "./Landscape";
import {aimDrag,modeSelector,STICK_SPRINT,stickReach,thumbReach} from "./Hybrid";
import {DirectIntent, defaults, type Action} from "./DirectIntent";
import "./direct.css";

type Hooks={hybrid:boolean;bow:()=>boolean;now:()=>number; reset:()=>void; interrupt:()=>void; active:()=>boolean; target:(x:number,y:number)=>boolean};
export class DirectControls extends DirectIntent {
  paused=false;
  aimX=0;
  aimY=0;
  precisionSlow=false;
  slowUsed=false;
  orbit=0;
  movementYaw:number|null=null;
  private readonly cancelHint=document.createElement("span");
  private cancelShot=false;
  private aimPointer:number|null=null;
  private mouseDraw=false;
  private dragX=0;
  private dragY=0;
  private mirrored=false;
  get sprintLocked(){return this.latched}
  /** The body can no longer sprint: a locked sprint lets go. */
  releaseSprint(){this.latched=false}
  private resetAim(){
    this.aimX=this.aimY=this.dragX=this.dragY=0;
    this.cancelShot=false;
    this.cancelHint.hidden=true;
  }
  private dragAim(dx:number,dy:number,touch:boolean){
    const reach=thumbReach(innerWidth,innerHeight);
    const origin=this.aimPointer===null?undefined:this.pointers.get(this.aimPointer);
    // The strike thumb starts near two screen edges. Give a short outward
    // sweep enough room to reach a limb without making fine adjustments jump.
    const xRoom=origin?(dx>0?innerWidth-origin.x:origin.x):Infinity;
    const yRoom=origin?(dy>0?innerHeight-origin.y:origin.y):Infinity;
    const a=aimDrag(dx,dy,reach,this.mirrored,xRoom,yRoom);
    this.aimX=a.x;this.aimY=a.y;
    this.cancelShot=touch&&a.cancel;
    this.cancelHint.classList.toggle("cancelled",this.cancelShot);
    this.cancelHint.textContent=this.cancelShot?"Release to cancel":this.mirrored?"Cancel →":"← Cancel";
    this.cancelHint.hidden=!touch;
  }
  mode:"free"|"assist"|"lock"="assist";
  yaw=0;
  pitch=.16;
  private dx=0;
  private dy=0;
  private stick:number|null=null;
  private look:number|null=null;
  private pointers=new Map<number,{x:number;y:number;time:number}>();
  private bindings={...defaults};
  private abort=new AbortController();
  private panel=document.createElement("section");
  private menu=document.createElement("dialog");
  private ring=document.createElement("nav");
  private status=document.createElement("output");
  private weapons=document.createElement("div");
  private weaponsShown="";
  private joystick=document.createElement("i");
  private wheelStart=0;
  private remap:Action|null=null;
  private sprintLock=false;
  private latched=false;

  constructor(private canvas:HTMLCanvasElement, private hooks:Hooks){
    super();
    const {signal}=this.abort;
    document.body.classList.add("manual");
    this.panel.id="direct";
    this.panel.classList.toggle("hybrid",hooks.hybrid);
    this.status.setAttribute("aria-live","off");
    this.panel.innerHTML=`<button class="pause" aria-label="Pause and controls">Ⅱ</button>
      <div class="pad"></div>`;
    this.menu.innerHTML=`<h2>Duel paused</h2><button>Resume</button> <button>Restart</button>
      <p class="key-help">Move with WASD · Look with mouse or arrows · Q locks · V changes camera · Shift sprints · Space jumps</p>
      <p class="key-help">Click to strike, hold for heavy or draw, release to commit. Right button guards or aims. Middle button dodges. C cancels. Tab opens equipment.</p>
      <p class="key-help">F kick · R thrust · E feint · Sword only. With bow, use R for a quick shot or E to recover energy.</p>
      <p class="key-help">H heavy · J strike · K guard · Alt dodge · X switches weapon · T picks yours up. The wheel shows your equipped weapons and actions.</p>
      <label><input type="checkbox"> Left-handed</label> <label><input type="checkbox"> Sprint lock</label>
      <p>Touch size <input aria-label="Touch size" type="range" min="42" max="68" value="52">
      Opacity <input aria-label="Opacity" type="range" min="35" max="100" value="85"></p>
      <label><input type="checkbox"> Capture mouse on resume</label>
      <details><summary>Change keys</summary></details>`;
    const modes=document.createElement("p");
    modes.append("Controls ",modeSelector(hooks.hybrid?"hybrid":"direct")," · Changing mode restarts the duel");
    this.menu.querySelector("h2")!.after(modes);
    this.cancelHint.className="cancel-shot";
    this.cancelHint.hidden=true;
    this.panel.append(this.cancelHint);
    if(hooks.hybrid){
      const help=document.createElement("p");
      help.textContent="Tap Strike for a quick shot. Hold to track the torso, drag to refine and release to fire. Slide toward Cancel to lower the bow. Drag the arena to adjust framing.";
      modes.after(help);
      const keyboard=document.createElement("details");
      keyboard.innerHTML="<summary>Keyboard and mouse</summary>";
      for(const line of this.menu.querySelectorAll(".key-help"))keyboard.append(line);
      keyboard.querySelector("p")!.textContent="WASD moves · Drag to orbit · Q locks · V resets framing · Shift sprints · Space jumps";
      this.menu.append(keyboard);
      const options=document.createElement("div");
      options.innerHTML='<label><input type="checkbox"> Brief slow motion on precision drag</label><br><label>Button inset <input type="range" min="0" max="50" value="0"></label><label>Height <input type="range" min="0" max="70" value="0"></label>';
      this.menu.append(options);
      const [slow,inset,height]=options.querySelectorAll("input");
      slow!.onchange=()=>this.precisionSlow=slow!.checked;
      inset!.oninput=()=>this.panel.style.setProperty("--inset",inset!.value+"px");
      height!.oninput=()=>this.panel.style.setProperty("--lift",height!.value+"px");
    }
    this.menu.addEventListener("cancel",e=>{e.preventDefault();this.pause(false);refresh()});
    this.panel.querySelector("button")!.onclick=()=>this.pause(true);
    const [resume,restart]=this.menu.querySelectorAll("button");
    landscapeControls(this.panel,this.menu,signal);
    resume!.onclick=()=>{
      this.pause(false);
      if(capture!.checked)canvas.requestPointerLock?.()?.catch(()=>{capture!.checked=false});
    };
    restart!.onclick=()=>{this.pause(false);hooks.reset()};
    const [hand,lock,size,opacity,capture]=this.menu.querySelectorAll("input");
    if(hooks.hybrid&&matchMedia("(min-width:900px) and (min-height:520px)").matches)size!.value="64";
    hand!.onchange=()=>this.panel.classList.toggle("mirror",this.mirrored=hand!.checked);
    lock!.onchange=()=>this.sprintLock=lock!.checked;
    size!.oninput=()=>this.panel.style.setProperty("--size",size!.value+"px");
    opacity!.oninput=()=>this.panel.style.setProperty("--alpha",String(+opacity!.value/100));
    const keys=this.menu.querySelector("details")!;
    const refresh=()=>{
      keys.querySelectorAll("button").forEach(b=>b.remove());
      for(const a of Object.keys(defaults) as Action[]){
        const b=document.createElement("button");
        b.textContent=a+" · "+this.bindings[a];
        b.onclick=()=>{this.remap=a;b.textContent="Press a key"};
        keys.append(b);
      }
    };
    refresh();
    this.panel.append(this.status,this.joystick,this.ring,this.menu);
    document.body.append(this.panel);
    this.ring.hidden=this.joystick.hidden=true;
    const add=(el:Element,action:Action,label:string)=>{
      const button=document.createElement("button");
      button.textContent=label;
      button.dataset.action=action;
      button.addEventListener("click",e=>{
        if(e.detail!==0||this.paused)return;
        const at=hooks.now();
        this.press("accessible",action,at);this.release("accessible",at);
      });
      el.append(button);
    };
    const pad=this.panel.querySelector(".pad")!;
    for(const a of ["wheel","lock","jump","guard","dodge","strike"] as const)add(pad,a,a==="wheel"?"Gear":a);
    if(hooks.hybrid){
      this.panel.append(pad.querySelector('[data-action=wheel]')!);
      pad.querySelector('[data-action=lock]')!.remove();
    }
    for(const a of ["bow","sword","hands","kick","technique","special","cancel"] as const)add(this.ring,a,a==="hands"?"drop / take":a);
    // Owner (25 Dec): both without opening the gear, beside the pause.
    this.weapons.className="quick";
    add(this.weapons,"pickup","Pick up");add(this.weapons,"swap","Switch");
    this.panel.append(this.weapons);
    const time=hooks.now;
    document.addEventListener("pointerdown",e=>{
      if(e.target===canvas&&e.pointerType==="mouse"&&this.wheelOpen)this.wheel(false);
    },{signal});
    window.addEventListener("keydown",e=>{
      if(e.ctrlKey||e.metaKey||e.isComposing)return;
      if(e.repeat){
        if(!this.paused && this.owners.has(e.code))e.preventDefault();
        return;
      }
      if(this.paused && this.remap && e.code!=="Escape"){
        e.preventDefault();
        const swap=this.binding(e.code);
        if(swap)this.bindings[swap]=this.bindings[this.remap];
        this.bindings[this.remap]=e.code;
        this.remap=null;refresh();return;
      }
      if(this.paused||!hooks.active()||e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))return;
      if(e.code==="Escape"){e.preventDefault();this.pause(true);return}
      const action=this.binding(e.code);
      if(!action)return;
      e.preventDefault();
      if(hooks.hybrid&&(action==="strike"||action==="heavy")&&!this.held("strike"))this.resetAim();
      this.press(e.code,action,time());
    },{signal});
    window.addEventListener("keyup",e=>this.release(e.code,time()),{signal});
    // Mouse button chords share a pointer id. Track buttons independently.
    canvas.addEventListener("mousedown",e=>{
      if(this.paused||!hooks.active())return;
      const action=(["strike","dodge","guard"] as const)[e.button];
      if(!action)return;
      e.preventDefault();
      if(hooks.hybrid&&action==="strike"&&hooks.bow()){
        this.resetAim();this.mouseDraw=true;
      }
      this.press("mouse"+e.button,action,time());
    },{signal});
    window.addEventListener("mouseup",e=>{if(e.button===0)this.mouseDraw=false;this.release("mouse"+e.button,time())},{signal});
    canvas.addEventListener("mousemove",e=>{
      if(this.paused||!hooks.active())return;
      if(this.mouseDraw)this.dragAim(this.dragX+=e.movementX,this.dragY+=e.movementY,false);
      else if(!hooks.hybrid||e.buttons||document.pointerLockElement){
        this.dx+=e.movementX;this.dy+=e.movementY;
      }
    },{signal});
    canvas.addEventListener("contextmenu",e=>e.preventDefault(),{signal});
    canvas.addEventListener("wheel",e=>{
      if(!this.paused&&hooks.active()){e.preventDefault();this.mode="lock"}
    },{signal,passive:false});
    const down=(e:PointerEvent)=>{
      if(this.paused||!hooks.active()||!(e.target instanceof HTMLElement))return;
      const id=e.pointerId,a=e.target.dataset.action as Action|undefined;
      if(a){
        if(hooks.hybrid&&a==="strike"&&hooks.bow()){
          if(this.aimPointer!==null)return;
          this.aimPointer=id;this.resetAim();this.dragAim(0,0,true);
        }
        this.press("p"+id,a,time());
      }
      else if(e.target===canvas&&e.pointerType!=="mouse"){
        if(hooks.target(e.clientX,e.clientY)&&this.look===null&&(!hooks.hybrid||e.clientY<innerHeight*.68))this.look=id;
        else if((e.clientX<innerWidth/2)!==hand!.checked && this.stick===null){
          this.stick=id;
          this.joystick.hidden=false;
          if(hooks.hybrid)this.joystick.style.width=this.joystick.style.height=2*stickReach(innerWidth,innerHeight)+"px";
          this.joystick.style.left=e.clientX+"px";
          this.joystick.style.top=e.clientY+"px";
        }else if(this.look===null)this.look=id;
        else return;
      }else return;
      e.preventDefault();
      this.pointers.set(id,{x:e.clientX,y:e.clientY,time:time()});
      e.target.setPointerCapture(id);
    };
    canvas.addEventListener("pointerdown",down,{signal});
    this.panel.addEventListener("pointerdown",down,{signal});
    window.addEventListener("pointermove",e=>{
      const p=this.pointers.get(e.pointerId);
      if(!p)return;
      const x=e.clientX-p.x,y=e.clientY-p.y;
      if(e.pointerId===this.aimPointer){
        this.dragAim(x,y,true);
      }else if(e.pointerId===this.stick){
        const r=Math.hypot(x,y),reach=hooks.hybrid?stickReach(innerWidth,innerHeight):52;
        const scale=Math.max(reach,r),outer=hooks.hybrid?reach*(this.held("sprint")?STICK_SPRINT.until:STICK_SPRINT.from):65;
        this.x=x/scale;this.y=-y/scale;
        if(r>outer)this.latched=true;
        if(r<16||!this.sprintLock)this.latched=false;
        this.joystick.style.backgroundPosition=(50+this.x*50)+"% "+(50-this.y*50)+"%";
        if(r>outer||this.latched)this.press("stick","sprint",time());
        else this.release("stick",time());
        // Dragged past its end it comes along: a turn back acts at once.
        if(hooks.hybrid&&r>reach){
          p.x=e.clientX-this.x*reach;p.y=e.clientY+this.y*reach;
          this.joystick.style.left=p.x+"px";this.joystick.style.top=p.y+"px";
        }
      }else if(e.pointerId===this.look){
        this.dx+=x*1.6;this.dy+=y*1.6;p.x=e.clientX;p.y=e.clientY;
        if(Math.hypot(x,y)>2)p.time=-Infinity;
      }
    },{signal});
    const finish=(e:PointerEvent)=>{
      const p=this.pointers.get(e.pointerId);
      if(!p)return;
      let cancel=e.type!=="pointerup";
      if(e.pointerId===this.aimPointer){
        if(!cancel)this.dragAim(e.clientX-p.x,e.clientY-p.y,true);
        cancel ||= this.cancelShot;
        this.aimPointer=null;
        this.cancelHint.hidden=true;
      }
      this.pointers.delete(e.pointerId);
      this.release("p"+e.pointerId,time(),cancel);
      if(e.pointerId===this.stick){
        this.stick=null;this.x=this.y=0;this.latched=false;this.joystick.hidden=true;
        this.release("stick",time(),cancel);
      }
      if(e.pointerId===this.look){
        this.look=null;
        if(!cancel&&time()-p.time<250&&hooks.target(e.clientX,e.clientY))this.mode=hooks.hybrid&&this.mode==="lock"?"assist":"lock";
      }
    };
    for(const type of ["pointerup","pointercancel","lostpointercapture"] as const)window.addEventListener(type,finish,{signal});
    window.addEventListener("blur",()=>this.clear(),{signal});
    document.addEventListener("pointerlockchange",()=>{
      if(!document.pointerLockElement&&!this.paused&&capture!.checked)this.pause(true);
    },{signal});
    document.addEventListener("focusin",e=>{
      if(!this.paused&&e.target instanceof HTMLElement&&e.target.matches("input,textarea,select,[contenteditable=true]"))this.clear();
    },{signal});
    window.addEventListener("resize",()=>this.clear(),{signal});
    document.addEventListener("visibilitychange",()=>this.clear(),{signal});
  }
  private binding(code:string){return (Object.keys(defaults) as Action[]).find(a=>this.bindings[a]===code)}
  override clear(){
    super.clear();
    this.resetAim();this.mouseDraw=false;this.aimPointer=null;
    this.movementYaw=null;this.orbit=0;this.slowUsed=false;
    this.stick=this.look=null;this.dx=this.dy=0;
    this.latched=false;this.pointers.clear();
    this.joystick.hidden=this.ring.hidden=true;
    this.hooks.interrupt();
  }
  private pause(on:boolean){
    this.clear();this.remap=null;this.paused=on;
    if(on){document.exitPointerLock?.();this.menu.showModal()}
    else this.menu.close();
  }
  wheelGesture(phase:"down"|"up"|"cancel",time:number){
    if(phase==="down"){this.wheelStart=time;this.wheel(!this.wheelOpen)}
    else if(phase==="cancel"||time-this.wheelStart>250)this.wheel(false);
  }
  wheel(show:boolean){this.ring.hidden=!show}
  get wheelOpen(){return !this.ring.hidden}
  /** The weapon a switch draws (null: none to draw), and whether one of its
   * own lies on the ground. */
  quick(draws:string|null,lying:boolean){
    const key=draws+"/"+lying;
    if(key===this.weaponsShown)return;
    this.weaponsShown=key;
    const [take,swap]=this.weapons.querySelectorAll("button");
    take!.classList.toggle("ready",lying);
    swap!.classList.toggle("ready",draws!==null);
    swap!.textContent=draws?"⇄ "+draws:"Switch";
    swap!.setAttribute("aria-label","Switch to the "+(draws??"other weapon"));
  }
  label(value:string){if(this.status.textContent!==value)this.status.textContent=value}
  rotate(target:number,dt:number,precise:boolean){
    const dx=this.dx*.003+(Number(this.held("panRight"))-Number(this.held("panLeft")))*dt*2;
    const dy=this.dy*.003+(Number(this.held("panDown"))-Number(this.held("panUp")))*dt*2;
    this.dx=this.dy=0;
    if(this.hooks.hybrid){
      if(this.held("strike")||this.held("heavy")){
        this.aimX=Math.max(-3,Math.min(3,this.aimX+dx));
        this.aimY=Math.max(-3,Math.min(3,this.aimY-dy));
        return;
      }
      this.orbit=Math.max(-.75,Math.min(.75,this.orbit-dx));
      if(!dx)this.orbit*=Math.exp(-dt*1.35);
      return;
    }
    const sensitivity=precise?.38:1;
    this.yaw-=dx*sensitivity;
    this.pitch=Math.max(-.35,Math.min(.85,this.pitch+dy*sensitivity));
    if(this.mode!=="free"&&!precise){
      const offset=target-this.yaw;
      const rate=this.mode==="lock"?12:dx===0?1.2:0;
      this.yaw+=Math.atan2(Math.sin(offset),Math.cos(offset))*(1-Math.exp(-dt*rate));
    }
  }
  dispose(){this.abort.abort();this.panel.remove();document.body.classList.remove("manual")}
}
