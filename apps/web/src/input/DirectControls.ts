import {DirectIntent, defaults, type Action} from "./DirectIntent";
import "./direct.css";

type Hooks={now:()=>number; reset:()=>void; interrupt:()=>void; active:()=>boolean; target:(x:number,y:number)=>boolean};
export class DirectControls extends DirectIntent {
  paused=false;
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
    this.status.setAttribute("aria-live","off");
    this.panel.innerHTML=`<button class="pause" aria-label="Pause and controls">Ⅱ</button>
      <div class="pad"></div>`;
    this.menu.innerHTML=`<h2>Duel paused</h2><button>Resume</button> <button>Restart</button>
      <p>Move with WASD · Look with mouse or arrows · Q locks · V changes camera · Shift sprints · Space jumps</p>
      <p>Click to strike, hold for heavy or draw, release to commit. Right button guards or aims. Middle button dodges. C cancels. Tab opens equipment.</p>
      <p>F kick · R thrust · E feint · Sword only. With bow, use R for a quick shot or E to recover energy.</p>
      <p>H heavy · J strike · K guard · Alt dodge. The wheel shows your equipped weapons and actions.</p>
      <label><input type="checkbox"> Left-handed</label> <label><input type="checkbox"> Sprint lock</label>
      <p>Touch size <input aria-label="Touch size" type="range" min="42" max="68" value="52">
      Opacity <input aria-label="Opacity" type="range" min="35" max="100" value="85"></p>
      <label><input type="checkbox"> Capture mouse on resume</label>
      <details><summary>Change keys</summary></details>`;
    this.menu.addEventListener("cancel",e=>{e.preventDefault();this.pause(false);refresh()});
    this.panel.querySelector("button")!.onclick=()=>this.pause(true);
    const [resume,restart]=this.menu.querySelectorAll("button");
    resume!.onclick=()=>{
      this.pause(false);
      if(capture!.checked)canvas.requestPointerLock?.()?.catch(()=>{capture!.checked=false});
    };
    restart!.onclick=()=>{this.pause(false);hooks.reset()};
    const [hand,lock,size,opacity,capture]=this.menu.querySelectorAll("input");
    hand!.onchange=()=>this.panel.classList.toggle("mirror",hand!.checked);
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
    for(const a of ["bow","sword","kick","technique","special","cancel"] as const)add(this.ring,a,a);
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
      this.press(e.code,action,time());
    },{signal});
    window.addEventListener("keyup",e=>this.release(e.code,time()),{signal});
    // Mouse button chords share a pointer id. Track buttons independently.
    canvas.addEventListener("mousedown",e=>{
      if(this.paused||!hooks.active())return;
      const action=(["strike","dodge","guard"] as const)[e.button];
      if(!action)return;
      e.preventDefault();
      this.press("mouse"+e.button,action,time());
    },{signal});
    window.addEventListener("mouseup",e=>this.release("mouse"+e.button,time()),{signal});
    canvas.addEventListener("mousemove",e=>{
      if(!this.paused && hooks.active()){this.dx+=e.movementX;this.dy+=e.movementY}
    },{signal});
    canvas.addEventListener("contextmenu",e=>e.preventDefault(),{signal});
    canvas.addEventListener("wheel",e=>{
      if(!this.paused&&hooks.active()){e.preventDefault();this.mode="lock"}
    },{signal,passive:false});
    const down=(e:PointerEvent)=>{
      if(this.paused||!hooks.active()||!(e.target instanceof HTMLElement))return;
      const id=e.pointerId,a=e.target.dataset.action as Action|undefined;
      if(a)this.press("p"+id,a,time());
      else if(e.target===canvas&&e.pointerType!=="mouse"){
        if(hooks.target(e.clientX,e.clientY)&&this.look===null)this.look=id;
        else if((e.clientX<innerWidth/2)!==hand!.checked && this.stick===null){
          this.stick=id;
          this.joystick.hidden=false;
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
      if(e.pointerId===this.stick){
        const r=Math.hypot(x,y),scale=Math.max(52,r);
        this.x=x/scale;this.y=-y/scale;
        if(r>65)this.latched=true;
        if(r<16||!this.sprintLock)this.latched=false;
        this.joystick.style.backgroundPosition=(50+this.x*50)+"% "+(50-this.y*50)+"%";
        if(r>65||this.latched)this.press("stick","sprint",time());
        else this.release("stick",time());
      }else if(e.pointerId===this.look){
        this.dx+=x*1.6;this.dy+=y*1.6;p.x=e.clientX;p.y=e.clientY;
        if(Math.hypot(x,y)>2)p.time=-Infinity;
      }
    },{signal});
    const finish=(e:PointerEvent)=>{
      const p=this.pointers.get(e.pointerId);
      if(!p)return;
      const cancel=e.type!=="pointerup";
      this.pointers.delete(e.pointerId);
      this.release("p"+e.pointerId,time(),cancel);
      if(e.pointerId===this.stick){
        this.stick=null;this.x=this.y=0;this.latched=false;this.joystick.hidden=true;
        this.release("stick",time(),cancel);
      }
      if(e.pointerId===this.look){
        this.look=null;
        if(!cancel&&time()-p.time<250&&hooks.target(e.clientX,e.clientY))this.mode="lock";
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
  label(value:string){if(this.status.textContent!==value)this.status.textContent=value}
  rotate(target:number,dt:number,precise:boolean){
    const dx=this.dx*.003+(Number(this.held("panRight"))-Number(this.held("panLeft")))*dt*2;
    const dy=this.dy*.003+(Number(this.held("panDown"))-Number(this.held("panUp")))*dt*2;
    this.dx=this.dy=0;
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
