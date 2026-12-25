import type {BindAction,BindContest} from "../combat/WeaponBind";
import "./bind.css";

export const bindKeys:Record<string,BindAction>={Digit1:"push",Digit2:"redirect",Digit3:"strike",Digit4:"release"};
const labels={push:"Push",redirect:"Redirect",strike:"Close strike",release:"Break away",brace:"Brace"};
export function bindPanel(choose:(move:BindAction)=>void){
  const panel=document.createElement("section");
  panel.id="weapon-bind";
  panel.hidden=true;
  panel.setAttribute("aria-label","Weapon bind");
  panel.innerHTML=`<header><strong>Weapon bind</strong><span></span></header>
    <div class="balance"><i></i></div><div class="choices"></div><small></small>`;
  const label=panel.querySelector("span")!,bar=panel.querySelector("i")!,hint=panel.querySelector("small")!;
  const buttons=Object.values(bindKeys).map((action,i)=>{
    const button=document.createElement("button");
    button.type="button";
    button.innerHTML=`<kbd>${i+1}</kbd> ${labels[action]}`;
    button.onclick=()=>choose(action);
    panel.querySelector(".choices")!.append(button);
    return {button,action};
  });
  document.body.append(panel);
  return {
    hide(){panel.hidden=true;document.body.classList.remove("binding");},
    dispose(){panel.remove();document.body.classList.remove("binding");},
    show(c:BindContest,now:number,distance:number){
      if(panel.hidden){panel.hidden=false;document.body.classList.add("binding");}
      const enemy=c.action("enemy",now);
      const ready=c.canStrike("hero",distance);
      const line="You · "+labels[c.action("hero",now)]+"   /   Rival · "+labels[enemy];
      if(label.textContent!==line)label.textContent=line;
      bar.style.width=(50+c.pressure*50)+"%";
      const text=ready?"You have leverage. Strike now.":enemy==="push"?"Redirect the push to counter.":
        distance>1.65?"Outside close range. Push through or break away.":"Push for leverage or redirect an incoming push.";
      if(hint.textContent!==text)hint.textContent=text;
      for(const {action,button} of buttons){
        button.disabled=!c.available("hero",action,now,distance);
        button.classList.toggle("ready",action==="strike"&&ready||action==="redirect"&&enemy==="push");
      }
    },
  };
}
